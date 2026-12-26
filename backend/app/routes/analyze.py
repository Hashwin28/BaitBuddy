import asyncio
import logging
import time
from fastapi import APIRouter, HTTPException, Response

from app.core.config import settings
from app.models.analysis import AnalysisResponse, AnalyzeRequest
from app.services.ai_service import AIServiceError, analyze_video_transcript
from app.services.transcript_service import (
    TranscriptServiceError,
    fetch_transcript_with_cache,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/analyze", tags=["Analysis"])


@router.post("", response_model=AnalysisResponse)
async def analyze_video(
    payload: AnalyzeRequest,
    response: Response,
) -> AnalysisResponse:
    """Extract a YouTube video's transcript and analyze it for clickbait."""
    total_start = time.perf_counter()

    transcript_start = time.perf_counter()
    try:
        transcript, transcript_cache_hit = await asyncio.to_thread(
            fetch_transcript_with_cache, payload.video_id
        )
    except TranscriptServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
    transcript_ms = (time.perf_counter() - transcript_start) * 1000

    ai_start = time.perf_counter()
    try:
        execution = await asyncio.wait_for(
            asyncio.to_thread(
                analyze_video_transcript,
                payload.title,
                payload.channel_name,
                transcript,
            ),
            timeout=settings.ai_timeout_seconds + 2.0,
        )
    except TimeoutError as exc:
        raise HTTPException(
            status_code=504,
            detail="AI analysis timed out.",
        ) from exc
    except AIServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
    ai_ms = (time.perf_counter() - ai_start) * 1000
    total_ms = (time.perf_counter() - total_start) * 1000

    response.headers["X-BaitBuddy-Model"] = execution.model
    response.headers["X-BaitBuddy-Transcript-Cache"] = (
        "HIT" if transcript_cache_hit else "MISS"
    )
    response.headers["X-BaitBuddy-Verdict-Cache"] = (
        "HIT" if execution.cache_hit else "MISS"
    )
    response.headers["X-BaitBuddy-Transcript-Ms"] = f"{transcript_ms:.1f}"
    response.headers["X-BaitBuddy-AI-Ms"] = f"{ai_ms:.1f}"
    response.headers["X-BaitBuddy-Total-Ms"] = f"{total_ms:.1f}"
    if execution.prompt_tokens is not None:
        response.headers["X-BaitBuddy-Prompt-Tokens"] = str(execution.prompt_tokens)
    if execution.output_tokens is not None:
        response.headers["X-BaitBuddy-Output-Tokens"] = str(execution.output_tokens)
    if execution.total_tokens is not None:
        response.headers["X-BaitBuddy-Total-Tokens"] = str(execution.total_tokens)

    logger.info(
        "Analyzed video_id=%s model=%s transcript_cache=%s verdict_cache=%s transcript_ms=%.1f ai_ms=%.1f total_ms=%.1f tokens=%s",
        transcript.video_id,
        execution.model,
        "HIT" if transcript_cache_hit else "MISS",
        "HIT" if execution.cache_hit else "MISS",
        transcript_ms,
        ai_ms,
        total_ms,
        execution.total_tokens,
    )

    return execution.analysis
