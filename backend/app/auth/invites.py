"""Private beta invitation issuance and revocation for trusted operators.

Codes are delivered out of band. The database retains only SHA-256 digests.
"""

import argparse
import asyncio
import hashlib
import secrets
from datetime import datetime, timedelta, timezone
from uuid import UUID

from pydantic import EmailStr, TypeAdapter
from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import BetaInvitation
from app.db.session import get_sessionmaker


def invitation_digest(code: str) -> str:
    return hashlib.sha256(code.encode("utf-8")).hexdigest()


async def issue_invitation(db: AsyncSession, email: str, hours: int = 72) -> tuple[BetaInvitation, str]:
    if not 1 <= hours <= 168:
        raise ValueError("Invitation lifetime must be between 1 and 168 hours")
    normalized_email = str(TypeAdapter(EmailStr).validate_python(email.strip())).lower()
    code = secrets.token_urlsafe(32)
    invitation = BetaInvitation(
        code_hash=invitation_digest(code),
        email=normalized_email,
        expires_at=datetime.now(timezone.utc) + timedelta(hours=hours),
    )
    db.add(invitation)
    await db.commit()
    await db.refresh(invitation)
    return invitation, code


async def revoke_invitation(db: AsyncSession, invitation_id: UUID) -> bool:
    result = await db.execute(
        update(BetaInvitation)
        .where(BetaInvitation.id == invitation_id, BetaInvitation.used_at.is_(None), BetaInvitation.revoked_at.is_(None))
        .values(revoked_at=datetime.now(timezone.utc))
    )
    await db.commit()
    return bool(result.rowcount)


async def _run_cli() -> None:
    parser = argparse.ArgumentParser(description="Manage private beta invitations (trusted operator only)")
    commands = parser.add_subparsers(dest="command", required=True)
    create = commands.add_parser("create")
    create.add_argument("--email", required=True)
    create.add_argument("--ttl-hours", type=int, default=72)
    revoke = commands.add_parser("revoke")
    revoke.add_argument("--id", type=UUID, required=True)
    args = parser.parse_args()
    async with get_sessionmaker()() as db:
        if args.command == "create":
            invitation, code = await issue_invitation(db, args.email, args.ttl_hours)
            # The operator must transfer this once via an approved private channel.
            print(f"Invitation ID: {invitation.id}\nExpires: {invitation.expires_at.isoformat()}\nCode (shown once): {code}")
        else:
            print("Revoked" if await revoke_invitation(db, args.id) else "No active invitation with that ID")


if __name__ == "__main__":
    asyncio.run(_run_cli())
