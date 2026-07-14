# 同时启动：前端 + TCP桥接 + 车牌推理
$Root = Split-Path $PSScriptRoot -Parent
Set-Location $Root

function Test-Port($port) {
    $conn = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
    return [bool]$conn
}

Write-Host "=== 小车控制 Web 环境启动 ===" -ForegroundColor Cyan

if (-not (Test-Port 8899)) {
    Write-Host "[启动] 车牌推理服务 :8899"
    Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$Root'; npm run inference"
    Start-Sleep -Seconds 3
} else { Write-Host "[跳过] 推理服务已在运行 :8899" -ForegroundColor Yellow }

if (-not (Test-Port 8888)) {
    Write-Host "[启动] TCP 桥接服务 :8888"
    Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$Root'; npm run bridge"
    Start-Sleep -Seconds 1
} else { Write-Host "[跳过] 桥接服务已在运行 :8888" -ForegroundColor Yellow }

if (-not (Test-Port 5173)) {
    Write-Host "[启动] 前端开发服务 :5173"
    Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$Root'; npm run dev"
} else { Write-Host "[跳过] 前端已在运行 :5173" -ForegroundColor Yellow }

Write-Host ""
Write-Host "访问地址:" -ForegroundColor Green
Write-Host "  前端:     http://localhost:5173"
Write-Host "  推理API:  http://localhost:8899/api/health"
Write-Host "  TCP桥接:  ws://localhost:8888"
