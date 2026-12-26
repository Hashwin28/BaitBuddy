import asyncio
from fastapi import APIRouter, HTTPException

from app.models.transcript import TranscriptResponse
from app.services.transcript_service import (
    TranscriptServiceError,
    fetch_transcript,
)

router = APIRouter(prefix="/api/transcript", tags=["Transcript"])


@router.get("/{video_id}", response_model=TranscriptResponse)
async def get_transcript(video_id: str) -> TranscriptResponse:
    """Extract the YouTube transcript for a given video ID."""
    try:
        return await asyncio.to_thread(fetch_transcript, video_id)
    except TranscriptServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
