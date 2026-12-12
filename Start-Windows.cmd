@echo off
setlocal
cd /d "%~dp0"
where py.exe >nul 2>nul
if errorlevel 1 goto pythononly
py -3.12 start.py
goto end
:pythononly
python start.py
:end
if errorlevel 1 (
  echo Check that 64-bit Python 3.12 is installed. Extract the whole ZIP before starting.
  pause
  exit /b 1
)
