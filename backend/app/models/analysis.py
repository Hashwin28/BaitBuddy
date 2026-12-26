from typing import Literal
from pydantic import BaseModel, Field


VerdictType = Literal[
    "worth_watching",
    "partially_misleading",
    "clickbait",
    "insufficient_evidence",
]

ContentQualityType = Literal["high", "medium", "low"]


class AnalyzeRequest(BaseModel):
    """Request payload for POST /api/analyze."""

    video_id: str = Field(..., min_length=1, description="11-character YouTube video ID")
    title: str = Field(..., min_length=1, max_length=300, description="Video title")
    channel_name: str = Field(..., min_length=1, max_length=200, description="Channel name")


class AnalysisResponse(BaseModel):
    """Structured AI clickbait analysis returned by POST /api/analyze."""

    verdict: VerdictType = Field(
        ...,
        description="Overall clickbait/value verdict based on transcript evidence",
    )
    clickbait_score: int = Field(
        ...,
        ge=0,
        le=100,
        description="Clickbait likelihood score from 0 (none) to 100 (extreme)",
    )
    confidence: int = Field(
        ...,
        ge=0,
        le=100,
        description="Confidence in the verdict from 0 to 100",
    )
    reason: str = Field(
        ...,
        description="Short conversational explanation under 25 words",
    )
    summary: list[str] = Field(
        ...,
        min_length=1,
        max_length=5,
        description="Concise bullet summary of what the video actually covers",
    )
    useful_timestamp: int | None = Field(
        default=None,
        ge=0,
        description="Start time in seconds where meaningful content begins, or null",
    )
    content_quality: ContentQualityType = Field(
        ...,
        description="Overall practical usefulness and substance: high, medium, or low",
    )
