# PowerShell script to clean up temporary build artifacts, old APK exports, and heavy backups (Plan A)
# Run with: .\cleanup.ps1

Write-Host "=== Starting Project Cleanup (Plan A) ===" -ForegroundColor Cyan

$initialSize = (Get-ChildItem -Recurse -Force -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum).Sum
Write-Host "Current total project size: $([math]::Round($initialSize / 1MB, 2)) MB" -ForegroundColor Yellow

$global:deletedCount = 0
$global:freedBytes = 0

function Remove-TargetFiles {
    param([string]$Path, [string]$Filter = "*", [switch]$Recurse)
    if (Test-Path $Path) {
        $files = Get-ChildItem -Path $Path -Filter $Filter -Recurse:$Recurse -File -ErrorAction SilentlyContinue
        foreach ($file in $files) {
            try {
                $size = $file.Length
                Remove-Item -LiteralPath $file.FullName -Force -ErrorAction Stop
                $global:freedBytes += $size
                $global:deletedCount++
                Write-Host "Removed: $($file.FullName) ($([math]::Round($size / 1MB, 2)) MB)" -ForegroundColor Gray
            } catch {
                Write-Host "Could not remove: $($file.FullName)" -ForegroundColor Red
            }
        }
    }
}

# 1. Root APKs
Write-Host "`n[1/4] Cleaning root APK files..." -ForegroundColor Green
Remove-TargetFiles -Path "." -Filter "*.apk"

# 2. Exports APKs
Write-Host "`n[2/4] Cleaning exported APKs..." -ForegroundColor Green
Remove-TargetFiles -Path "exports" -Filter "*.apk" -Recurse

# 3. Android build outputs (.cache/android/out)
Write-Host "`n[3/4] Cleaning Android build output APKs and idsig..." -ForegroundColor Green
Remove-TargetFiles -Path ".cache\android\out" -Filter "*.apk"
Remove-TargetFiles -Path ".cache\android\out" -Filter "*.idsig"

# 4. Old backups in bond-forge and operator-forge
Write-Host "`n[4/4] Cleaning old forge backups..." -ForegroundColor Green
if (Test-Path ".cache\bond-forge\backups") {
    Get-ChildItem -Path ".cache\bond-forge\backups" -Directory -ErrorAction SilentlyContinue | ForEach-Object {
        $size = (Get-ChildItem -Path $_.FullName -Recurse -File -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum).Sum
        Remove-Item -LiteralPath $_.FullName -Recurse -Force -ErrorAction SilentlyContinue
        $global:freedBytes += $size
        $global:deletedCount++
        Write-Host "Removed backup folder: $($_.Name) ($([math]::Round($size / 1MB, 2)) MB)" -ForegroundColor Gray
    }
}

if (Test-Path ".cache\operator-forge\backups") {
    Get-ChildItem -Path ".cache\operator-forge\backups" -Directory -ErrorAction SilentlyContinue | ForEach-Object {
        $size = (Get-ChildItem -Path $_.FullName -Recurse -File -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum).Sum
        Remove-Item -LiteralPath $_.FullName -Recurse -Force -ErrorAction SilentlyContinue
        $global:freedBytes += $size
        $global:deletedCount++
        Write-Host "Removed backup folder: $($_.Name) ($([math]::Round($size / 1MB, 2)) MB)" -ForegroundColor Gray
    }
}

$finalSize = (Get-ChildItem -Recurse -Force -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum).Sum
Write-Host "`n=== Cleanup Complete ===" -ForegroundColor Cyan
Write-Host "Files removed: $global:deletedCount" -ForegroundColor Green
Write-Host "Space freed: $([math]::Round($global:freedBytes / 1MB, 2)) MB" -ForegroundColor Green
Write-Host "New total project size: $([math]::Round($finalSize / 1MB, 2)) MB" -ForegroundColor Yellow
