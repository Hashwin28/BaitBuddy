@echo off
setlocal
cd /d "%~dp0backend"

if not exist ".venv\Scripts\uvicorn.exe" (
  echo [BaitBuddy] Virtual environment not found in backend\.venv
  echo Run: python -m venv .venv ^&^& .\.venv\Scripts\pip install -r requirements.txt
  pause
  exit /b 1
)

if not exist ".env" (
  echo [BaitBuddy] WARNING: backend\.env not found.
  echo Copy backend\.env.example to backend\.env and set GEMINI_API_KEY before running AI analysis.
)

echo [BaitBuddy] Starting FastAPI backend at http://127.0.0.1:8000 ...
".venv\Scripts\uvicorn.exe" app.main:app --host 127.0.0.1 --port 8000 --reload
