"""Users' own Groq keys: checked with Groq, encrypted at rest, never returned."""

import re
from uuid import UUID

from cryptography.fernet import Fernet, InvalidToken
from groq import APIError, AsyncGroq, AuthenticationError, PermissionDeniedError
from pydantic import SecretStr
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.db.models import ProviderKey


_GROQ_KEY = re.compile(r"gsk_[A-Za-z0-9]{20,200}")


class UserKeyInvalid(Exception):
    """The key cannot be used. The message is safe to show."""


class UserKeyUnchecked(Exception):
    """Groq could not be asked about the key."""


class UserKeyUnreadable(Exception):
    """A saved key cannot be decrypted, for example after the master key changed."""


def _cipher(master_key: SecretStr) -> Fernet:
    return Fernet(master_key.get_secret_value())


def encrypt_key(master_key: SecretStr, user_id: UUID, key: str) -> str:
    # The owner is sealed in with the key, so a copied row is useless to another account.
    return _cipher(master_key).encrypt(f"{user_id}:{key}".encode()).decode()


def decrypt_key(master_key: SecretStr, user_id: UUID, encrypted: str) -> str:
    try:
        owner, _, key = _cipher(master_key).decrypt(encrypted.encode()).decode().partition(":")
    except InvalidToken:
        raise UserKeyUnreadable from None
    if owner != str(user_id):
        raise UserKeyUnreadable
    return key


async def load_user_key(db: AsyncSession, user_id: UUID, settings: Settings) -> str | None:
    """Return the user's own key, or None to use the shared one."""

    if settings.user_key_encryption_key is None:
        return None
    saved = await db.get(ProviderKey, user_id)
    return decrypt_key(settings.user_key_encryption_key, user_id, saved.encrypted_key) if saved else None


async def check_groq_key(key: str, settings: Settings) -> None:
    """Ask Groq whether the key works and can reach the models TalkBuddy needs."""

    if not _GROQ_KEY.fullmatch(key):
        raise UserKeyInvalid("This doesn't look like a Groq key. Groq keys start with gsk_.")
    try:
        async with AsyncGroq(api_key=key, timeout=10, max_retries=0) as client:
            models = {model.id for model in (await client.models.list()).data}
    except (AuthenticationError, PermissionDeniedError):
        raise UserKeyInvalid("Groq didn't accept this key. Check it in your Groq account and try again.") from None
    except APIError:
        raise UserKeyUnchecked from None
    if not {settings.groq_transcription_model, settings.groq_translation_model} <= models:
        raise UserKeyInvalid("This key can't use the Groq models TalkBuddy needs. Check its model permissions in Groq.")
