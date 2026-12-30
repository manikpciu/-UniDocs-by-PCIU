@echo off
rem Starts the real UniDocs site. The first time, it runs the setup.
rem "start-unidocs.cmd setup" runs the setup again, for example to change the Gmail account.
setlocal
cd /d "%~dp0"
set "DATA=%USERPROFILE%\UniDocsDemo\mysql"
set "MYSQLD=C:\xampp\mysql\bin\mysqld.exe"
if not exist "%DATA%\mysql" echo Database folder not found: "%DATA%" & pause & exit /b 1

call :listening 3307
if not errorlevel 1 goto ready
echo Starting the database...
start "UniDocs database" /min "%MYSQLD%" --no-defaults "--datadir=%DATA%" --port=3307 --bind-address=127.0.0.1 --console
for /l %%i in (1,1,30) do (
  call :listening 3307
  if not errorlevel 1 goto ready
  ping -n 2 127.0.0.1 >nul
)
echo The database did not start on port 3307.
pause
exit /b 1

:ready
if /i "%~1"=="setup" goto setup
if exist ".env" goto run
:setup
set "DB_HOST=127.0.0.1"
set "DB_PORT=3307"
set "DB_USER=root"
set "DB_PASS="
call npm run -s setup
if errorlevel 1 pause & exit /b 1
echo.
echo Copy the admin link above if there is one, then
pause

:run
call :listening 5000
if not errorlevel 1 echo Port 5000 is in use. Close the UniDocs demo window, then start this again. & pause & exit /b 1
start "" http://localhost:5000
call npm start
pause
exit /b %errorlevel%

:listening
netstat -ano -p tcp | findstr /r /c:":%1 .*LISTENING" >nul
exit /b %errorlevel%
