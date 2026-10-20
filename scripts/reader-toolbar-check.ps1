<#
.SYNOPSIS
  Reader toolbar states (hover / pressed / selected) plus real OS clicks, on the BUILT app.

.DESCRIPTION
  Complements reader-bar-check.ps1. It drives the actual mouse, so what it captures is what a
  user sees, and it proves the bar still receives clicks after it became a drag region:

    * back arrow - hover, then pressed (the release is done off the button, so no navigation);
    * zoom "+"   - hover, then pressed; the release must move 100 -> 125, "-" back to 100;
    * fit pill   - after clicking "Height", the pill must be filled (`nav-active`);
    * caption    - elementFromPoint over the reserved 160 px must never hit one of our controls,
                   and the real Minimise rect must not move while the chapter scrolls.

  Each of the two window sizes is exercised separately, so run it twice: once with native
  scaling and once with -ScaleFlag 1. At 150 % a 1366x768 *physical* request is below the app's
  1100x700 logical minimum, so that cell is clamped; the transcript records the real size.

.EXAMPLE
  ./scripts/reader-toolbar-check.ps1 -OutDir docs/evidence/reader/20261020-075035 -Tag toolbar-native
  ./scripts/reader-toolbar-check.ps1 -OutDir docs/evidence/reader/20261020-075035 -Tag toolbar-dpr1 -ScaleFlag 1
#>
param(
  [Parameter(Mandatory = $true)][string]$OutDir,
  [Parameter(Mandatory = $true)][string]$Tag,
  [string]$ScaleFlag = '',
  [int]$Port = 9334
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$transcript = Join-Path $OutDir "$Tag-transcript.txt"

Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class ToolbarNative {
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr ctx);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr h, ref POINT p);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint attach, uint attachTo, bool on);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint dx, uint dy, uint data, UIntPtr extra);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
}
"@
[ToolbarNative]::SetProcessDpiAwarenessContext([IntPtr]-4) | Out-Null

function Write-Log([string]$line) { $line | Tee-Object -FilePath $transcript -Append }

function Stop-App([datetime]$started, [int]$port, [int]$launcherId = 0) {
  Get-Process electron -ErrorAction SilentlyContinue |
    Where-Object { $_.StartTime -gt $started } |
    ForEach-Object { Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue }
  if ($launcherId -ne 0) {
    cmd /c "taskkill /PID $launcherId /T /F >nul 2>&1" | Out-Null
  }
  for ($i = 0; $i -lt 20; $i++) {
    if ((Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue |
        Measure-Object).Count -eq 0) { return }
    $owner = (Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue |
      Select-Object -First 1).OwningProcess
    if ($owner) { Stop-Process -Id $owner -Force -ErrorAction SilentlyContinue }
    Start-Sleep -Milliseconds 300
  }
}

function Find-App([datetime]$started) {
  for ($i = 0; $i -lt 24; $i++) {
    $candidates = Get-Process electron -ErrorAction SilentlyContinue |
      Where-Object { $_.StartTime -gt $started -and $_.MainWindowHandle -ne 0 }
    $p = $candidates | Where-Object { $_.MainWindowTitle -eq 'YomuVerse' } | Select-Object -First 1
    if (-not $p) { $p = $candidates | Select-Object -First 1 }
    if ($p) { return $p }
    Start-Sleep -Milliseconds 250
  }
  throw 'app window not found'
}

function Focus-Window([IntPtr]$h) {
  if ([ToolbarNative]::GetForegroundWindow() -eq $h) { return $true }
  $fg = [ToolbarNative]::GetForegroundWindow()
  $fgPid = 0
  $fgThread = [ToolbarNative]::GetWindowThreadProcessId($fg, [ref]$fgPid)
  $myThread = [ToolbarNative]::GetCurrentThreadId()
  [ToolbarNative]::AttachThreadInput($myThread, $fgThread, $true) | Out-Null
  [ToolbarNative]::ShowWindow($h, 9) | Out-Null
  [ToolbarNative]::BringWindowToTop($h) | Out-Null
  [ToolbarNative]::SetForegroundWindow($h) | Out-Null
  Start-Sleep -Milliseconds 300
  [ToolbarNative]::AttachThreadInput($myThread, $fgThread, $false) | Out-Null
  return ([ToolbarNative]::GetForegroundWindow() -eq $h)
}

function Shot([string]$path, [datetime]$started) {
  $p = Find-App $started
  $h = $p.MainWindowHandle
  $focused = $false
  for ($i = 0; $i -lt 10; $i++) {
    if (Focus-Window $h) { $focused = $true; break }
    Start-Sleep -Milliseconds 200
  }
  if (-not $focused) { throw "window $h could not be brought to the foreground - refusing to save a misleading screenshot" }
  Start-Sleep -Milliseconds 700
  $r = New-Object ToolbarNative+RECT
  [ToolbarNative]::GetWindowRect($p.MainWindowHandle, [ref]$r) | Out-Null
  $w = $r.Right - $r.Left
  $h = $r.Bottom - $r.Top
  $bmp = New-Object System.Drawing.Bitmap($w, $h)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($r.Left, $r.Top, 0, 0, $bmp.Size)
  $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
  return "$w x $h at $($r.Left),$($r.Top)"
}

function Eval([string]$js) { return (node scripts/cdp.mjs eval $js) -join '' }

function CenterOf([string]$js) {
  return Eval "(() => { const r = $js; return JSON.stringify({x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height}); })()" | ConvertFrom-Json
}

function ScreenPoint([double]$cssX, [double]$cssY) {
  return New-Object System.Drawing.Point(
    [int]($origin.X + $cssX * $dpr),
    [int]($origin.Y + $cssY * $dpr))
}

function MoveTo([double]$cssX, [double]$cssY) {
  [System.Windows.Forms.Cursor]::Position = ScreenPoint $cssX $cssY
  Start-Sleep -Milliseconds 400
}

function PressAt([double]$cssX, [double]$cssY, [int]$holdMs = 320) {
  [System.Windows.Forms.Cursor]::Position = ScreenPoint $cssX $cssY
  Start-Sleep -Milliseconds 220
  [ToolbarNative]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds $holdMs
}

function Release() {
  [ToolbarNative]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 800
}

function ClickAt([double]$cssX, [double]$cssY) {
  PressAt $cssX $cssY 80
  Release
}

function NativeMinimizeRect([datetime]$started) {
  $app = Find-App $started
  $win = [System.Windows.Automation.AutomationElement]::FromHandle($app.MainWindowHandle)
  $cond = New-Object System.Windows.Automation.PropertyCondition(
    [System.Windows.Automation.AutomationElement]::NameProperty, 'Minimize')
  $min = $win.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $cond)
  if (-not $min) { return $null }
  return $min.Current.BoundingRectangle
}

$started = Get-Date
for ($i = 0; $i -lt 12; $i++) {
  if ((Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue |
      Measure-Object).Count -eq 0) { break }
  Start-Sleep -Milliseconds 500
}
if ((Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue | Measure-Object).Count -gt 0) {
  throw "port $Port is already in use - close the stale instance first"
}
$env:YOMU_CDP_PORT = "$Port"
$extra = if ($ScaleFlag) { " --force-device-scale-factor=$ScaleFlag" } else { '' }
$launcher = Start-Process -FilePath 'cmd.exe' -ArgumentList "/c npx electron-vite preview -- --remote-debugging-port=$Port$extra" -WindowStyle Hidden -PassThru
for ($i = 0; $i -lt 120; $i++) {
  try { $null = Invoke-RestMethod "http://127.0.0.1:$Port/json/version" -TimeoutSec 1; break }
  catch { Start-Sleep -Milliseconds 500 }
}
Start-Sleep -Seconds 2
Eval "window.location.hash='#/read/7'; 'ok'" | Out-Null
Start-Sleep -Seconds 3

$dpr = [double](Eval 'devicePixelRatio')
Write-Log "== $Tag (dpr=$dpr, ScaleFlag='$ScaleFlag') =="

$sizes = @(
  @{ w = 1366; h = 768; label = '1366x768' },
  @{ w = 1920; h = 1080; label = '1920x1080' }
)

foreach ($size in $sizes) {
  $app = Find-App $started
  $hwnd = $app.MainWindowHandle
  [ToolbarNative]::ShowWindow($hwnd, 9) | Out-Null
  [ToolbarNative]::SetWindowPos($hwnd, [IntPtr]::Zero, 4, 4, $size.w, $size.h, 0x0040) | Out-Null
  [ToolbarNative]::SetForegroundWindow($hwnd) | Out-Null
  Start-Sleep -Milliseconds 1300

  $origin = New-Object ToolbarNative+POINT
  $origin.X = 0; $origin.Y = 0
  [ToolbarNative]::ClientToScreen($hwnd, [ref]$origin) | Out-Null

  # Known starting state, set through the DOM so no OS click is involved.
  Eval "document.querySelector('[data-testid=reader-fit-width]').click(); 'width'" | Out-Null
  Start-Sleep -Milliseconds 400

  Write-Log "-- $($size.label): client $($origin.X),$($origin.Y) --"
  Write-Log ('state: ' + (Eval "(() => JSON.stringify({inner: [innerWidth, innerHeight], fit: document.querySelector('[data-fit]').dataset.fit, zoom: document.querySelector('[data-testid=reader-zoom]').textContent}))()"))

  # Back arrow: hover, then pressed; release elsewhere so the route does not change.
  $back = CenterOf "document.querySelector('[aria-label=Back]').getBoundingClientRect()"
  MoveTo $back.x $back.y
  Write-Log ('shot: ' + (Shot (Join-Path $OutDir "$Tag-$($size.label)-back-hover.png") $started))
  PressAt $back.x $back.y 320
  Write-Log ('shot: ' + (Shot (Join-Path $OutDir "$Tag-$($size.label)-back-pressed.png") $started))
  [System.Windows.Forms.Cursor]::Position = ScreenPoint ($back.x + 260) ($back.y + 120)
  Start-Sleep -Milliseconds 150
  Release
  Write-Log ('route after back cancel: ' + (Eval 'location.hash'))

  # Zoom +: hover, pressed, release (100 -> 125), then - back to 100.
  $plus = CenterOf "document.querySelector('[data-testid=reader-zoom]').nextElementSibling.getBoundingClientRect()"
  MoveTo $plus.x $plus.y
  Write-Log ('shot: ' + (Shot (Join-Path $OutDir "$Tag-$($size.label)-zoom-hover.png") $started))
  PressAt $plus.x $plus.y 320
  Write-Log ('shot: ' + (Shot (Join-Path $OutDir "$Tag-$($size.label)-zoom-pressed.png") $started))
  Release
  Write-Log ('after zoom +: ' + (Eval "document.querySelector('[data-testid=reader-zoom]').textContent"))

  $minus = CenterOf "document.querySelector('[data-testid=reader-zoom]').previousElementSibling.getBoundingClientRect()"
  ClickAt $minus.x $minus.y
  Write-Log ('after zoom -: ' + (Eval "document.querySelector('[data-testid=reader-zoom]').textContent"))

  # Selected fit pill.
  $height = CenterOf "document.querySelector('[data-testid=reader-fit-height]').getBoundingClientRect()"
  ClickAt $height.x $height.y
  Write-Log ('after Height click: ' + (Eval "(() => JSON.stringify({fit: document.querySelector('[data-fit]').dataset.fit, pageH: Math.round(document.querySelector('[data-page]').getBoundingClientRect().height)}))()"))
  Write-Log ('shot: ' + (Shot (Join-Path $OutDir "$Tag-$($size.label)-selected-height.png") $started))

  # Caption strip: none of our controls may reach into the reserved 160 px.
  Write-Log ('caption check: ' + (Eval "(() => { const capL = innerWidth - 160; const at = (x) => { const el = document.elementFromPoint(x, 32); return el ? el.tagName + (el.closest('button') ? '(button)' : '') : 'none'; }; const groups = ['reader-fit-width', 'reader-zoom-group', 'reader-page'].map((id) => { const el = document.querySelector('[data-testid=' + id + ']'); const r = (id === 'reader-fit-width' ? el.parentElement : el).getBoundingClientRect(); return { id, right: r.right, overlap: r.right > capL + 0.5 }; }); return JSON.stringify({inner: [innerWidth, innerHeight], dpr: devicePixelRatio, capLeft: capL, points: [at(innerWidth - 120), at(innerWidth - 60), at(innerWidth - 23)], groups}); })()"))

  # Native buttons must not move while the chapter scrolls.
  $before = NativeMinimizeRect $started
  Eval "(() => { const s = document.querySelector('[data-testid=reader-scroller]'); s.scrollTop = s.scrollHeight; return 'end'; })()" | Out-Null
  Start-Sleep -Milliseconds 900
  $after = NativeMinimizeRect $started
  Write-Log "native minimise before scroll: $($before.X),$($before.Y) $($before.Width)x$($before.Height)"
  Write-Log "native minimise after scroll:  $($after.X),$($after.Y) $($after.Width)x$($after.Height)"
  Write-Log ('shot: ' + (Shot (Join-Path $OutDir "$Tag-$($size.label)-scrolled-end.png") $started))
}

Stop-App $started $Port $launcher.Id
Write-Log 'app stopped'
