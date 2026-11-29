"""Validated glossary API contracts."""

from datetime import datetime, timezone
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.ai.languages import parse_target_language


class GlossaryFields(BaseModel):
    model_config = ConfigDict(extra="forbid")

    source_term: str = Field(min_length=1, max_length=160)
    preferred_translation: str = Field(min_length=1, max_length=400)
    source_language: str | None = None
    target_language: str | None = None
    case_sensitive: bool = False

    @field_validator("source_term", "preferred_translation")
    @classmethod
    def clean_text(cls, value: str) -> str:
        clean = value.strip()
        if not clean or any(ord(char) < 32 and char not in "\t" for char in clean):
            raise ValueError("Provide nonempty text without control characters")
        return clean

    @field_validator("source_language", "target_language")
    @classmethod
    def language_code(cls, value: str | None) -> str | None:
        return parse_target_language(value) if value is not None else None


class GlossaryCreate(GlossaryFields):
    pass


class GlossaryUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    source_term: str | None = Field(default=None, min_length=1, max_length=160)
    preferred_translation: str | None = Field(default=None, min_length=1, max_length=400)
    source_language: str | None = None
    target_language: str | None = None
    case_sensitive: bool | None = None

    @field_validator("source_term", "preferred_translation")
    @classmethod
    def clean_text(cls, value: str | None) -> str | None:
        return GlossaryFields.clean_text(value) if value is not None else None

    @field_validator("source_language", "target_language")
    @classmethod
    def language_code(cls, value: str | None) -> str | None:
        return parse_target_language(value) if value is not None else None

    @model_validator(mode="after")
    def nonempty(self) -> "GlossaryUpdate":
        if not self.model_fields_set or any(
            getattr(self, key) is None for key in self.model_fields_set if key in {"source_term", "preferred_translation", "case_sensitive"}
        ):
            raise ValueError("Provide at least one valid glossary field")
        return self


class GlossaryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    source_term: str
    preferred_translation: str
    source_language: str | None
    target_language: str | None
    case_sensitive: bool
    created_at: datetime
    updated_at: datetime

    @field_validator("source_language", "target_language", mode="before")
    @classmethod
    def wildcard(cls, value: str | None) -> str | None:
        return value or None

    @field_validator("created_at", "updated_at")
    @classmethod
    def aware(cls, value: datetime) -> datetime:
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


class GlossaryPage(BaseModel):
    total: int
    limit: int
    offset: int
    items: list[GlossaryResponse]
