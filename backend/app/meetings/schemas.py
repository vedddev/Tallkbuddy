"""Bounded, validated meeting transcript and intelligence contracts."""

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator, model_validator

from app.ai.languages import parse_target_language


TranscriptSelection = Literal["original", "translated", "bilingual"]


class TranscriptPhrase(BaseModel):
    order: int = Field(ge=1, le=100_000)
    original: str = Field(min_length=1, max_length=2000)
    translated: str | None = Field(default=None, max_length=2000)
    source_language: str | None = Field(default=None, max_length=20)
    target_language: str
    start_ms: int | None = Field(default=None, ge=0)
    end_ms: int | None = Field(default=None, ge=0)
    is_final: Literal[True] = True

    @field_validator("target_language")
    @classmethod
    def language_supported(cls, value: str) -> str:
        return parse_target_language(value)

    @model_validator(mode="after")
    def valid_timing(self) -> "TranscriptPhrase":
        if self.start_ms is not None and self.end_ms is not None and self.end_ms <= self.start_ms:
            raise ValueError("end_ms must follow start_ms")
        return self


class MeetingTranscript(BaseModel):
    session_id: UUID
    selection: TranscriptSelection = "original"
    omitted_before: int = Field(default=0, ge=0, le=100_000)
    phrases: list[TranscriptPhrase] = Field(min_length=1, max_length=1000)

    @model_validator(mode="after")
    def bounded_and_ordered(self) -> "MeetingTranscript":
        orders = [phrase.order for phrase in self.phrases]
        if orders != sorted(set(orders)):
            raise ValueError("Finalized phrases must have unique ascending order")
        if sum(len((phrase.original + (phrase.translated or "")).encode("utf-8")) for phrase in self.phrases) > 350_000:
            raise ValueError("Transcript exceeds the request size limit")
        return self


class SummarizeRequest(MeetingTranscript):
    summary_language: str

    @field_validator("summary_language")
    @classmethod
    def summary_language_supported(cls, value: str) -> str:
        return parse_target_language(value)


class AskRequest(MeetingTranscript):
    question: str = Field(min_length=1, max_length=500)
    answer_language: str

    @field_validator("answer_language")
    @classmethod
    def answer_language_supported(cls, value: str) -> str:
        return parse_target_language(value)


class ReferencedPoint(BaseModel):
    text: str = Field(min_length=1, max_length=1000)
    references: list[int] = Field(min_length=1, max_length=12)


class ActionItem(BaseModel):
    task: str = Field(min_length=1, max_length=1000)
    owner: str | None = Field(default=None, max_length=150)
    deadline: str | None = Field(default=None, max_length=150)
    classification: Literal["explicit", "inferred"]
    references: list[int] = Field(min_length=1, max_length=12)


class MeetingFindings(BaseModel):
    meeting_title: str = Field(min_length=1, max_length=200)
    executive_summary: str = Field(min_length=1, max_length=4000)
    executive_summary_references: list[int] = Field(default_factory=list, max_length=20)
    key_points: list[ReferencedPoint] = Field(default_factory=list, max_length=30)
    decisions: list[ReferencedPoint] = Field(default_factory=list, max_length=30)
    action_items: list[ActionItem] = Field(default_factory=list, max_length=30)
    unresolved_questions: list[ReferencedPoint] = Field(default_factory=list, max_length=30)
    recommendations: list[ReferencedPoint] = Field(default_factory=list, max_length=20)


class TranscriptCoverage(BaseModel):
    total_phrases: int
    covered_phrases: int
    omitted_phrases: int
    complete: bool
    selection: TranscriptSelection


class MeetingReport(MeetingFindings):
    session_id: UUID
    summary_language: str
    generated_at: datetime
    coverage: TranscriptCoverage
    ai_generated: Literal[True] = True


class MeetingAnswer(BaseModel):
    answer: str = Field(min_length=1, max_length=4000)
    references: list[int] = Field(default_factory=list, max_length=20)
    answerable: bool
    coverage: TranscriptCoverage | None = None
    ai_generated: Literal[True] = True
