# BaitBuddy

**Watch smarter. Waste less time.**

BaitBuddy is an AI-powered YouTube clickbait detection Chrome extension (Manifest V3, React, TypeScript, Tailwind CSS) backed by a local Python FastAPI service using Google Gemini multimodal analysis and SQLite caching.

---

## Architecture

- **Chrome Extension (`src/` → `dist/`):**
  - **Content Script (`src/content/`):** Detects YouTube watch pages across SPA navigation, triggers analysis on playback, extracts YouTube UI transcripts as a fallback, seeks the video on timestamp clicks, and renders the animated Shadow DOM robot mascot (`BaitBuddyOverlay`).
  - **Background Service Worker (`src/background/index.ts`):** Calls `POST http://127.0.0.1:8000/api/analyze` per tab, deduplicates requests, aborts stale in-flight requests on navigation, and continues analysis even when the popup is closed.
  - **Popup UI (`src/popup/App.tsx`):** Displays video metadata, verdict badge, clickbait score, confidence, AI explanation, thumbnail alignment check, expandable summary, and clickable timestamp jump.
- **FastAPI Backend (`backend/`):**
  - `GET /` & `GET /health` — Service info and health check
  - `GET /api/transcript/{video_id}` — Multilingual transcript extraction (`youtube-transcript-api`) with 7-day SQLite cache and 429 cooldown protection
  - `POST /api/analyze` — Multimodal Gemini Flash analysis (`title` + `thumbnail` + `transcript`) with 24-hour SQLite verdict cache and browser-transcript fallback validation

---

## Installation & Configuration

### 1. Backend Setup

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
```

Edit `backend/.env` and set your Gemini API key:

```env
GEMINI_API_KEY=your_actual_gemini_api_key_here
GEMINI_MODEL=gemini-3.5-flash-lite
```

### 2. Extension Build

From the project root (`BaitBuddy/`):

```powershell
npm install
npm run build
```

This outputs the loadable Chrome extension into `dist/`.

---

## Running BaitBuddy

### 1. Start the Backend

Double-click `start-backend.bat` in the project root, or run:

```powershell
.\start-backend.bat
```

Verify the server is running at `http://127.0.0.1:8000/health` and Swagger UI at `http://127.0.0.1:8000/docs`.

### 2. Load the Extension in Chrome

1. Open `chrome://extensions/` in Google Chrome.
2. Enable **Developer mode** (top-right toggle).
3. Click **Load unpacked** and select `BaitBuddy/dist` (or extract `BaitBuddy-extension.zip` and select that folder).
4. Pin **BaitBuddy** from the Extensions toolbar.

---

## Demonstration Guide

1. **Non-Watch Page:** Open `https://www.youtube.com/` and click the BaitBuddy icon → popup shows **Extension Active** and `"Open a YouTube video to get started."`
2. **Watch & Play:** Open any YouTube video and press play:
   - The animated robot mascot appears in the top-right corner of the player (`Analyzing...` purple thinking state).
   - Once complete, the speech bubble updates with the color-coded verdict (`Worth Watching`, `Partially Misleading`, `Clickbait`, or `Insufficient Evidence`), short explanation, and clickable `▶ Jump to MM:SS` button.
   - After 10 seconds, the speech bubble minimizes automatically; click the mascot to reopen it, or `✕` to dismiss for the current video.
3. **Popup Details:** Click the BaitBuddy toolbar icon to view the **Thumbnail Check** (`Aligned` / `Partially Aligned` / `Misleading` / `Unknown`), clickbait score, confidence, and expandable **Summary**.
4. **Caching Speedup:** Reload or revisit the same video — SQLite caching serves both transcript and verdict in milliseconds without re-calling YouTube or Gemini.
5. **Dev Avatar Preview (No API Quota):** Run `npm run dev` and open `http://localhost:5173/preview.html` to inspect all 5 mascot states interactively.
