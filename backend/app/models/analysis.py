from typing import Literal
from pydantic import BaseModel, Field, model_validator


VerdictType = Literal[
    "worth_watching",
    "partially_misleading",
    "clickbait",
    "insufficient_evidence",
]

ContentQualityType = Literal["high", "medium", "low"]

ThumbnailAlignmentType = Literal[
    "aligned",
    "partially_aligned",
    "misleading",
    "unknown",
]

MAX_BROWSER_TRANSCRIPT_CHARS = 150_000


class BrowserTranscriptSegment(BaseModel):
    """A single untrusted transcript segment supplied by the browser UI fallback."""

    start: float = Field(..., ge=0.0, le=86400.0)
    duration: float = Field(default=0.0, ge=0.0, le=3600.0)
    text: str = Field(..., min_length=1, max_length=1000)


class BrowserTranscriptInput(BaseModel):
    """Validated browser-extracted transcript payload."""

    language: str = Field(default="Unknown", min_length=1, max_length=64)
    language_code: str = Field(default="und", min_length=1, max_length=16)
    is_generated: bool = Field(default=True)
    segments: list[BrowserTranscriptSegment] = Field(
        ...,
        min_length=1,
        max_length=5000,
    )

    @model_validator(mode="after")
    def validate_total_size(self) -> "BrowserTranscriptInput":
        total_chars = sum(len(seg.text) for seg in self.segments)
        if total_chars > MAX_BROWSER_TRANSCRIPT_CHARS:
            raise ValueError(
                f"Browser transcript exceeds maximum allowed size ({MAX_BROWSER_TRANSCRIPT_CHARS} chars)."
            )
        return self


class AnalyzeRequest(BaseModel):
    """Request payload for POST /api/analyze."""

    video_id: str = Field(..., min_length=1, description="11-character YouTube video ID")
    title: str = Field(..., min_length=1, max_length=300, description="Video title")
    channel_name: str = Field(..., min_length=1, max_length=200, description="Channel name")
    browser_transcript: BrowserTranscriptInput | None = Field(
        default=None,
        description="Optional fallback transcript segments extracted from YouTube UI",
    )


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
    thumbnail_score: int = Field(
        default=0,
        ge=0,
        le=100,
        description="How misleading the thumbnail is from 0 (honest) to 100 (clickbait)",
    )
    thumbnail_reason: str = Field(
        default="Thumbnail unavailable; analyzed from transcript only.",
        description="Short explanation of thumbnail-to-content alignment",
    )
    thumbnail_alignment: ThumbnailAlignmentType = Field(
        default="unknown",
        description="Alignment between thumbnail and actual transcript: aligned, partially_aligned, misleading, or unknown",
    )
