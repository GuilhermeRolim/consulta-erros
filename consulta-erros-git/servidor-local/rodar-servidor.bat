@echo off
cd /d "%~dp0.."
:loop
echo [%date% %time%] iniciando servidor >> servidor-local\servidor.log
node --env-file=servidor-local\config.env server.js >> servidor-local\servidor.log 2>&1
echo [%date% %time%] servidor parou, reiniciando em 5 s >> servidor-local\servidor.log
timeout /t 5 /nobreak >nul
goto loop
