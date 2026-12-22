@echo off
setlocal
cd /d "%~dp0"
set "PYTHONUTF8=1"
chcp 65001 >nul
py -3.12 -V >nul 2>&1
if not errorlevel 1 goto launcher
python -V >nul 2>&1
if errorlevel 1 goto missing
python start.py --extended
goto done
:launcher
py -3.12 start.py --extended
:done
set "result=%errorlevel%"
if not "%result%"=="0" echo The command did not complete. See README.md.
pause
exit /b %result%
:missing
echo Please install Python 3.12 and extract the entire ZIP first.
pause
exit /b 1
