@echo off
rem Starts the UniDocs demo with its own database server on port 3307.
rem It does not use the XAMPP database or MySQL Server 8.0.
setlocal
cd /d "%~dp0"
set "DATA=%USERPROFILE%\UniDocsDemo\mysql"
set "MYSQLD=C:\xampp\mysql\bin\mysqld.exe"
if not exist "%DATA%\mysql" echo Database folder not found: "%DATA%" & pause & exit /b 1

call :listening 5000
if not errorlevel 1 echo Port 5000 is already in use. The demo may already be running: http://localhost:5000 & pause & exit /b 1

call :listening 3307
if not errorlevel 1 goto ready
echo Starting the demo database...
start "UniDocs demo database" /min "%MYSQLD%" --no-defaults "--datadir=%DATA%" --port=3307 --bind-address=127.0.0.1 --console
for /l %%i in (1,1,30) do (
  call :listening 3307
  if not errorlevel 1 goto ready
  ping -n 2 127.0.0.1 >nul
)
echo The demo database did not start on port 3307.
pause
exit /b 1

:ready
set "DB_HOST=127.0.0.1"
set "DB_PORT=3307"
set "DB_USER=root"
set "DB_PASS="
set "PORT=5000"
echo Open http://localhost:5000 in the browser. Press Ctrl+C here to stop the site.
call npm run demo
pause
exit /b

:listening
netstat -ano -p TCP | findstr /r /c:":%1 .*LISTENING" >nul
exit /b %errorlevel%