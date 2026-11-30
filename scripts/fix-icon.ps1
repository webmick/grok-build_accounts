Add-Type -AssemblyName System.Drawing

$src = "C:\Users\Administrator\.cursor\projects\d-Mick\assets\extension-icon-clean.jpg"
$dst = "D:\Mick\cursor_account\media\icon.png"

$img = [System.Drawing.Image]::FromFile($src)
$bmp = New-Object System.Drawing.Bitmap 128, 128
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$g.DrawImage($img, 0, 0, 128, 128)
$img.Dispose()

# 只处理中上部小人头顶那一块：把偏黑的半圆缺口填成白色
$white = [System.Drawing.Color]::FromArgb(255, 245, 245, 245)
for ($y = 42; $y -le 58; $y++) {
  for ($x = 52; $x -le 76; $x++) {
    $c = $bmp.GetPixel($x, $y)
    $luma = (0.2126 * $c.R) + (0.7152 * $c.G) + (0.0722 * $c.B)
    # 暗色缺口（背景色露出来的半圆）→ 填白，并入 M
    if ($luma -lt 90) {
      $bmp.SetPixel($x, $y, $white)
    }
  }
}

# 轻微平滑：再扫一圈，避免毛边
for ($y = 42; $y -le 58; $y++) {
  for ($x = 52; $x -le 76; $x++) {
    $c = $bmp.GetPixel($x, $y)
    $luma = (0.2126 * $c.R) + (0.7152 * $c.G) + (0.0722 * $c.B)
    if ($luma -gt 90 -and $luma -lt 170) {
      $bmp.SetPixel($x, $y, $white)
    }
  }
}

$bmp.Save($dst, [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose()
$bmp.Dispose()
Write-Output "fixed $dst"
