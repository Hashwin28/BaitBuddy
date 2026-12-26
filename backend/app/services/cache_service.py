import hashlib
import sqlite3
import threading
import time
from pathlib import Path

from app.core.config import settings
from app.models.analysis import AnalysisResponse
from app.models.transcript import TranscriptResponse


class CacheService:
    """SQLite-backed cache for YouTube transcripts (7d) and AI verdicts (24h)."""

    def __init__(self, db_path: Path | None = None) -> None:
        self._db_path = db_path or settings.cache_db_path
        self._db_path.parent.mkdir(parents=True, exist_ok=True)
        self._db_lock = threading.Lock()
        self._inflight_guard = threading.Lock()
        self._inflight_locks: dict[str, threading.Lock] = {}
        self._cooldown_lock = threading.Lock()
        self._youtube_cooldown_until: float = 0.0
        self._init_db()
        self.purge_expired()

    def _connect(self) -> sqlite3.Connection:
        return sqlite3.connect(
            str(self._db_path),
            timeout=10.0,
            check_same_thread=False,
        )

    def _init_db(self) -> None:
        with self._db_lock:
            with self._connect() as conn:
                conn.execute("PRAGMA journal_mode=WAL;")
                conn.execute(
                    """
                    CREATE TABLE IF NOT EXISTS transcript_cache (
                        video_id TEXT NOT NULL,
                        language_code TEXT NOT NULL,
                        payload_json TEXT NOT NULL,
                        created_at REAL NOT NULL,
                        expires_at REAL NOT NULL,
                        PRIMARY KEY (video_id, language_code)
                    )
                    """
                )
                conn.execute(
                    """
                    CREATE INDEX IF NOT EXISTS idx_transcript_video_exp
                    ON transcript_cache (video_id, expires_at)
                    """
                )
                conn.execute(
                    """
                    CREATE TABLE IF NOT EXISTS verdict_cache (
                        cache_key TEXT PRIMARY KEY,
                        context_key TEXT NOT NULL DEFAULT '',
                        video_id TEXT NOT NULL,
                        payload_json TEXT NOT NULL,
                        model TEXT NOT NULL,
                        prompt_version TEXT NOT NULL,
                        created_at REAL NOT NULL,
                        expires_at REAL NOT NULL
                    )
                    """
                )
                cols = {
                    row[1]
                    for row in conn.execute("PRAGMA table_info(verdict_cache)").fetchall()
                }
                if "context_key" not in cols:
                    conn.execute(
                        "ALTER TABLE verdict_cache ADD COLUMN context_key TEXT NOT NULL DEFAULT ''"
                    )
                conn.execute(
                    """
                    CREATE INDEX IF NOT EXISTS idx_verdict_context_exp
                    ON verdict_cache (context_key, expires_at)
                    """
                )
                conn.execute(
                    """
                    CREATE INDEX IF NOT EXISTS idx_verdict_exp
                    ON verdict_cache (expires_at)
                    """
                )
                conn.commit()

    def get_inflight_lock(self, key: str) -> threading.Lock:
        """Return a per-key lock to coalesce simultaneous identical requests."""
        with self._inflight_guard:
            lock = self._inflight_locks.get(key)
            if lock is None:
                lock = threading.Lock()
                self._inflight_locks[key] = lock
            return lock

    def purge_expired(self, now: float | None = None) -> int:
        """Delete expired rows from both transcript and verdict caches."""
        ts = now if now is not None else time.time()
        with self._db_lock:
            with self._connect() as conn:
                cur1 = conn.execute(
                    "DELETE FROM transcript_cache WHERE expires_at <= ?",
                    (ts,),
                )
                cur2 = conn.execute(
                    "DELETE FROM verdict_cache WHERE expires_at <= ?",
                    (ts,),
                )
                conn.commit()
                return (cur1.rowcount or 0) + (cur2.rowcount or 0)

    def get_transcript(
        self,
        video_id: str,
        language_code: str | None = None,
    ) -> TranscriptResponse | None:
        now = time.time()
        with self._db_lock:
            with self._connect() as conn:
                if language_code:
                    row = conn.execute(
                        """
                        SELECT payload_json, expires_at FROM transcript_cache
                        WHERE video_id = ? AND language_code = ?
                        """,
                        (video_id, language_code),
                    ).fetchone()
                else:
                    row = conn.execute(
                        """
                        SELECT payload_json, expires_at FROM transcript_cache
                        WHERE video_id = ?
                        ORDER BY created_at DESC
                        LIMIT 1
                        """,
                        (video_id,),
                    ).fetchone()

                if not row:
                    return None

                payload_json, expires_at = row
                if expires_at <= now:
                    conn.execute(
                        "DELETE FROM transcript_cache WHERE video_id = ? AND expires_at <= ?",
                        (video_id, now),
                    )
                    conn.commit()
                    return None

                return TranscriptResponse.model_validate_json(payload_json)

    def set_transcript(
        self,
        transcript: TranscriptResponse,
        ttl_seconds: int | None = None,
    ) -> None:
        now = time.time()
        ttl = ttl_seconds if ttl_seconds is not None else settings.transcript_cache_ttl_seconds
        expires_at = now + ttl
        payload_json = transcript.model_dump_json()

        with self._db_lock:
            with self._connect() as conn:
                conn.execute(
                    "DELETE FROM transcript_cache WHERE expires_at <= ?",
                    (now,),
                )
                conn.execute(
                    """
                    INSERT OR REPLACE INTO transcript_cache
                    (video_id, language_code, payload_json, created_at, expires_at)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    (
                        transcript.video_id,
                        transcript.language_code,
                        payload_json,
                        now,
                        expires_at,
                    ),
                )
                conn.commit()

    @staticmethod
    def compute_transcript_hash(transcript: TranscriptResponse) -> str:
        raw = "|".join(
            f"{seg.start}:{seg.duration}:{seg.text}" for seg in transcript.segments
        )
        return hashlib.sha256(raw.encode("utf-8")).hexdigest()

    @staticmethod
    def build_verdict_context_key(
        video_id: str,
        title: str,
        transcript_hash: str,
        model: str,
        prompt_version: str,
        source_scope: str = "backend",
    ) -> str:
        raw = f"{source_scope}|{video_id}|{title.strip()}|{transcript_hash}|{model}|{prompt_version}"
        return hashlib.sha256(raw.encode("utf-8")).hexdigest()

    @staticmethod
    def build_verdict_key(
        video_id: str,
        title: str,
        transcript_hash: str,
        model: str,
        prompt_version: str,
        source_scope: str = "backend",
        thumbnail_hash: str = "none",
    ) -> str:
        raw = (
            f"{source_scope}|{video_id}|{title.strip()}|"
            f"{transcript_hash}|{thumbnail_hash}|{model}|{prompt_version}"
        )
        return hashlib.sha256(raw.encode("utf-8")).hexdigest()

    def get_verdict_by_context(
        self, context_key: str
    ) -> tuple[AnalysisResponse, str] | None:
        now = time.time()
        with self._db_lock:
            with self._connect() as conn:
                row = conn.execute(
                    """
                    SELECT payload_json, model, expires_at FROM verdict_cache
                    WHERE context_key = ? AND expires_at > ?
                    ORDER BY created_at DESC
                    LIMIT 1
                    """,
                    (context_key, now),
                ).fetchone()
                if not row:
                    return None
                payload_json, model, _ = row
                return AnalysisResponse.model_validate_json(payload_json), model

    def get_verdict(self, cache_key: str) -> tuple[AnalysisResponse, str] | None:
        now = time.time()
        with self._db_lock:
            with self._connect() as conn:
                row = conn.execute(
                    """
                    SELECT payload_json, model, expires_at FROM verdict_cache
                    WHERE cache_key = ?
                    """,
                    (cache_key,),
                ).fetchone()

                if not row:
                    return None

                payload_json, model, expires_at = row
                if expires_at <= now:
                    conn.execute(
                        "DELETE FROM verdict_cache WHERE cache_key = ?",
                        (cache_key,),
                    )
                    conn.commit()
                    return None

                return AnalysisResponse.model_validate_json(payload_json), model

    def set_verdict(
        self,
        cache_key: str,
        video_id: str,
        analysis: AnalysisResponse,
        model: str,
        prompt_version: str,
        ttl_seconds: int | None = None,
        context_key: str = "",
    ) -> None:
        now = time.time()
        ttl = ttl_seconds if ttl_seconds is not None else settings.verdict_cache_ttl_seconds
        expires_at = now + ttl
        payload_json = analysis.model_dump_json()

        with self._db_lock:
            with self._connect() as conn:
                conn.execute(
                    "DELETE FROM verdict_cache WHERE expires_at <= ?",
                    (now,),
                )
                conn.execute(
                    """
                    INSERT OR REPLACE INTO verdict_cache
                    (cache_key, context_key, video_id, payload_json, model, prompt_version, created_at, expires_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        cache_key,
                        context_key,
                        video_id,
                        payload_json,
                        model,
                        prompt_version,
                        now,
                        expires_at,
                    ),
                )
                conn.commit()

    def record_youtube_rate_limit(self, retry_after_seconds: int | None = None) -> int:
        cooldown = (
            retry_after_seconds
            if retry_after_seconds is not None and retry_after_seconds > 0
            else settings.youtube_cooldown_seconds
        )
        with self._cooldown_lock:
            self._youtube_cooldown_until = max(
                self._youtube_cooldown_until,
                time.time() + cooldown,
            )
            return int(max(1, round(self._youtube_cooldown_until - time.time())))

    def get_youtube_cooldown_remaining(self) -> int:
        with self._cooldown_lock:
            remaining = self._youtube_cooldown_until - time.time()
            return int(remaining) + 1 if remaining > 0 else 0

    def reset_youtube_cooldown(self) -> None:
        with self._cooldown_lock:
            self._youtube_cooldown_until = 0.0


cache_service = CacheService()
