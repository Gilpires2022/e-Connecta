@echo off
rem Atualiza a copia do codigo do e-Connecta no OneDrive (ver atualizar-copia-onedrive.ps1).
title Atualizar copia do e-Connecta
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0atualizar-copia-onedrive.ps1"
if errorlevel 1 (
  echo.
  echo  ERRO ao atualizar a copia. Tire uma foto a esta janela e envie ao Claude.
)
pause
