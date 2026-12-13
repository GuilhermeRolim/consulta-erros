@echo off
net session >nul 2>nul
if errorlevel 1 ( echo Execute como Administrador. & pause & exit /b 1 )
schtasks /end /tn "ConsultaErros" >nul 2>nul
powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.CommandLine -like '*server.js*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }"
echo Servidor parado. Para ligar de novo: INICIAR-SERVIDOR.bat
pause
