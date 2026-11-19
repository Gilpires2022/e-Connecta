@echo off
chcp 65001 >nul
rem Atualiza a copia de seguranca do codigo do Connecta no OneDrive.
rem So copia o codigo guardado (git): nunca copia o .env, senhas, chaves nem a base de dados.
title Atualizar copia do Connecta
set "ORIGEM=C:\dev\connecta"
set "COPIA=C:\Users\Gilberto Pires\OneDrive\DOCUMENTOS GILBERTO\DOCUMENTOS  - GILBERTO\SOFTWARES PRÓPRIOS\Connecta (cópia de segurança)"

if not exist "%COPIA%\.git" (
  echo  A criar a copia em:
  echo    %COPIA%
  git clone "%ORIGEM%" "%COPIA%"
) else (
  echo  A atualizar a copia em:
  echo    %COPIA%
  git -C "%COPIA%" pull --ff-only "%ORIGEM%" main
)
if errorlevel 1 (
  echo.
  echo  ERRO ao atualizar a copia. Tire uma foto a esta janela e envie ao Claude.
) else (
  echo.
  echo  Copia atualizada.
)
pause
