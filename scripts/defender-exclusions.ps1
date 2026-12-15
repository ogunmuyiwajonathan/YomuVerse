<#
.SYNOPSIS
  Adds Windows Defender exclusions for YomuVerse development on this machine.

.DESCRIPTION
  Run ONCE, from an ELEVATED (Administrator) PowerShell:
      powershell -ExecutionPolicy Bypass -File scripts\defender-exclusions.ps1

  Dev startup pays for Defender scanning every file Vite/Electron touches:
  the project tree, node_modules (incl. the .vite dep-optimizer cache) and the
  Electron dev binary are read/written thousands of times per launch. Path
  exclusions for this repo remove that tax. Expected gain: the single largest
  warm-up win available on a Defender-on dev machine (exact seconds are in
  docs/STARTUP-DIAGNOSIS.md once measured with/without).

  This script changes NOTHING until you run it as administrator. It does not
  disable Defender, tamper protection, or real-time protection globally —
  it only excludes this project's folders.

  To undo later (elevated):
      Remove-MpPreference -ExclusionPath "<project>", "<project>\node_modules\.vite", "<project>\node_modules\electron\dist"
#>

$ErrorActionPreference = 'Stop'

# Must be elevated: Add-MpPreference requires admin.
$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    Write-Host 'This script must run from an ELEVATED PowerShell (Run as administrator).' -ForegroundColor Yellow
    Write-Host 'No changes were made.'
    exit 1
}

$root = Split-Path -Parent $PSScriptRoot
$paths = @(
    $root                                  # project folder (source files)
    (Join-Path $root 'node_modules\.vite') # Vite dep-optimizer cache
    (Join-Path $root 'node_modules\electron\dist') # Electron dev binary
)

foreach ($path in $paths) {
    if (Test-Path -LiteralPath $path) {
        Add-MpPreference -ExclusionPath $path
        Write-Host "Excluded: $path"
    } else {
        Write-Host "Skipped (not present): $path" -ForegroundColor DarkYellow
    }
}

Write-Host ''
Write-Host 'Current Defender path exclusions:'
(Get-MpPreference).ExclusionPath | ForEach-Object { "  $_" }
Write-Host ''
Write-Host 'Done. Exclusions apply immediately - no reboot needed.'
Write-Host 'Tip: run `npm run dev` twice - the first run rebuilds the .vite cache, the second shows the warm gain.'
