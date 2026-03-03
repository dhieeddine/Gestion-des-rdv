@echo off
echo ========================================
echo    MediCare+ - Installation des packages
echo ========================================
echo.

echo Installation des packages du frontend...
cd frontend
call npm install
cd ..

echo.
echo Installation des packages de l'API Gateway...
cd services\api-gateway
call npm install
cd ..\..

echo.
echo Installation des packages du Auth Service...
cd services\auth-service
call npm install
cd ..\..

echo.
echo Installation des packages du Doctor Service...
cd services\doctor-service
call npm install
cd ..\..

echo.
echo Installation des packages de l'Appointment Service...
cd services\appointment-service
call npm install
cd ..\..

echo.
echo ========================================
echo    Installation terminee!
echo ========================================
pause
