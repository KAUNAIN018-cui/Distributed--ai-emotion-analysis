@echo off
cd /d "%~dp0"
if exist ".venv\Scripts\activate.bat" call .venv\Scripts\activate.bat
echo Running Distributed Emotion Analysis...
where mpiexec >nul 2>&1
if %ERRORLEVEL%==0 (
    mpiexec -n 4 python main.py
) else if exist "C:\Program Files\Microsoft MPI\Bin\mpiexec.exe" (
    echo Found Microsoft MPI runtime at C:\Program Files\Microsoft MPI\Bin\mpiexec.exe
    "C:\Program Files\Microsoft MPI\Bin\mpiexec.exe" -n 4 python main.py
) else (
    echo.
    echo MPI runtime not found. Running the serial baseline instead.
    python serial.py
)
pause
