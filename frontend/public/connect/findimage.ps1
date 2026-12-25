# Xroga: find a small picture (an icon or a button) on the screen, or inside another picture, and give its centre.
#   findimage.ps1 -Find button.png [-In screenshot.png] [-Tolerance 20]
# -Tolerance is how far the colours may differ on average (0 means exactly the same). Nothing is clicked.
param([Parameter(Mandatory = $true)][string]$Find, [string]$In = '', [ValidateRange(0, 80)][int]$Tolerance = 20)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing, System.Windows.Forms
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System; using System.Drawing; using System.Drawing.Imaging; using System.Runtime.InteropServices;
public static class XrogaMatch {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  static int[] Read(Bitmap b) {
    var data = b.LockBits(new Rectangle(0, 0, b.Width, b.Height), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
    var pixels = new int[b.Width * b.Height];
    Marshal.Copy(data.Scan0, pixels, 0, pixels.Length); b.UnlockBits(data); return pixels;
  }
  // Returns x, y of the best place and its average colour difference, or -1 when nothing is within the tolerance.
  public static int[] Best(Bitmap big, Bitmap small, int tolerance) {
    int[] h = Read(big), n = Read(small); int w = big.Width, sw = small.Width, sh = small.Height;
    int step = Math.Max(1, sw * sh / 4000);
    long best = (long)tolerance * 3 * ((sw * sh + step - 1) / step) + 1; int bx = -1, by = -1;
    for (int y = 0; y + sh <= big.Height; y++)
      for (int x = 0; x + sw <= w; x++) {
        long sum = 0;
        for (int i = 0; i < n.Length && sum < best; i += step) {
          int a = h[(y + i / sw) * w + x + i % sw], c = n[i];
          sum += Math.Abs((a >> 16 & 255) - (c >> 16 & 255)) + Math.Abs((a >> 8 & 255) - (c >> 8 & 255)) + Math.Abs((a & 255) - (c & 255));
        }
        if (sum < best) { best = sum; bx = x; by = y; }
      }
    int count = (sw * sh + step - 1) / step;
    return new int[] { bx, by, bx < 0 ? -1 : (int)(best / (3 * count)) };
  }
}
'@
foreach ($file in @($Find, $In) | Where-Object { $_ }) { if (-not (Test-Path -LiteralPath $file)) { Write-Output "FAILED: no such picture: $file"; exit 1 } }
$null = [XrogaMatch]::SetProcessDPIAware()
$small = New-Object Drawing.Bitmap((Resolve-Path -LiteralPath $Find).Path)
if ($In) { $big = New-Object Drawing.Bitmap((Resolve-Path -LiteralPath $In).Path) }
else {
  $area = [Windows.Forms.Screen]::PrimaryScreen.Bounds
  $big = New-Object Drawing.Bitmap($area.Width, $area.Height)
  $draw = [Drawing.Graphics]::FromImage($big); $draw.CopyFromScreen($area.Location, [Drawing.Point]::Empty, $area.Size); $draw.Dispose()
}
try {
  if ($small.Width -gt $big.Width -or $small.Height -gt $big.Height) { Write-Output 'FAILED: the picture to find is bigger than the one to search.'; exit 1 }
  $hit = [XrogaMatch]::Best($big, $small, $Tolerance)
  if ($hit[0] -lt 0) { Write-Output 'NOT_FOUND: no place looks like it. It may be drawn at another size or colour; look at the screen instead.'; exit 2 }
  Write-Output ('FOUND: centre {0},{1} of a {2}x{3} picture | difference {4}' -f ($hit[0] + [int]($small.Width / 2)), ($hit[1] + [int]($small.Height / 2)), $big.Width, $big.Height, $hit[2])
} finally { $small.Dispose(); $big.Dispose() }
