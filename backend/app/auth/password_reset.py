"""Password reset links that need no database table.

A link is signed over the user's current password hash, so using it, or changing
the password any other way, makes every earlier link useless.
"""

import base64
import binascii
import hashlib
import hmac
import time
from datetime import datetime, timezone
from uuid import UUID

from pydantic import SecretStr
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.security import hash_password
from app.db.models import User, UserSession


RESET_MINUTES = 60
_BODY_BYTES = 16 + 8  # user id, expiry


class InvalidResetLink(Exception):
    """The link is malformed, expired, already used, or for an unusable account."""


def _signature(secret: SecretStr, body: bytes, password_hash: str) -> bytes:
    key = hmac.new(secret.get_secret_value().encode(), b"talkbuddy-password-reset-v1", hashlib.sha256).digest()
    return hmac.new(key, body + password_hash.encode(), hashlib.sha256).digest()


def create_reset_token(secret: SecretStr, user: User) -> str:
    body = user.id.bytes + (int(time.time()) + RESET_MINUTES * 60).to_bytes(8, "big")
    return base64.urlsafe_b64encode(body + _signature(secret, body, user.password_hash)).decode()


async def find_reset_user(db: AsyncSession, email: str) -> User | None:
    return await db.scalar(select(User).where(User.email == email, User.is_active.is_(True)))


async def reset_password(db: AsyncSession, secret: SecretStr, token: str, password: str) -> None:
    """Set the new password and sign the account out everywhere."""

    try:
        raw = base64.b64decode(token, altchars=b"-_", validate=True)
    except (binascii.Error, ValueError):
        raise InvalidResetLink from None
    body, signature = raw[:_BODY_BYTES], raw[_BODY_BYTES:]
    if len(signature) != hashlib.sha256().digest_size or int.from_bytes(body[16:], "big") <= time.time():
        raise InvalidResetLink
    user = await db.get(User, UUID(bytes=body[:16]))
    if user is None or not user.is_active:
        raise InvalidResetLink
    user_id, old_hash = user.id, user.password_hash
    if not hmac.compare_digest(signature, _signature(secret, body, old_hash)):
        raise InvalidResetLink

    new_hash = await hash_password(password)
    # Matching the old hash lets only one of two simultaneous uses win.
    changed = await db.execute(
        update(User).where(User.id == user_id, User.password_hash == old_hash).values(password_hash=new_hash)
    )
    if changed.rowcount != 1:
        await db.rollback()
        raise InvalidResetLink
    await db.execute(
        update(UserSession)
        .where(UserSession.user_id == user_id, UserSession.revoked_at.is_(None))
        .values(revoked_at=datetime.now(timezone.utc))
    )
    await db.commit()
