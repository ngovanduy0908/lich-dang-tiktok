// Mở web thành một app Windows: chạy máy chủ ẩn, hiện cửa sổ riêng, đóng cửa sổ thì tắt máy chủ.
// Biên dịch bằng csc có sẵn trong Windows (C# 5), xem dong-goi.bat.
using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("Lịch đăng TikTok")]
[assembly: AssemblyProduct("Lịch đăng TikTok")]

static class App {
  const string Title = "Lịch đăng TikTok", AppId = "LichDangTikTok.App", Url = "http://localhost:4321/";
  static readonly string Exe = Assembly.GetExecutingAssembly().Location, Root = Path.GetDirectoryName(Exe);

  [STAThread] static int Main(string[] args) {
    try {
      if (args.Length > 0 && args[0] == "--tao-icon") { CreateShortcut(); return 0; }
      Run(); return 0;
    } catch (Exception e) { MessageBox.Show(e.Message, Title, MessageBoxButtons.OK, MessageBoxIcon.Error); return 1; }
  }

  static void Run() {
    Process server = null, view = null; IntPtr win;
    // Bấm icon hai lần liền nhau thì lần sau chờ lần trước mở xong rồi chỉ đưa cửa sổ lên trước.
    using (var gate = new Mutex(false, "LichDangTikTok.Opening")) {
      try { gate.WaitOne(); } catch (AbandonedMutexException) { }
      try {
        win = FindWin();
        if (win != IntPtr.Zero) { if (IsIconic(win)) ShowWindow(win, 9); SetForegroundWindow(win); return; }
        if (State() == null) server = StartServer();
        view = OpenView();
        for (int i = 0; i < 300 && (win = FindWin()) == IntPtr.Zero; i++) Thread.Sleep(50);
        if (win != IntPtr.Zero) Brand(win);
      } catch { Kill(server); throw; }
      finally { gate.ReleaseMutex(); }
    }
    if (win == IntPtr.Zero) { Kill(server); throw new Exception("Không mở được cửa sổ app. Hãy thử lại."); }
    if (server == null) return; // máy chủ do nơi khác mở thì không tắt
    // Đóng cửa sổ khi còn bài đang gửi hoặc đang viết caption: làm nốt rồi mới tắt.
    int quiet = 0;
    while (quiet < 2 && !server.HasExited) {
      Thread.Sleep(1000);
      quiet = FindWin() == IntPtr.Zero && !Busy() ? quiet + 1 : 0;
    }
    Kill(server);
  }

  static void Kill(Process p) { try { if (p != null && !p.HasExited) { p.Kill(); p.WaitForExit(3000); } } catch { } }

  // Hỏi thẳng Windows xem cổng đã mở chưa; thử kết nối vào cổng đóng mất vài giây mỗi lần.
  static bool Listening() {
    foreach (var e in System.Net.NetworkInformation.IPGlobalProperties.GetIPGlobalProperties().GetActiveTcpListeners()) if (e.Port == 4321) return true;
    return false;
  }
  static string State() {
    if (!Listening()) return null;
    try {
      var r = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:4321/api/state"); r.Timeout = 3000; r.Proxy = null;
      using (var s = new StreamReader(r.GetResponse().GetResponseStream(), Encoding.UTF8)) { var t = s.ReadToEnd(); return t.Contains("\"hasKey\"") ? t : null; }
    } catch (WebException) { return null; }
  }
  static bool Busy() { var s = State(); return s != null && (!Regex.IsMatch(s, "\"sending\":0\\D") || Regex.IsMatch(s, "\"auto\":1\\D")); }

  static string InPath(string name) {
    foreach (var d in (Environment.GetEnvironmentVariable("PATH") ?? "").Split(';')) {
      try { var f = Path.Combine(d.Trim().Trim('"'), name); if (File.Exists(f)) return f; } catch (ArgumentException) { }
    }
    var p = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "nodejs", name);
    return File.Exists(p) ? p : null;
  }

  static Process StartServer() {
    var node = InPath("node.exe"); if (node == null) throw new Exception("Máy chưa cài Node.js. Hãy cài ở nodejs.org rồi mở lại.");
    var data = Path.Combine(Root, "data"); Directory.CreateDirectory(data);
    var log = new StreamWriter(Path.Combine(data, "app.log"), false, new UTF8Encoding(false)); log.AutoFlush = true;
    var p = new Process();
    p.StartInfo = new ProcessStartInfo(node, "server.mjs") { WorkingDirectory = Root, UseShellExecute = false, CreateNoWindow = true,
      RedirectStandardOutput = true, RedirectStandardError = true, StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8 };
    DataReceivedEventHandler write = (s, e) => { if (e.Data != null) lock (log) log.WriteLine(DateTime.Now.ToString("HH:mm:ss ") + e.Data); };
    p.OutputDataReceived += write; p.ErrorDataReceived += write;
    p.Start(); p.BeginOutputReadLine(); p.BeginErrorReadLine();
    for (int i = 0; i < 300; i++) { if (State() != null) return p; if (p.HasExited) break; Thread.Sleep(50); }
    Kill(p); throw new Exception("Không khởi động được. Xem chi tiết trong file:\n" + Path.Combine(data, "app.log"));
  }

  static Process OpenView() {
    string x86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), pf = Environment.GetEnvironmentVariable("ProgramW6432") ?? Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
    foreach (var b in new[] { x86 + @"\Microsoft\Edge\Application\msedge.exe", pf + @"\Microsoft\Edge\Application\msedge.exe", pf + @"\Google\Chrome\Application\chrome.exe" })
      if (File.Exists(b)) return Process.Start(new ProcessStartInfo(b, "--app=" + Url + "?app=1 --user-data-dir=\"" + Path.Combine(Root, "data", "cua-so") + "\" --no-first-run --no-default-browser-check --disable-background-mode --disable-sync --window-size=1380,900") { UseShellExecute = false });
    throw new Exception("Máy không có Microsoft Edge hoặc Google Chrome.");
  }

  // ---------- Cửa sổ ----------
  delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  static IntPtr FindWin() {
    IntPtr found = IntPtr.Zero;
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h)) return true;
      var c = new StringBuilder(64); GetClassName(h, c, 64); if (!c.ToString().StartsWith("Chrome_WidgetWin")) return true;
      var t = new StringBuilder(256); GetWindowText(h, t, 256);
      if (t.ToString() != Title) return true; // tab trình duyệt thường có thêm tên trình duyệt phía sau
      found = h; return false;
    }, IntPtr.Zero);
    return found;
  }

  // ---------- Gắn cửa sổ và icon với cùng một app trên taskbar ----------
  [StructLayout(LayoutKind.Sequential, Pack = 4)] struct Key { public Guid F; public uint Id; public Key(uint id) { F = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"); Id = id; } }
  [StructLayout(LayoutKind.Sequential)] struct Var { public ushort Vt; public ushort A, B, C; public IntPtr P; public IntPtr Q; }
  [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IPropertyStore { void GetCount(out uint n); void GetAt(uint i, out Key k); void GetValue(ref Key k, out Var v); void SetValue(ref Key k, ref Var v); void Commit(); }
  [DllImport("shell32.dll")] static extern int SHGetPropertyStoreForWindow(IntPtr h, ref Guid id, out IPropertyStore s);
  static void Set(IPropertyStore s, uint id, string text) {
    var k = new Key(id); var v = new Var { Vt = 31, P = Marshal.StringToCoTaskMemUni(text) };
    try { s.SetValue(ref k, ref v); } finally { Marshal.FreeCoTaskMem(v.P); }
  }
  static void Brand(IntPtr h) {
    var id = typeof(IPropertyStore).GUID; IPropertyStore s;
    if (SHGetPropertyStoreForWindow(h, ref id, out s) != 0) return; // chỉ ảnh hưởng icon taskbar, app vẫn chạy
    try { Set(s, 2, "\"" + Exe + "\""); Set(s, 3, Exe + ",0"); Set(s, 4, Title); Set(s, 5, AppId); s.Commit(); } catch (COMException) { }
  }

  [ComImport, Guid("00021401-0000-0000-C000-000000000046")] class ShellLink { }
  [ComImport, Guid("000214F9-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IShellLinkW {
    void GetPath(IntPtr a, int b, IntPtr c, uint d); void GetIDList(out IntPtr a); void SetIDList(IntPtr a); void GetDescription(IntPtr a, int b);
    void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string s); void GetWorkingDirectory(IntPtr a, int b); void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string s);
    void GetArguments(IntPtr a, int b); void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string s); void GetHotkey(out short a); void SetHotkey(short a);
    void GetShowCmd(out int a); void SetShowCmd(int a); void GetIconLocation(IntPtr a, int b, out int c); void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string s, int i);
    void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string s, uint r); void Resolve(IntPtr h, uint f); void SetPath([MarshalAs(UnmanagedType.LPWStr)] string s);
  }
  static void CreateShortcut() {
    var link = (IShellLinkW)new ShellLink(); link.SetPath(Exe); link.SetWorkingDirectory(Root); link.SetIconLocation(Exe, 0); link.SetDescription("Lên lịch đăng TikTok hàng loạt");
    var s = (IPropertyStore)link; Set(s, 5, AppId); s.Commit();
    ((System.Runtime.InteropServices.ComTypes.IPersistFile)link).Save(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), Title + ".lnk"), true);
  }
}
