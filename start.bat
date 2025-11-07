@echo off
echo Starting Real Estate Automation System...
echo.

REM Check if Node.js is installed
node --version >nul 2>&1
if %errorlevel% neq 0 (
    echo Error: Node.js is not installed or not in PATH
    echo Please install Node.js from https://nodejs.org/
    pause
    exit /b 1
)

REM Check if dependencies are installed
if not exist "node_modules" (
    echo Installing dependencies...
    npm install
    echo.
)

REM Start the application
echo Starting the application...
node server.js

if %errorlevel% neq 0 (
    echo.
    echo An error occurred. Press any key to exit.
    pause
)