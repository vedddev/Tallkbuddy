"""The current user's own Groq key. It can be saved, replaced and removed, never read back."""

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel, ConfigDict, SecretStr
from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.user_keys import UserKeyInvalid, UserKeyUnchecked, check_groq_key, encrypt_key
from app.api.ai import require_ai_quota
from app.api.auth import require_trusted_origin
from app.auth.dependencies import AuthenticatedSession, require_csrf, require_current_user
from app.core.config import Settings
from app.db.models import ProviderKey, User
from app.db.session import get_db_session


router = APIRouter(prefix="/profile/groq-key", tags=["profile"])


class KeyUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    api_key: SecretStr


class KeyStatus(BaseModel):
    available: bool
    last4: str | None = None


@router.get("", response_model=KeyStatus)
async def read_key_status(
    request: Request,
    response: Response,
    user: User = Depends(require_current_user),
    db: AsyncSession = Depends(get_db_session),
) -> KeyStatus:
    response.headers["Cache-Control"] = "no-store"
    if request.app.state.settings.user_key_encryption_key is None:
        return KeyStatus(available=False)
    saved = await db.get(ProviderKey, user.id)
    return KeyStatus(available=True, last4=saved.last4 if saved else None)


@router.put("", response_model=KeyStatus, dependencies=[Depends(require_trusted_origin)])
async def save_key(
    request: Request,
    payload: KeyUpdate,
    authenticated: AuthenticatedSession = Depends(require_ai_quota),
    db: AsyncSession = Depends(get_db_session),
) -> KeyStatus:
    settings: Settings = request.app.state.settings
    if settings.user_key_encryption_key is None:
        raise HTTPException(status_code=404, detail="Using your own Groq key is not available")
    user_id, key = authenticated.user.id, payload.api_key.get_secret_value().strip()
    await db.rollback()  # do not hold a database connection while Groq answers
    try:
        await check_groq_key(key, settings)
    except UserKeyInvalid as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from None
    except UserKeyUnchecked:
        raise HTTPException(status_code=503, detail="Groq could not check this key. Try again in a moment.") from None
    encrypted = encrypt_key(settings.user_key_encryption_key, user_id, key)
    await db.merge(ProviderKey(user_id=user_id, encrypted_key=encrypted, last4=key[-4:]))
    await db.commit()
    return KeyStatus(available=True, last4=key[-4:])


@router.delete("", status_code=status.HTTP_204_NO_CONTENT, dependencies=[Depends(require_trusted_origin)])
async def remove_key(
    authenticated: AuthenticatedSession = Depends(require_csrf),
    db: AsyncSession = Depends(get_db_session),
) -> None:
    await db.execute(delete(ProviderKey).where(ProviderKey.user_id == authenticated.user.id))
    await db.commit()
