@echo off
cd /d "%~dp0"
echo Starting Distributed Emotion Analysis System...
echo.

if exist ".venv\Scripts\activate.bat" call .venv\Scripts\activate.bat

start "Emotion API (port 8000)" cmd /k "cd /d %~dp0 && (if exist .venv\Scripts\activate.bat call .venv\Scripts\activate.bat) && python -m uvicorn backend.app:app --reload --host 127.0.0.1 --port 8000"
timeout /t 3 /nobreak >nul
start "Emotion UI (port 3000)" cmd /k "cd /d %~dp0 && npm run dev"

echo.
echo  API:  http://127.0.0.1:8000/docs
echo  UI:   http://localhost:3000
echo.
pause
