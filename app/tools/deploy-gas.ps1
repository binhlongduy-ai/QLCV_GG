<#
.SYNOPSIS
  Script tự động hóa kiểm thử, đẩy backend lên Google Apps Script, kiểm tra health-check,
  sinh cấu hình frontend/config.js từ app/.env và (tùy chọn) mở server kiểm thử cục bộ.

.EXAMPLE
  .\tools\deploy-gas.ps1
  .\tools\deploy-gas.ps1 -SkipTests -Serve
#>
param(
  [switch]$SkipTests,
  [switch]$Serve
)

$ErrorActionPreference = 'Stop'
$AppRoot = Split-Path -Parent $PSScriptRoot
$BackendDir = Join-Path $AppRoot 'backend'
$EnvFile = Join-Path $AppRoot '.env'

Write-Host '=== QLCV CBTD - Trien khai & Kiem thu ket noi GAS ===' -ForegroundColor Cyan

# 1. Kiem tra clasp dang nhap
Write-Host "`n[1/5] Kiem tra tai khoan clasp..." -ForegroundColor Yellow
Push-Location $BackendDir
try {
  $authOut = clasp show-authorized-user 2>&1
  if ($LASTEXITCODE -ne 0) {
    throw "Chua dang nhap clasp. Chay 'clasp login' truoc. Chi tiet: $authOut"
  }
  Write-Host ($authOut -join "`n") -ForegroundColor Green
} finally {
  Pop-Location
}

# 2. Chay test backend/architecture (neu khong -SkipTests)
if (-not $SkipTests) {
  Write-Host "`n[2/5] Chay bo kiem thu (npm test)..." -ForegroundColor Yellow
  Push-Location $AppRoot
  try {
    npm test
    if ($LASTEXITCODE -ne 0) { throw 'Bo kiem thu that bai, dung trien khai.' }
  } finally {
    Pop-Location
  }
} else {
  Write-Host "`n[2/5] Bo qua npm test (-SkipTests)." -ForegroundColor DarkGray
}

# Doc API_URL va GOOGLE_CLIENT_ID tu app/.env (dung cho buoc deploy va health-check).
$apiUrl = ''
$clientId = ''
if (Test-Path $EnvFile) {
  foreach ($line in Get-Content $EnvFile) {
    $t = $line.Trim()
    if (-not $t -or $t.StartsWith('#')) { continue }
    if ($t -match '^API_URL=(.*)$') { $apiUrl = $Matches[1].Trim() }
    if ($t -match '^GOOGLE_CLIENT_ID=(.*)$') { $clientId = $Matches[1].Trim() }
  }
}

# 3. Day ma nguon len Google Apps Script
Write-Host "`n[3/5] Day ma nguon backend len Apps Script (clasp push)..." -ForegroundColor Yellow
Push-Location $BackendDir
try {
  clasp push --force
  if ($LASTEXITCODE -ne 0) { throw 'clasp push that bai.' }
} finally {
  Pop-Location
}

# 3b. clasp push chi cap nhat HEAD. Web App ma frontend goi (API_URL) chay phien ban co dinh,
#     nen phai tao phien ban moi va tro deployment do toi phien ban moi.
if ($apiUrl -match '/macros/s/([^/]+)/exec') {
  $deploymentId = $Matches[1]
  $commit = (git -C $AppRoot rev-parse --short HEAD 2>$null)
  $desc = "deploy-gas " + $commit + " " + (Get-Date -Format 'yyyy-MM-dd HH:mm')
  Write-Host "Tao phien ban moi cho deployment $deploymentId ..." -ForegroundColor Yellow
  Push-Location $BackendDir
  try {
    clasp deploy -i $deploymentId -d $desc
    if ($LASTEXITCODE -ne 0) { throw 'clasp deploy that bai.' }
  } finally {
    Pop-Location
  }
} else {
  Write-Host '[CANH BAO] API_URL khong co dang /macros/s/<id>/exec: bo qua buoc tao phien ban. Kiem tra lai trong Apps Script.' -ForegroundColor Magenta
}

# 4. Sinh frontend/config.js tu app/.env va kiem tra bien
Write-Host "`n[4/5] Sinh frontend/config.js tu .env..." -ForegroundColor Yellow
Push-Location $AppRoot
try {
  node tools/build.js config
  if ($LASTEXITCODE -ne 0) { throw 'build.js config that bai.' }
} finally {
  Pop-Location
}

if (-not $clientId) {
  Write-Host '[CANH BAO] GOOGLE_CLIENT_ID trong app/.env dang trong! Dang nhap Google se chua hoat dong cho den khi dien Client ID.' -ForegroundColor Magenta
}

# 5. Kiem tra health-check API_URL
Write-Host "`n[5/5] Kiem tra health-check Web App (/exec)..." -ForegroundColor Yellow
if ($apiUrl) {
  try {
    $resp = Invoke-RestMethod -Uri $apiUrl -Method Get -TimeoutSec 15
    Write-Host ("Health-check OK: " + ($resp | ConvertTo-Json -Compress)) -ForegroundColor Green
  } catch {
    Write-Host ("Loi goi API_URL ($apiUrl): " + $_.Exception.Message) -ForegroundColor Red
  }
} else {
  Write-Host 'Khong tim thay API_URL trong app/.env.' -ForegroundColor Magenta
}

# 6. Tuy chon khoi chay server cuc bo tai http://localhost:8080
if ($Serve) {
  Write-Host "`nKhoi chay server kiem thu tai http://localhost:8080 ..." -ForegroundColor Cyan
  $frontendDir = Join-Path $AppRoot 'frontend'
  if (Get-Command python -ErrorAction SilentlyContinue) {
    python -m http.server 8080 --directory $frontendDir
  } elseif (Get-Command py -ErrorAction SilentlyContinue) {
    py -m http.server 8080 --directory $frontendDir
  } else {
    throw 'Khong tim thay python/py de mo HTTP server cuc bo.'
  }
}
