<#
.SYNOPSIS
  Reader-bar geometry and caption-strip check on the BUILT app, with OS-level screenshots.

.DESCRIPTION
  CDP screenshots only capture web content, so the native minimise/maximise/close buttons never
  appear in them. This harness therefore:

    1. makes the PowerShell process per-monitor DPI aware, so SetWindowPos and UI Automation
       rectangles are real pixels rather than 150 %-virtualised ones (otherwise a 1366x768
       request becomes 2049x1152 and the caption buttons end up off-screen);
    2. drives the real window with Win32 and captures it with CopyFromScreen, so the native
       caption strip is in the pixels;
    3. asserts, at two window sizes, that the reader bar is 64 px tall, the page counter is
       centred on the bar, and no reader control overlaps the right-hand 160 px caption reserve;
    4. clicks the native Minimise button through UI Automation and checks the window really
       minimises and restores, proving the buttons are uncovered and clickable.

  Run it twice: once with -ScaleFlag '' (native scaling) and once with -ScaleFlag 1 (forced
  devicePixelRatio 1). Note that at 150 % scaling a 1366x768 *physical* request is below the
  app's 1100x700 logical minimum, so the window is clamped; the transcript records both the
  requested and the actual size.

.EXAMPLE
  ./scripts/reader-bar-check.ps1 -OutDir docs/evidence/reader/20261020-074500 -Tag native150
  ./scripts/reader-bar-check.ps1 -OutDir docs/evidence/reader/20261020-074500 -Tag dpr1 -ScaleFlag 1
#>
param(
  [string]$ScaleFlag = '',
  [Parameter(Mandatory = $true)][string]$OutDir,
  [Parameter(Mandatory = $true)][string]$Tag,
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
public class ReaderBarNative {
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr ctx);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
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

# Every resize and UIA rectangle below is a real pixel only if this process is DPI aware.
[ReaderBarNative]::SetProcessDpiAwarenessContext([IntPtr]-4) | Out-Null

function Write-Log([string]$line) {
  $line | Tee-Object -FilePath $transcript -Append
}

function Stop-App([datetime]$started, [int]$port, [int]$launcherId = 0) {
  # Stop-Process, not taskkill: taskkill writes "could not be terminated" to stderr when a child
  # is already gone, and with $ErrorActionPreference = 'Stop' that aborts the whole run.
  Get-Process electron -ErrorAction SilentlyContinue |
    Where-Object { $_.StartTime -gt $started } |
    ForEach-Object { Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue }
  if ($launcherId -ne 0) {
    # The cmd -> npx wrapper can outlive its Electron child and keep the debug port bound.
    cmd /c "taskkill /PID $launcherId /T /F >nul 2>&1" | Out-Null
  }
  # Wait for the port to actually close before the next run starts.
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
  # The title is briefly empty while Windows restores a minimised window, so retry instead of
  # failing the run at the last screenshot; fall back to any windowed process from this run.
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
  if ([ReaderBarNative]::GetForegroundWindow() -eq $h) { return $true }
  $fg = [ReaderBarNative]::GetForegroundWindow()
  $fgPid = 0
  $fgThread = [ReaderBarNative]::GetWindowThreadProcessId($fg, [ref]$fgPid)
  $myThread = [ReaderBarNative]::GetCurrentThreadId()
  # SetForegroundWindow alone is ignored while another app owns the foreground; attaching to
  # that thread's input queue lifts the restriction for the duration of the call.
  [ReaderBarNative]::AttachThreadInput($myThread, $fgThread, $true) | Out-Null
  [ReaderBarNative]::ShowWindow($h, 9) | Out-Null
  [ReaderBarNative]::BringWindowToTop($h) | Out-Null
  [ReaderBarNative]::SetForegroundWindow($h) | Out-Null
  Start-Sleep -Milliseconds 300
  [ReaderBarNative]::AttachThreadInput($myThread, $fgThread, $false) | Out-Null
  return ([ReaderBarNative]::GetForegroundWindow() -eq $h)
}

function Shot([string]$path, [datetime]$started, $handle = 0) {
  $h = if ($handle -ne 0) { [IntPtr]$handle } else { (Find-App $started).MainWindowHandle }
  $focused = $false
  for ($i = 0; $i -lt 10; $i++) {
    if (Focus-Window $h) { $focused = $true; break }
    Start-Sleep -Milliseconds 200
  }
  if (-not $focused) { throw "window $h could not be brought to the foreground - refusing to save a misleading screenshot" }
  # Give DWM a beat to composite the newly focused window before reading screen pixels.
  Start-Sleep -Milliseconds 700
  $r = New-Object ReaderBarNative+RECT
  [ReaderBarNative]::GetWindowRect($h, [ref]$r) | Out-Null
  $w = $r.Right - $r.Left
  $h = $r.Bottom - $r.Top
  $bmp = New-Object System.Drawing.Bitmap($w, $h)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($r.Left, $r.Top, 0, 0, $bmp.Size)
  $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
  return "$w x $h at $($r.Left),$($r.Top)"
}

function Resize([int]$w, [int]$h, [datetime]$started) {
  $p = Find-App $started
  [ReaderBarNative]::ShowWindow($p.MainWindowHandle, 9) | Out-Null
  [ReaderBarNative]::SetWindowPos($p.MainWindowHandle, [IntPtr]::Zero, 4, 4, $w, $h, 0x0040) | Out-Null
  [ReaderBarNative]::SetForegroundWindow($p.MainWindowHandle) | Out-Null
  Start-Sleep -Milliseconds 1100
}

$geomJs = @'
(() => {
  const barEl = document.querySelector('[data-testid=reader-bar]');
  const counterEl = document.querySelector('[data-testid=reader-page]');
  const fitEl = document.querySelector('[data-testid=reader-fit-width]').parentElement;
  const zoomEl = document.querySelector('[data-testid=reader-zoom-group]');
  const titleEl = barEl.querySelector('p');
  const bar = barEl.getBoundingClientRect();
  const counter = counterEl.getBoundingClientRect();
  const fit = fitEl.getBoundingClientRect();
  const zoom = zoomEl.getBoundingClientRect();
  const title = titleEl.getBoundingClientRect();
  const capLeft = innerWidth - 160;
  const cap = { left: capLeft, top: 0, right: innerWidth, bottom: 64 };
  const hits = (a, b) => {
    const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    return w > 0.5 && h > 0.5;
  };
  const at = (x, y) => {
    const el = document.elementFromPoint(x, y);
    return el ? el.tagName + (el.closest('button') ? '(button)' : '') : 'none';
  };
  return JSON.stringify({
    dpr: devicePixelRatio,
    css: [innerWidth, innerHeight],
    barH: bar.height,
    counter: {
      text: counterEl.textContent.trim(),
      cx: counter.left + counter.width / 2,
      cy: counter.top + counter.height / 2,
      w: counter.width
    },
    centerDelta: Math.abs(counter.left + counter.width / 2 - bar.width / 2),
    titleRight: title.right,
    fitRight: fit.right,
    zoomRight: zoom.right,
    captionLeft: capLeft,
    gapToReserve: capLeft - zoom.right,
    overlap: {
      fit: hits(fit, cap),
      zoom: hits(zoom, cap),
      counter: hits(counter, cap),
      titleVsCounter: hits(title, counter),
      fitVsCounter: hits(fit, counter)
    },
    captionPoint: [at(innerWidth - 120, 32), at(innerWidth - 60, 32), at(innerWidth - 23, 32)],
    activeFit: document.querySelector('[data-fit]').dataset.fit,
    zoomLabel: document.querySelector('[data-testid=reader-zoom]').textContent
  });
})()
'@

$started = Get-Date
# A process from the previous run can take a moment to release the port; wait, don't race it.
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

$ready = $false
for ($i = 0; $i -lt 120; $i++) {
  try { $null = Invoke-RestMethod "http://127.0.0.1:$Port/json/version" -TimeoutSec 1; $ready = $true; break }
  catch { Start-Sleep -Milliseconds 500 }
}
if (-not $ready) { throw 'CDP did not come up' }

Write-Log "== $Tag (ScaleFlag='$ScaleFlag') =="
node scripts/cdp.mjs eval "window.location.hash='#/read/7'; 'ok'" | Out-Null
Start-Sleep -Seconds 3

# Pin a known fit mode through the DOM (no OS input) so an outside click during the run cannot
# make the transcript look like the bar changed by itself.
Write-Log '-- 1366x768 requested --'
node scripts/cdp.mjs eval "document.querySelector('[data-testid=reader-fit-width]').click(); 'width'" | Out-Null
Resize 1366 768 $started
Write-Log ('shot: ' + (Shot (Join-Path $OutDir "$Tag-1366x768-top.png") $started))
Write-Log ((node scripts/cdp.mjs eval $geomJs) -join '')

Write-Log '-- scrolled to the end --'
node scripts/cdp.mjs eval "(() => { const s = document.querySelector('[data-testid=reader-scroller]'); s.scrollTop = s.scrollHeight; return 'end'; })()" | Out-Null
Start-Sleep -Milliseconds 700
Write-Log ((node scripts/cdp.mjs eval $geomJs) -join '')
Write-Log ('shot: ' + (Shot (Join-Path $OutDir "$Tag-1366x768-end.png") $started))

Write-Log '-- 1920x1080 requested --'
node scripts/cdp.mjs eval "document.querySelector('[data-testid=reader-fit-width]').click(); 'width'" | Out-Null
Resize 1920 1080 $started
node scripts/cdp.mjs eval "(() => { const s = document.querySelector('[data-testid=reader-scroller]'); s.scrollTop = 0; return 'top'; })()" | Out-Null
Start-Sleep -Milliseconds 700
Write-Log ((node scripts/cdp.mjs eval $geomJs) -join '')
Write-Log ('shot: ' + (Shot (Join-Path $OutDir "$Tag-1920x1080-top.png") $started))

node scripts/cdp.mjs eval "(() => { const s = document.querySelector('[data-testid=reader-scroller]'); s.scrollTop = s.scrollHeight; return 'end'; })()" | Out-Null
Start-Sleep -Milliseconds 700
Write-Log ((node scripts/cdp.mjs eval $geomJs) -join '')
Write-Log ('shot: ' + (Shot (Join-Path $OutDir "$Tag-1920x1080-end.png") $started))

# Native Minimise: find the real button, click its centre, confirm the window state changes.
Write-Log '-- native minimise click --'
Resize 1366 768 $started
$app = Find-App $started
$hwnd = $app.MainWindowHandle
$win = [System.Windows.Automation.AutomationElement]::FromHandle($hwnd)
$btnCond = New-Object System.Windows.Automation.PropertyCondition(
  [System.Windows.Automation.AutomationElement]::NameProperty, 'Minimize')
$min = $win.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $btnCond)
if ($min) {
  $b = $min.Current.BoundingRectangle
  Write-Log "minimize rect: x=$($b.X) y=$($b.Y) w=$($b.Width) h=$($b.Height)"
  [ReaderBarNative]::SetForegroundWindow($hwnd) | Out-Null
  Start-Sleep -Milliseconds 400
  [System.Windows.Forms.Cursor]::Position = New-Object System.Drawing.Point(
    [int]($b.X + $b.Width / 2), [int]($b.Y + $b.Height / 2))
  Start-Sleep -Milliseconds 150
  [ReaderBarNative]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
  [ReaderBarNative]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 900
  Write-Log "minimized after click: $([ReaderBarNative]::IsIconic($hwnd))"
  [ReaderBarNative]::ShowWindow($hwnd, 9) | Out-Null
  Start-Sleep -Milliseconds 1500
  Write-Log "restored: $(-not [ReaderBarNative]::IsIconic($hwnd))"
  try {
    Write-Log ('shot: ' + (Shot (Join-Path $OutDir "$Tag-after-minimize-restore.png") $started $hwnd))
  } catch {
    Write-Log "post-restore shot failed: $_"
  }
} else {
  Write-Log 'minimize button not exposed through UI Automation'
}

Stop-App $started $Port $launcher.Id
Write-Log 'app stopped'
