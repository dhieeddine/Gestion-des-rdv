@echo off
setlocal enabledelayedexpansion
title MediCare+ - Startup Script
color 0A

echo ============================================
echo       MediCare+ - Starting Services
echo ============================================
echo.

:: Load environment variables - URL sans le & problématique
set "MONGODB_URL=mongodb+srv://dhia_db:root@cluster0.xtxby2e.mongodb.net/medicare?retryWrites=true&w=majority"
set "JWT_SECRET=medicare_jwt_super_secret_key_2026"
set "JWT_EXPIRES_IN=7d"

echo [ENV] MongoDB URL configured
echo [ENV] JWT Secret configured
echo.

:: Check if node is installed
where node >nul 2>nul
if %ERRORLEVEL% neq 0 (
    echo [ERROR] Node.js is not installed!
    echo Please install Node.js from https://nodejs.org/
    pause
    exit /b 1
)

echo [OK] Node.js found: 
node --version
echo.

:: Start Auth Service (Port 3001)
echo [1/5] Starting Auth Service on port 3001...
cd /d "%~dp0services\auth-service\src"
start "Auth Service - Port 3001" cmd /k "set "MONGODB_URL=mongodb+srv://dhia_db:root@cluster0.xtxby2e.mongodb.net/medicare?retryWrites=true&w=majority" && set JWT_SECRET=%JWT_SECRET% && set JWT_EXPIRES_IN=%JWT_EXPIRES_IN% && node index.js"
timeout /t 3 /nobreak >nul

:: Start Doctor Service (Port 3002)
echo [2/5] Starting Doctor Service on port 3002...
cd /d "%~dp0services\doctor-service\src"
start "Doctor Service - Port 3002" cmd /k "set "MONGODB_URL=mongodb+srv://dhia_db:root@cluster0.xtxby2e.mongodb.net/medicare?retryWrites=true&w=majority" && node index.js"
timeout /t 2 /nobreak >nul

:: Start Appointment Service (Port 3003)
echo [3/5] Starting Appointment Service on port 3003...
cd /d "%~dp0services\appointment-service\src"
start "Appointment Service - Port 3003" cmd /k "set "MONGODB_URL=mongodb+srv://dhia_db:root@cluster0.xtxby2e.mongodb.net/medicare?retryWrites=true&w=majority" && node index.js"
timeout /t 2 /nobreak >nul

:: Start API Gateway (Port 3000)
echo [4/5] Starting API Gateway on port 3000...
cd /d "%~dp0services\api-gateway\src"
start "API Gateway - Port 3000" cmd /k "set JWT_SECRET=%JWT_SECRET% && node index.js"
timeout /t 2 /nobreak >nul

:: Start Frontend (Port 5173)
echo [5/5] Starting Frontend on port 5173...
cd /d "%~dp0frontend"
start "Frontend - Port 5173" cmd /k "npm run dev"

echo.
echo ============================================
echo       All Services Started!
echo ============================================
echo.
echo Services running:
echo   - Auth Service:        http://localhost:3001
echo   - Doctor Service:      http://localhost:3002
echo   - Appointment Service: http://localhost:3003
echo   - API Gateway:         http://localhost:3000
echo   - Frontend:            http://localhost:5173
echo.
echo Admin credentials:
echo   - Email:    admin@medicare.com
echo   - Password: Admin123!
echo.
echo Press any key to open the app in browser...
pause >nul

start http://localhost:5173
