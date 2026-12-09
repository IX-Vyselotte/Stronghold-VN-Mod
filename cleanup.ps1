# Safe project-size cleanup wrapper (replaces the old aggressive "Plan A" script).
#
# The previous version of this file deleted every root/exported APK and ALL Operator
# Forge and bond-forge backups. That behaviour is removed on purpose: this wrapper only
# calls tools/project-size.mjs, which is dry-run by default and never deletes code,
# data, runtime art, Forge backups, gamedata snapshots, node_modules or the kept
# APK copies (root APK, exports latest*.apk, .cache/android/out/*-final.apk).
#
# Usage:
#   .\cleanup.ps1                  report only (default)
#   .\cleanup.ps1 -Apply           remove safe candidates (prompts first)
#   .\cleanup.ps1 -Apply -Yes      remove safe candidates without prompting
#   .\cleanup.ps1 -Json            machine-readable report

param(
    [switch]$Apply,
    [switch]$Yes,
    [switch]$Json,
    [string]$Root
)

$ErrorActionPreference = 'Stop'
$repoRoot = if ($Root) { $Root } else { $PSScriptRoot }
if (-not $repoRoot) { $repoRoot = (Get-Location).Path }

$toolArgs = @()
if ($Apply) { $toolArgs += '--apply' }
if ($Yes) { $toolArgs += '--yes' }
if ($Json) { $toolArgs += '--json' }
$toolArgs += @('--root', $repoRoot)

& node (Join-Path $repoRoot 'tools\project-size.mjs') @toolArgs
exit $LASTEXITCODE
