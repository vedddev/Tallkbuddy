"""Database operations for registration and server-side sessions."""

from datetime import datetime, timedelta, timezone

from sqlalchemy import and_, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.auth.schemas import RegistrationRequest
from app.auth.security import hash_password, hash_session_token, new_session_token, verify_password
from app.db.models import BetaInvitation, User, UserSession
from app.auth.invites import invitation_digest


class DuplicateEmailError(Exception):
    """The requested email is already registered."""


class InvalidInvitationError(Exception):
    """Invitation is absent, mismatched, expired, revoked, or already used."""


async def register_invited_user(db: AsyncSession, payload: RegistrationRequest) -> User:
    """Consume the code and create the account in one transaction."""
    if not payload.invitation_code:
        raise InvalidInvitationError
    now = datetime.now(timezone.utc)
    # Password hashing occurs before the conditional update; a racing request
    # must still win the same atomic database predicate to create an account.
    password_hash = await hash_password(payload.password)
    result = await db.execute(
        update(BetaInvitation)
        .where(
            BetaInvitation.code_hash == invitation_digest(payload.invitation_code),
            BetaInvitation.email == str(payload.email),
            BetaInvitation.expires_at > now,
            BetaInvitation.used_at.is_(None),
            BetaInvitation.revoked_at.is_(None),
        )
        .values(used_at=now)
    )
    if result.rowcount != 1:
        await db.rollback()
        raise InvalidInvitationError
    user = User(name=payload.name, email=str(payload.email), password_hash=password_hash)
    db.add(user)
    try:
        await db.flush()
        await db.execute(
            update(BetaInvitation)
            .where(BetaInvitation.code_hash == invitation_digest(payload.invitation_code))
            .values(used_by_user_id=user.id)
        )
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise DuplicateEmailError from None
    await db.refresh(user)
    return user


async def register_user(db: AsyncSession, payload: RegistrationRequest) -> User:
    user = User(
        name=payload.name,
        email=str(payload.email),
        password_hash=await hash_password(payload.password),
    )
    db.add(user)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise DuplicateEmailError from None
    await db.refresh(user)
    return user


async def authenticate_user(db: AsyncSession, email: str, password: str) -> User | None:
    user = await db.scalar(select(User).where(User.email == email))
    valid_password = await verify_password(user.password_hash if user else None, password)
    if not user or not valid_password or not user.is_active:
        return None
    return user


async def create_session(db: AsyncSession, user: User, days: int,
                         parent_session: UserSession | None = None) -> str:
    token = new_session_token()
    expires_at = datetime.now(timezone.utc) + timedelta(days=days)
    if parent_session is not None:
        if parent_session.user_id != user.id:
            raise ValueError("Desktop session parent must belong to the same user")
        parent_expires = parent_session.expires_at
        if parent_expires.tzinfo is None:  # SQLite test fixture stores UTC without tzinfo.
            parent_expires = parent_expires.replace(tzinfo=timezone.utc)
        expires_at = min(expires_at, parent_expires)
    session = UserSession(
        user_id=user.id,
        token_hash=hash_session_token(token),
        expires_at=expires_at,
        parent_session_id=parent_session.id if parent_session else None,
    )
    db.add(session)
    await db.commit()
    return token


async def find_active_session(db: AsyncSession, token: str) -> tuple[UserSession, User] | None:
    now = datetime.now(timezone.utc)
    parent = aliased(UserSession)
    statement = (
        select(UserSession, User)
        .join(User, UserSession.user_id == User.id)
        .outerjoin(parent, UserSession.parent_session_id == parent.id)
        .where(
            UserSession.token_hash == hash_session_token(token),
            UserSession.revoked_at.is_(None),
            UserSession.expires_at > now,
            User.is_active.is_(True),
            or_(UserSession.parent_session_id.is_(None), and_(
                parent.user_id == UserSession.user_id,
                parent.revoked_at.is_(None), parent.expires_at > now,
            )),
        )
    )
    return (await db.execute(statement)).one_or_none()


async def revoke_session(db: AsyncSession, session: UserSession) -> None:
    session.revoked_at = datetime.now(timezone.utc)
    await db.commit()
