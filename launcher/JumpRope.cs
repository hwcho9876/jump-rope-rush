// 줄넘기 러시 런처: Edge 앱 모드 전체화면으로 game\index.html 실행.
// 빌드: build.bat (Windows 내장 csc.exe, C# 5)
// 옵션: --windowed  창 모드(개발용)
using System;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: System.Reflection.AssemblyTitle("Jump Rope Rush")]
[assembly: System.Reflection.AssemblyProduct("Jump Rope Rush")]

static class Program
{
    [STAThread]
    static int Main(string[] args)
    {
        string baseDir = AppDomain.CurrentDomain.BaseDirectory;
        string index = Path.Combine(Path.Combine(baseDir, "game"), "index.html");
        if (!File.Exists(index))
        {
            Fail("게임 파일을 찾을 수 없습니다.\n" + index);
            return 1;
        }

        string edge = FindEdge();
        if (edge == null)
        {
            Fail("Microsoft Edge를 찾을 수 없습니다.\nEdge가 설치된 PC에서 실행하세요.");
            return 2;
        }

        // 전용 프로필: 기록(localStorage)이 exe 폴더에 저장되고 사용자 Edge와 분리됨
        string profile = Path.Combine(baseDir, "profile");
        Directory.CreateDirectory(profile);

        bool windowed = Array.IndexOf(args, "--windowed") >= 0;
        string url = new Uri(index).AbsoluteUri;

        StringBuilder sb = new StringBuilder();
        sb.Append("--app=\"").Append(url).Append("\" ");
        sb.Append("--user-data-dir=\"").Append(profile).Append("\" ");
        sb.Append("--no-first-run --no-default-browser-check ");
        sb.Append("--autoplay-policy=no-user-gesture-required ");
        sb.Append("--disable-pinch --overscroll-history-navigation=0 ");
        sb.Append("--disable-features=Translate,msEdgeTranslate,msUndersideButton ");
        sb.Append(windowed ? "--window-size=1296,759 " : "--start-fullscreen ");

        try
        {
            ProcessStartInfo psi = new ProcessStartInfo(edge, sb.ToString());
            psi.UseShellExecute = false;
            Process.Start(psi);
        }
        catch (Exception ex)
        {
            Fail("실행 실패: " + ex.Message);
            return 3;
        }
        return 0;
    }

    static string FindEdge()
    {
        string[] keys = {
            @"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe",
            @"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe"
        };
        foreach (string k in keys)
        {
            foreach (RegistryKey root in new RegistryKey[] { Registry.LocalMachine, Registry.CurrentUser })
            {
                using (RegistryKey rk = root.OpenSubKey(k))
                {
                    if (rk == null) continue;
                    string p = rk.GetValue(null) as string;
                    if (!string.IsNullOrEmpty(p) && File.Exists(p)) return p;
                }
            }
        }
        string[] candidates = {
            Environment.GetEnvironmentVariable("ProgramFiles(x86)"),
            Environment.GetEnvironmentVariable("ProgramFiles")
        };
        foreach (string pf in candidates)
        {
            if (string.IsNullOrEmpty(pf)) continue;
            string p = Path.Combine(pf, @"Microsoft\Edge\Application\msedge.exe");
            if (File.Exists(p)) return p;
        }
        return null;
    }

    static void Fail(string msg)
    {
        MessageBox.Show(msg, "줄넘기 러시", MessageBoxButtons.OK, MessageBoxIcon.Error);
    }
}
