@echo off
REM One-command start without Docker (Windows). Needs Python 3.9+ (python.org, tick "Add to PATH").
cd /d "%~dp0"
if not exist .venv ( python -m venv .venv )
call .venv\Scripts\activate.bat
pip install -q -U -r requirements.txt
where ffmpeg >nul 2>nul || (
  echo ffmpeg not found - installing with winget...
  winget install -e --id Gyan.FFmpeg --accept-source-agreements --accept-package-agreements
  echo Close this window and run run.bat again so Windows picks up ffmpeg.
  pause
  exit /b
)
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /c:"IPv4"') do echo Phone URL: http://%%a:8787
python -u ruvo_server.py
pause
