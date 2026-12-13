@echo off
setlocal
title Ligar na internet (Tailscale Funnel)
set "TS=tailscale"
if exist "%ProgramFiles%\Tailscale\tailscale.exe" set "TS=%ProgramFiles%\Tailscale\tailscale.exe"
"%TS%" version >nul 2>nul
if errorlevel 1 (
  echo Tailscale nao encontrado. Instale em https://tailscale.com/download e entre com sua conta.
  echo Depois leia o passo 3 do LEIA-ME-LOCAL.txt.
  pause
  exit /b 1
)
echo Ligando o endereco publico, aguarde...
"%TS%" funnel --bg --https=443 localhost:3000
echo.
"%TS%" funnel status
echo.
echo O endereco https://...ts.net acima e o endereco do site. Ele continua depois de reiniciar o computador.
pause
