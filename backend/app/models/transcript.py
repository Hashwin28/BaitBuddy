from pydantic import BaseModel, Field


class TranscriptSegment(BaseModel):
    """A single timestamped caption segment."""

    start: float = Field(..., description="Segment start time in seconds")
    duration: float = Field(..., description="Segment duration in seconds")
    text: str = Field(..., description="Caption text for this segment")


class TranscriptResponse(BaseModel):
    """Structured transcript response returned by GET /api/transcript/{video_id}."""

    video_id: str = Field(..., description="11-character YouTube video ID")
    language: str = Field(..., description="Transcript language name")
    language_code: str = Field(..., description="ISO language code")
    is_generated: bool = Field(
        ...,
        description="True if auto-generated captions, False if manual captions",
    )
    caption_type: str = Field(
        ...,
        description="'auto-generated' or 'manual'",
    )
    full_text: str = Field(..., description="Complete concatenated transcript text")
    segments: list[TranscriptSegment] = Field(
        ...,
        description="Ordered list of timestamped transcript segments",
    )
