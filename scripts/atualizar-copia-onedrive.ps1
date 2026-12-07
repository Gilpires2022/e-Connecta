# Atualiza a cópia do código do e-Connecta no OneDrive.
#
#   SOFTWARES PRÓPRIOS\e-Connecta\                     -> versão mais recente
#   SOFTWARES PRÓPRIOS\e-Connecta\Versões anteriores\  -> cada versão antiga, com a data no nome
#
# Só copia o código guardado (git). Nunca copia o .env, senhas, chaves nem a base de dados.
$ErrorActionPreference = 'Stop'

$origem = 'C:\dev\connecta'
$base = Join-Path $env:USERPROFILE 'OneDrive\DOCUMENTOS GILBERTO\DOCUMENTOS  - GILBERTO\SOFTWARES PRÓPRIOS'
$dest = Join-Path $base 'e-Connecta'
$anteriores = Join-Path $dest 'Versões anteriores'

function Nome-Livre([string]$pasta, [string]$nome) {
  $alvo = Join-Path $pasta $nome
  $n = 2
  while (Test-Path -LiteralPath $alvo) { $alvo = Join-Path $pasta "$nome ($n)"; $n++ }
  return $alvo
}

# Data de uma versão: a que está no VERSÃO.txt, ou a do package.json, ou a da pasta.
function Data-Da-Versao([string]$pasta) {
  $v = Join-Path $pasta 'VERSÃO.txt'
  if (Test-Path -LiteralPath $v) {
    $linha = (Get-Content -LiteralPath $v -Encoding UTF8 -TotalCount 1)
    if ($linha -match '(\d{4}-\d{2}-\d{2}_\d{2}h\d{2})') { return $Matches[1] }
  }
  $p = Join-Path $pasta 'package.json'
  $quando = if (Test-Path -LiteralPath $p) { (Get-Item -LiteralPath $p).LastWriteTime } else { (Get-Item -LiteralPath $pasta).LastWriteTime }
  return $quando.ToString('yyyy-MM-dd_HH\hmm')
}

Write-Host ''
Write-Host ' === Atualizar cópia do e-Connecta no OneDrive ===' -ForegroundColor Cyan
Write-Host ''

# O código tem de estar todo guardado antes de copiar.
$porGuardar = git -C $origem status --porcelain
if ($porGuardar) {
  Write-Host ' Atenção: há alterações ainda não guardadas no e-Connecta. Vou copiar a última versão guardada.' -ForegroundColor Yellow
}

New-Item -ItemType Directory -Force -Path $anteriores | Out-Null

# 1) A versão que está agora na pasta e-Connecta passa para "Versões anteriores".
$atuais = @(Get-ChildItem -LiteralPath $dest -Force | Where-Object { $_.Name -ne 'Versões anteriores' })
if ($atuais.Count -gt 0) {
  $nome = Data-Da-Versao $dest
  if (Test-Path -LiteralPath (Join-Path $dest '.git')) {
    # Uma pasta .git vazia (sem registos) não pode parar a cópia.
    $primeiro = try { & { $ErrorActionPreference = 'Continue'; git -C $dest log -1 --format=%h 2>$null } } catch { $null }
    if ($primeiro -eq '967e894') { $nome = '2026-11-16 (primeira versão)' }
  }
  $pastaVelha = Nome-Livre $anteriores $nome
  New-Item -ItemType Directory -Path $pastaVelha | Out-Null
  $atuais | Move-Item -Destination $pastaVelha
  Write-Host " Versão anterior guardada em: Versões anteriores\$(Split-Path $pastaVelha -Leaf)"
}

# 2) A cópia separada criada a 19/11 também vai para "Versões anteriores" (só acontece uma vez).
$copiaSeparada = Join-Path $base 'Connecta (cópia de segurança)'
if (Test-Path -LiteralPath $copiaSeparada) {
  $alvo = Nome-Livre $anteriores "$(Data-Da-Versao $copiaSeparada) (cópia de segurança)"
  Move-Item -LiteralPath $copiaSeparada -Destination $alvo
  Write-Host " Cópia antiga arrumada em: Versões anteriores\$(Split-Path $alvo -Leaf)"
}

# 3) Copia a versão atual (só ficheiros guardados no git: sem .env, sem chaves, sem node_modules).
$agora = Get-Date -Format 'yyyy-MM-dd_HH\hmm'
$zip = Join-Path $env:TEMP "connecta-$agora.zip"
git -C $origem archive --format=zip -o $zip HEAD
Expand-Archive -LiteralPath $zip -DestinationPath $dest -Force
Remove-Item -LiteralPath $zip
$commit = git -C $origem log -1 --format='%h - %s'
@(
  "Versão de $agora",
  "Último registo: $commit",
  '',
  'Esta pasta é uma CÓPIA do código. O e-Connecta funciona a partir de C:\dev\connecta.',
  'Para instalar noutro computador, veja COMO INSTALAR.txt.'
) | Set-Content -LiteralPath (Join-Path $dest 'VERSÃO.txt') -Encoding UTF8

Write-Host ''
Write-Host " Pronto. Versão mais recente ($agora) em:" -ForegroundColor Green
Write-Host "   $dest"
Write-Host ''
