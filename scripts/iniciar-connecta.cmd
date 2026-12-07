@echo off
rem Arranca o e-Connecta: Docker (base de dados), API e site.
rem Duplo clique: arranca (se preciso) e abre a caixa de entrada no browser.
rem Com /arranque (usado no arranque do Windows): arranca sem abrir o browser.
rem Deixe esta janela aberta enquanto usa o e-Connecta (pode minimizar).
title e-Connecta
cd /d C:\dev\connecta
set "ABRIR=1"
if /i "%~1"=="/arranque" set "ABRIR=0"
set "ESPERA=%SystemRoot%\System32\timeout.exe"

echo.
echo  === e-Connecta ===
echo.

rem Se o e-Connecta ja estiver a correr, basta abrir a pagina.
curl -s -m 3 -o nul http://localhost:4000/health
if not errorlevel 1 (
  echo  O e-Connecta ja esta a funcionar.
  if "%ABRIR%"=="1" start "" http://localhost:3300/caixa
  "%ESPERA%" /t 3 /nobreak >nul
  exit /b 0
)

docker info >nul 2>&1
if not errorlevel 1 goto docker_pronto
echo  A abrir o Docker Desktop...
start "" "%LOCALAPPDATA%\Programs\DockerDesktop\Docker Desktop.exe"
echo  A esperar que o Docker fique pronto (pode demorar 1 a 3 minutos)...
:espera
"%ESPERA%" /t 5 /nobreak >nul
docker info >nul 2>&1
if errorlevel 1 goto espera

:docker_pronto
echo  Docker pronto.
echo  A ligar a base de dados...
call pnpm db:up
if errorlevel 1 goto erro_bd
call pnpm db:migrate >nul 2>&1

echo.
echo  A arrancar o e-Connecta. Endereco: http://localhost:3300/caixa
echo.
echo  NAO FECHE ESTA JANELA enquanto usa o e-Connecta (pode minimizar).
echo.
if "%ABRIR%"=="1" start "" cmd /c ""%ESPERA%" /t 35 /nobreak >nul & start http://localhost:3300/caixa"
call pnpm dev
pause
exit /b 0

:erro_bd
echo.
echo  ERRO: nao foi possivel ligar a base de dados.
echo  Tire uma foto a esta janela e envie ao Claude.
pause
exit /b 1
