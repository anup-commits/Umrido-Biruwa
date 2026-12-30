@echo off
cd /d "%~dp0"
if not exist .venv\Scripts\python.exe python -m venv .venv
if errorlevel 1 goto done
.venv\Scripts\python.exe -m pip install -q -r requirements.txt
if errorlevel 1 goto done
echo Open http://127.0.0.1:8000
.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1
:done
pause
