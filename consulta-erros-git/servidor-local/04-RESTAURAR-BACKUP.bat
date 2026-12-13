@echo off
setlocal
cd /d "%~dp0.."
title Restaurar backup - Consulta
echo Use SOMENTE com o servidor parado (rode PARAR.bat antes).
echo Arraste o arquivo backup.zip para esta janela e tecle Enter:
set /p ZIP=
set ZIP=%ZIP:"=%
if not exist "%ZIP%" ( echo Arquivo nao encontrado. & pause & exit /b 1 )
if exist dados\consulta.db (
  echo Ja existe uma base em dados\ . Ela sera guardada em dados-antes-da-restauracao.
  if exist dados-antes-da-restauracao ( echo A pasta dados-antes-da-restauracao ja existe. Renomeie-a e tente de novo. & pause & exit /b 1 )
  move dados dados-antes-da-restauracao >nul
)
mkdir dados
powershell -NoProfile -Command "Expand-Archive -LiteralPath $env:ZIP -DestinationPath 'dados' -Force"
if errorlevel 1 ( echo Falha ao descompactar. & pause & exit /b 1 )
if not exist dados\consulta.db ( echo O zip nao tem consulta.db: nao parece um backup deste sistema. & pause & exit /b 1 )
echo Restaurado. Execute INICIAR-SERVIDOR.bat ou reinicie o computador.
pause
