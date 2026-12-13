  Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
namespace Xroga {
  public static class Box {
    [StructLayout(LayoutKind.Sequential)] struct Capabilities { public IntPtr Sid; public IntPtr List; public int Count; public int Reserved; }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Startup {
      public int cb; public string reserved; public string desktop; public string title;
      public int x, y, width, height, columns, rows, fill, flags; public short show, extra2; public IntPtr extra, input, output, error; public IntPtr attributes; }
    [StructLayout(LayoutKind.Sequential)] struct Started { public IntPtr process, thread; public int id, threadId; }
    [DllImport("userenv.dll", CharSet = CharSet.Unicode)] static extern int CreateAppContainerProfile(string name, string display, string description, IntPtr capabilities, int count, out IntPtr sid);
    [DllImport("userenv.dll", CharSet = CharSet.Unicode)] static extern int DeriveAppContainerSidFromAppContainerName(string name, out IntPtr sid);
    [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool ConvertSidToStringSid(IntPtr sid, out string text);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool InitializeProcThreadAttributeList(IntPtr list, int count, int flags, ref IntPtr size);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool UpdateProcThreadAttribute(IntPtr list, uint flags, IntPtr attribute, ref Capabilities value, IntPtr size, IntPtr previous, IntPtr returned);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool CreateProcess(string application, string commandLine, IntPtr process, IntPtr thread, bool inherit, uint flags, IntPtr environment, string directory, ref Startup startup, out Started started);
    static IntPtr Sid(string name) {
      IntPtr sid;
      if (CreateAppContainerProfile(name, name, name, IntPtr.Zero, 0, out sid) != 0 && DeriveAppContainerSidFromAppContainerName(name, out sid) != 0) throw new Exception("Windows could not make the sandbox.");
      return sid;
    }
    public static string Name(string name) { string text; if (!ConvertSidToStringSid(Sid(name), out text)) throw new Win32Exception(); return text; }
    [DllImport("kernel32.dll")] static extern uint ResumeThread(IntPtr thread);
    public static void Resume(IntPtr thread) { ResumeThread(thread); }
    // Started paused, so it can be watched before it has any chance to end.
    public static int Start(string name, string commandLine, string directory, out IntPtr thread) {
      Capabilities capabilities = new Capabilities(); capabilities.Sid = Sid(name);
      IntPtr size = IntPtr.Zero; InitializeProcThreadAttributeList(IntPtr.Zero, 1, 0, ref size);
      IntPtr list = Marshal.AllocHGlobal(size);
      if (!InitializeProcThreadAttributeList(list, 1, 0, ref size)) throw new Win32Exception();
      if (!UpdateProcThreadAttribute(list, 0, (IntPtr)0x20009, ref capabilities, (IntPtr)Marshal.SizeOf(typeof(Capabilities)), IntPtr.Zero, IntPtr.Zero)) throw new Win32Exception();
      Startup startup = new Startup(); startup.cb = Marshal.SizeOf(typeof(Startup)); startup.attributes = list;
      Started started;
      if (!CreateProcess(null, commandLine, IntPtr.Zero, IntPtr.Zero, false, 0x08080004, IntPtr.Zero, directory, ref startup, out started)) throw new Win32Exception();
      Marshal.FreeHGlobal(list);
      thread = started.thread;
      return started.id;
    }
  }
}
'@

$w = Join-Path $env:TEMP 'boxprobe'; New-Item -ItemType Directory -Force $w | Out-Null
$sid = [Xroga.Box]::Name('Xroga.Sandbox'); icacls $w /grant "*${sid}:(OI)(CI)F" | Out-Null
function Try-It($label, $line) {
  Remove-Item "$w\o.txt" -ErrorAction SilentlyContinue
  try { $t = [IntPtr]::Zero
    $p = Get-Process -Id ([Xroga.Box]::Start('Xroga.Sandbox', $line, $w, [ref]$t)); $null = $p.Handle; [Xroga.Box]::Resume($t)
    if (-not $p.WaitForExit(20000)) { $p.Kill() }
    Write-Output ("PROBE {0}: exit {1} out [{2}]" -f $label, $p.ExitCode, ((Get-Content "$w\o.txt" -ErrorAction SilentlyContinue) -join ' | '))
  } catch { Write-Output "PROBE ${label}: $_" }
}
$ps = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
Set-Content "$w\note.txt" 'input-file'
function Try-Ps($label, $code) {
  $e = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes("`$ProgressPreference='SilentlyContinue'; " + $code))
  Try-It $label ('cmd.exe /d /s /c ""' + $ps + '" -NoProfile -NonInteractive -OutputFormat Text -EncodedCommand ' + $e + ' > o.txt 2>&1"')
}
$do = "& { Get-Content note.txt; Set-Content made.txt ok; Get-Content made.txt } 2>&1 | Out-String"
Try-Ps 'bare' $do
Try-Ps 'drive' ("`$null = New-PSDrive -Name box -PSProvider FileSystem -Root '$w' -ErrorAction Stop; Set-Location box:\; " + $do)
Try-Ps 'drive-where' ("try { `$null = New-PSDrive -Name box -PSProvider FileSystem -Root '$w' -ErrorAction Stop; 'made' } catch { 'nodrive ' + `$_ }; try { Set-Location box:\ -ErrorAction Stop; 'there ' + (Get-Location) } catch { 'noset ' + `$_ }")
Try-Ps 'full' ("& { Get-Content '$w\note.txt'; Set-Content '$w\made2.txt' ok; Get-Content '$w\made2.txt' } 2>&1 | Out-String")
Try-Ps 'subst' ("`$null = New-PSDrive -Name B -PSProvider FileSystem -Root '\\?\$w'; Set-Location B:\; " + $do)
