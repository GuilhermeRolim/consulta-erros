@echo off
setlocal
title Iniciar com o Windows - Consulta
net session >nul 2>nul
if errorlevel 1 (
  echo Execute este arquivo como Administrador: botao direito, Executar como administrador.
  pause
  exit /b 1
)
findstr /c:"TROQUE-ESTA-SENHA" "%~dp0config.env" >nul
if not errorlevel 1 (
  echo Troque a SENHA_EQUIPE em config.env antes de continuar.
  pause
  exit /b 1
)
schtasks /create /tn "ConsultaErros" /tr "\"%~dp0rodar-servidor.bat\"" /sc onstart /ru SYSTEM /rl HIGHEST /f
if errorlevel 1 ( echo Falha ao criar a tarefa. & pause & exit /b 1 )
schtasks /run /tn "ConsultaErros"
echo.
echo Pronto. O servidor inicia sozinho quando o Windows liga.
echo Teste neste computador: http://localhost:3000
echo Para a internet, execute 03-LIGAR-INTERNET.bat.
pause
