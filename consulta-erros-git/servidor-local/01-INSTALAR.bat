@echo off
setlocal
cd /d "%~dp0.."
title Instalar - Consulta
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js nao encontrado.
  echo Instale o Node.js 22 LTS: abra o Prompt de Comando como Administrador e rode:
  echo    winget install OpenJS.NodeJS.LTS
  echo ou baixe em https://nodejs.org . Depois feche esta janela e execute este arquivo de novo.
  pause
  exit /b 1
)
node -e "var p=process.versions.node.split('.');process.exit((+p[0]>20||(+p[0]==20&&+p[1]>=6))?0:1)"
if errorlevel 1 (
  echo A versao do Node e antiga. Instale o Node.js 22 LTS e tente de novo.
  node -v
  pause
  exit /b 1
)
echo Instalando as dependencias, aguarde...
call npm ci --omit=dev
if errorlevel 1 (
  echo Falha ao instalar as dependencias. Confira a internet e tente de novo.
  pause
  exit /b 1
)
echo.
echo Instalado. Proximos passos:
echo  1. Abra servidor-local\config.env no Bloco de Notas e troque a SENHA_EQUIPE.
echo  2. Execute 02-INICIAR-COM-O-WINDOWS.bat (botao direito, Executar como administrador).
pause
