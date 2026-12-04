using System;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

class WindowProbe
{
    [StructLayout(LayoutKind.Sequential)]
    internal struct Rect { public int Left, Top, Right, Bottom; }

    [StructLayout(LayoutKind.Sequential)]
    internal struct MonitorInfo { public int Size; public Rect Monitor; public Rect Work; public uint Flags; }

    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern IntPtr GetShellWindow();
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd, out Rect rect);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hwnd);
    [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr hwnd, uint flags);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr hwnd, StringBuilder name, int max);
    [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr monitor, ref MonitorInfo info);
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr hwnd, int attribute, out Rect rect, int size);

    static void Main()
    {
        SetProcessDpiAwarenessContext(new IntPtr(-4));
        string previous = null;
        for (;;)
        {
            string current = ReadWindow();
            if (current != previous)
            {
                Console.WriteLine(current);
                previous = current;
            }
            Thread.Sleep(450);
        }
    }

    static string ReadWindow()
    {
        var handle = GetForegroundWindow();
        if (handle == IntPtr.Zero || handle == GetShellWindow() || IsIconic(handle)) return "0 0 0 0 0";
        var name = new StringBuilder(96);
        GetClassName(handle, name, name.Capacity);
        if (name.ToString() == "WorkerW" || name.ToString() == "Progman" || name.ToString() == "Shell_TrayWnd") return "0 0 0 0 0";
        Rect rect;
        if (DwmGetWindowAttribute(handle, 9, out rect, Marshal.SizeOf(typeof(Rect))) != 0 && !GetWindowRect(handle, out rect)) return "0 0 0 0 0";
        var monitor = new MonitorInfo { Size = Marshal.SizeOf(typeof(MonitorInfo)) };
        bool fullscreen = GetMonitorInfo(MonitorFromWindow(handle, 2), ref monitor)
            && Math.Abs(rect.Left - monitor.Monitor.Left) <= 2 && Math.Abs(rect.Top - monitor.Monitor.Top) <= 2
            && Math.Abs(rect.Right - monitor.Monitor.Right) <= 2 && Math.Abs(rect.Bottom - monitor.Monitor.Bottom) <= 2;
        return string.Format("{0} {1} {2} {3} {4}", fullscreen ? 1 : 0, rect.Left, rect.Top, rect.Right - rect.Left, rect.Bottom - rect.Top);
    }
}
