@echo off
rem Copia o backup diario para outra pasta ou disco. Uso: COPIA-DO-BACKUP.bat D:\copias
setlocal
cd /d "%~dp0.."
if "%~1"=="" ( echo Uso: COPIA-DO-BACKUP.bat PASTA-DESTINO & exit /b 1 )
if not exist "%~1" mkdir "%~1"
if not exist dados\backup\backup.zip ( echo Ainda nao ha backup. & exit /b 1 )
copy /y dados\backup\backup.zip "%~1\backup-%date:~6,4%-%date:~3,2%-%date:~0,2%.zip" >nul
echo Copiado para %~1
