"""The current user's profile picture. Only its owner can read or change it."""

from base64 import b64decode, b64encode
import binascii

from fastapi import APIRouter, Depends, Response, status
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.auth import require_trusted_origin
from app.auth.dependencies import AuthenticatedSession, require_csrf, require_current_user
from app.db.models import MAX_PICTURE_BYTES, ProfilePicture, User
from app.db.session import get_db_session


router = APIRouter(prefix="/profile/picture", tags=["profile"])
JPEG_PREFIX = "data:image/jpeg;base64,"


def _decode_jpeg(value: str) -> bytes:
    if not value.startswith(JPEG_PREFIX):
        raise ValueError("Picture must be a JPEG image")
    try:
        image = b64decode(value[len(JPEG_PREFIX):], validate=True)
    except binascii.Error:
        raise ValueError("Picture must be a JPEG image") from None
    if not (image.startswith(b"\xff\xd8\xff") and image.endswith(b"\xff\xd9")):
        raise ValueError("Picture must be a JPEG image")
    if len(image) > MAX_PICTURE_BYTES:
        raise ValueError("Picture is too large")
    return image


class PictureUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", hide_input_in_errors=True)

    image: str = Field(max_length=len(JPEG_PREFIX) + (MAX_PICTURE_BYTES + 2) // 3 * 4)

    @field_validator("image")
    @classmethod
    def check_jpeg(cls, value: str) -> str:
        _decode_jpeg(value)
        return value


class PictureResponse(BaseModel):
    image: str | None


@router.get("", response_model=PictureResponse)
async def read_picture(
    response: Response,
    user: User = Depends(require_current_user),
    db: AsyncSession = Depends(get_db_session),
) -> PictureResponse:
    response.headers["Cache-Control"] = "no-store"
    picture = await db.get(ProfilePicture, user.id)
    return PictureResponse(image=JPEG_PREFIX + b64encode(picture.image).decode() if picture else None)


@router.put("", status_code=status.HTTP_204_NO_CONTENT, dependencies=[Depends(require_trusted_origin)])
async def save_picture(
    payload: PictureUpdate,
    authenticated: AuthenticatedSession = Depends(require_csrf),
    db: AsyncSession = Depends(get_db_session),
) -> None:
    await db.merge(ProfilePicture(user_id=authenticated.user.id, image=_decode_jpeg(payload.image)))
    await db.commit()


@router.delete("", status_code=status.HTTP_204_NO_CONTENT, dependencies=[Depends(require_trusted_origin)])
async def remove_picture(
    authenticated: AuthenticatedSession = Depends(require_csrf),
    db: AsyncSession = Depends(get_db_session),
) -> None:
    await db.execute(delete(ProfilePicture).where(ProfilePicture.user_id == authenticated.user.id))
    await db.commit()
