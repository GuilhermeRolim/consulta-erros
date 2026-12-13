@echo off
net session >nul 2>nul
if errorlevel 1 ( echo Execute como Administrador. & pause & exit /b 1 )
schtasks /run /tn "ConsultaErros"
echo Servidor iniciado. Teste: http://localhost:3000
pause
