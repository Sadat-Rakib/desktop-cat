param(
  [Parameter(Mandatory=$true)][string]$Action,
  [int]$X = 0, [int]$Y = 0, [int]$X2 = 0, [int]$Y2 = 0,
  [int]$ProcessId = 0, [string]$OutputPath = ''
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public static class DesktopTestInput {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr value);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [StructLayout(LayoutKind.Sequential)] struct Point { public int X,Y; }
  [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(Point point);
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr window, uint flags);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
  [DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint dx, uint dy, uint data, UIntPtr state);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr state);
  [DllImport("user32.dll")] static extern bool EnumWindows(WindowCallback callback, IntPtr state);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr hwnd, WindowCallback callback, IntPtr state);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr hwnd, StringBuilder text, int max);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
  delegate bool WindowCallback(IntPtr hwnd, IntPtr state);

  public static uint ForegroundPid() {
    uint result;
    GetWindowThreadProcessId(GetForegroundWindow(), out result);
    return result;
  }
  public static string Hit(int x, int y) {
    var window = GetAncestor(WindowFromPoint(new Point { X=x, Y=y }),2);
    var text = new StringBuilder(512);
    uint pid;
    GetWindowThreadProcessId(window,out pid);
    GetWindowText(window,text,text.Capacity);
    return String.Format("{0} {1}", pid,text);
  }

  public static string[] Text(int expected) {
    var output = new List<string>();
    WindowCallback read = (hwnd, state) => {
      var text = new StringBuilder(7000);
      if (GetWindowText(hwnd, text, text.Capacity) > 0) output.Add(text.ToString());
      return true;
    };
    EnumWindows((hwnd, state) => {
      uint pid;
      GetWindowThreadProcessId(hwnd, out pid);
      if (pid != expected || !IsWindowVisible(hwnd)) return true;
      read(hwnd, state);
      EnumChildWindows(hwnd, read, state);
      return true;
    }, IntPtr.Zero);
    return output.ToArray();
  }
}
'@
$null = [DesktopTestInput]::SetProcessDpiAwarenessContext([IntPtr]::new(-4))
if ($Action -eq 'text') { [DesktopTestInput]::Text($ProcessId); return }
if ($Action -eq 'foreground') { [DesktopTestInput]::ForegroundPid(); return }
if ($Action -eq 'hit') { [DesktopTestInput]::Hit($X,$Y); return }
if ($Action -eq 'screenshot') {
  $image = [System.Drawing.Bitmap]::new($X2,$Y2)
  $graphics = [System.Drawing.Graphics]::FromImage($image)
  try {
    $graphics.CopyFromScreen($X,$Y,0,0,$image.Size)
    $image.Save($OutputPath,[System.Drawing.Imaging.ImageFormat]::Png)
  } finally { $graphics.Dispose(); $image.Dispose() }
  return
}
if ($Action -eq 'escape') {
  [DesktopTestInput]::keybd_event(27,0,0,[UIntPtr]::Zero)
  [DesktopTestInput]::keybd_event(27,0,2,[UIntPtr]::Zero)
  return
}
if (![DesktopTestInput]::SetCursorPos($X,$Y)) { throw 'The test cursor could not be moved.' }
Start-Sleep -Milliseconds 240
if ($Action -eq 'move') { return }
$down,$up = if ($Action -eq 'right') { 8,16 } else { 2,4 }
[DesktopTestInput]::mouse_event($down,0,0,0,[UIntPtr]::Zero)
if ($Action -eq 'drag') {
  for ($step=1; $step -le 8; $step++) {
    $null = [DesktopTestInput]::SetCursorPos([int]($X + ($X2-$X)*$step/8),[int]($Y + ($Y2-$Y)*$step/8))
    Start-Sleep -Milliseconds 45
  }
} else { Start-Sleep -Milliseconds 105 }
[DesktopTestInput]::mouse_event($up,0,0,0,[UIntPtr]::Zero)
Start-Sleep -Milliseconds 130
