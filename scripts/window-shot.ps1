# scripts/window-shot.ps1 -- capture the REAL OS window, native caption buttons included.
#
# Why this exists: a CDP `Page.captureScreenshot` only covers the web contents, so it cannot
# show the Windows caption strip that `titleBarOverlay` draws. To prove the caption strip and
# the renderer header are the same colour and height (D-43) the evidence has to come from the
# desktop.
#
# It uses `PrintWindow` first, which renders the window into a bitmap from its own device
# context WITHOUT raising it, so the owner's focus is never taken (D-35). If that comes back
# blank - which some compositors do - it falls back to bringing the window forward and copying
# the screen region.
#
# Usage: powershell -NoProfile -ExecutionPolicy Bypass -File scripts/window-shot.ps1 <out.png> [-ForceForeground]
#
# -ForceForeground skips PrintWindow and raises the window. That takes OS focus for about a
# second, and it is the only way to get the caption BUTTONS themselves, which PrintWindow
# does not composite.

param(
  [Parameter(Mandatory = $true)][string]$Out,
  [switch]$ForceForeground
)

Add-Type -AssemblyName System.Drawing

Add-Type @"
using System;
using System.Drawing;
using System.Runtime.InteropServices;
public class Win32 {
  [StructLayout(LayoutKind.Sequential)]
  public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }

  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr hWnd, IntPtr hdcBlt, uint nFlags);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("shcore.dll")] public static extern int SetProcessDpiAwareness(int value);

  // PW_RENDERFULLCONTENT = 2: required for composited / GPU-rendered windows on Windows 8+.
  public const uint PW_RENDERFULLCONTENT = 2;
}
"@ -ReferencedAssemblies System.Drawing, System.Windows.Forms

# PowerShell starts DPI-unaware, so GetWindowRect reports a virtualised 1280x720 and the screen
# copy misses the right edge of a 150%-scaled window - including the caption buttons this script
# exists to prove. Opt into per-monitor DPI before measuring anything.
try { [Win32]::SetProcessDpiAwareness(2) | Out-Null } catch { [Win32]::SetProcessDPIAware() | Out-Null }

$proc = Get-Process electron -ErrorAction SilentlyContinue |
  Where-Object { $_.MainWindowTitle -eq 'YomuVerse' } |
  Select-Object -First 1

if (-not $proc) { Write-Error 'no YomuVerse Electron window found'; exit 1 }

$handle = $proc.MainWindowHandle
if ($handle -eq [IntPtr]::Zero) { Write-Error 'window handle is zero'; exit 1 }

$rect = New-Object Win32+RECT
if (-not [Win32]::GetWindowRect($handle, [ref]$rect)) { Write-Error 'GetWindowRect failed'; exit 1 }

$width = $rect.Right - $rect.Left
$height = $rect.Bottom - $rect.Top
if ($width -le 0 -or $height -le 0) { Write-Error "bad window rect: ${width}x${height}"; exit 1 }

$bitmap = New-Object System.Drawing.Bitmap $width, $height
$graphics = [System.Drawing.Graphics]::FromImage($bitmap)
$hdc = $graphics.GetHdc()
$printed = [Win32]::PrintWindow($handle, $hdc, [Win32]::PW_RENDERFULLCONTENT)
$graphics.ReleaseHdc($hdc)
$graphics.Dispose()

# A blank render is uniformly black; anything real has at least some variation.
function Test-Blank([System.Drawing.Bitmap]$bmp) {
  $samples = @(@(10, 10), @(50, 200), ([int]($bmp.Width / 2)), ([int]($bmp.Height - 10)))
  $first = $bmp.GetPixel($samples[0][0], $samples[0][1])
  foreach ($s in $samples) {
    if ($bmp.GetPixel($s[0], $s[1]) -ne $first) { return $false }
  }
  return $true
}

# `SetForegroundWindow` is refused unless the calling process owns the current foreground or
# received the last input event. When that happens CopyFromScreen silently captures whatever
# window IS on top (this produced a screenshot of the editor instead of YomuVerse). So: unlock
# the foreground lock with an Alt tap, attach to the foreground thread, raise, then VERIFY -
# never copy unless our handle really is the foreground window.
function Set-ReallyForeground([IntPtr]$handle) {
  [void][Win32]::ShowWindow($handle, 9) # SW_RESTORE
  Start-Sleep -Milliseconds 150
  [Win32]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero) # VK_MENU down
  [Win32]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero) # VK_MENU up
  $fg = [Win32]::GetForegroundWindow()
  $fgPid = [uint32]0
  $fgThread = [Win32]::GetWindowThreadProcessId($fg, [ref]$fgPid)
  $me = [Win32]::GetCurrentThreadId()
  [void][Win32]::AttachThreadInput($me, $fgThread, $true)
  [void][Win32]::BringWindowToTop($handle)
  [void][Win32]::SetForegroundWindow($handle)
  [void][Win32]::AttachThreadInput($me, $fgThread, $false)
  Start-Sleep -Milliseconds 500
  return ([Win32]::GetForegroundWindow() -eq $handle)
}

$method = 'printwindow'
if ($ForceForeground -or -not $printed -or (Test-Blank $bitmap)) {
  $bitmap.Dispose()
  # Fallback: raise the window and copy the screen region. This DOES take focus, so it only
  # runs when the non-intrusive path failed.
  $raised = $false
  for ($try = 0; $try -lt 3 -and -not $raised; $try++) {
    $raised = Set-ReallyForeground $handle
    if (-not $raised) { Start-Sleep -Milliseconds 400 }
  }
  if (-not $raised) {
    Write-Error 'could not raise the YomuVerse window; refusing to capture the window on top'
    exit 1
  }
  # A minimised window reports its 160x28 iconic rect (at -32000), so measure again after the
  # restore, not before it.
  $rect = New-Object Win32+RECT
  if (-not [Win32]::GetWindowRect($handle, [ref]$rect)) { Write-Error 'GetWindowRect failed after restore'; exit 1 }
  $width = $rect.Right - $rect.Left
  $height = $rect.Bottom - $rect.Top
  if ($width -le 0 -or $height -le 0) { Write-Error "bad window rect after restore: ${width}x${height}"; exit 1 }
  $bitmap = New-Object System.Drawing.Bitmap $width, $height
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.CopyFromScreen($rect.Left, $rect.Top, 0, 0, $bitmap.Size)
  $graphics.Dispose()
  $method = 'foreground-copy'
}

$dir = Split-Path -Parent $Out
if ($dir -and -not (Test-Path $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
$bitmap.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png)

# Sample the caption strip and the header underneath it. If `titleBarOverlay` matches the
# header, these two colours must be identical.
$caption = $bitmap.GetPixel($width - 20, 30)
$header = $bitmap.GetPixel([int]($width / 2), 30)
$stripTop = $bitmap.GetPixel([int]($width / 2), 2)
$stripBottom = $bitmap.GetPixel([int]($width / 2), 61)
$bitmap.Dispose()

Write-Output "wrote $Out (${width}x${height}) via $method"
Write-Output ("caption(px {0},30) = #{1:X2}{2:X2}{3:X2}" -f ($width - 20), $caption.R, $caption.G, $caption.B)
Write-Output ("header (px {0},30) = #{1:X2}{2:X2}{3:X2}" -f ([int]($width / 2)), $header.R, $header.G, $header.B)
Write-Output ("strip top    (y=2)  = #{0:X2}{1:X2}{2:X2}" -f $stripTop.R, $stripTop.G, $stripTop.B)
Write-Output ("strip bottom (y=61) = #{0:X2}{1:X2}{2:X2}" -f $stripBottom.R, $stripBottom.G, $stripBottom.B)