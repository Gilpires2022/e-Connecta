@echo off
rem Arranca o Connecta: Docker (base de dados), API e site.
rem Basta fazer duplo clique. Deixe esta janela aberta enquanto usa o Connecta.
title Connecta
cd /d C:\dev\connecta

echo.
echo  === Connecta ===
echo.

docker info >nul 2>&1
if errorlevel 1 (
  echo  A abrir o Docker Desktop...
  start "" "%LOCALAPPDATA%\Programs\DockerDesktop\Docker Desktop.exe"
  echo  A esperar que o Docker fique pronto ^(pode demorar 1 a 2 minutos^)...
  :espera
  timeout /t 5 /nobreak >nul
  docker info >nul 2>&1
  if errorlevel 1 goto espera
)
echo  Docker pronto.

echo  A ligar a base de dados...
call pnpm db:up
if errorlevel 1 (
  echo.
  echo  ERRO: nao foi possivel ligar a base de dados. Tire uma foto a esta janela e envie ao Claude.
  pause
  exit /b 1
)
call pnpm db:migrate >nul 2>&1

echo.
echo  A arrancar o Connecta. Daqui a ~30 segundos abra no browser:
echo      http://localhost:3000
echo.
echo  NAO FECHE ESTA JANELA enquanto usa o Connecta.
echo.
start "" cmd /c "timeout /t 35 /nobreak >nul & start http://localhost:3000/caixa"
call pnpm dev
pause
