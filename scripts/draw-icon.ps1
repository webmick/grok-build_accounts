# 按 Mick 官网 .logo 样式生成扩展图标：
# linear-gradient(135deg, #1F6FEB, #2DD4BF) + 白色粗体 M + 圆角方块
Add-Type -AssemblyName System.Drawing

$root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$dst = Join-Path $root "media\icon.png"
$size = 128
# 官网 36px / radius 10px → 128 比例约 35.6
$radius = [int][math]::Round(10.0 / 36.0 * $size)

$bmp = New-Object System.Drawing.Bitmap $size, $size
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
$g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
$g.Clear([System.Drawing.Color]::Transparent)

$path = New-Object System.Drawing.Drawing2D.GraphicsPath
$path.AddArc(0, 0, $radius * 2, $radius * 2, 180, 90)
$path.AddArc($size - $radius * 2, 0, $radius * 2, $radius * 2, 270, 90)
$path.AddArc($size - $radius * 2, $size - $radius * 2, $radius * 2, $radius * 2, 0, 90)
$path.AddArc(0, $size - $radius * 2, $radius * 2, $radius * 2, 90, 90)
$path.CloseFigure()

# 135deg：左上 → 右下
$c1 = [System.Drawing.Color]::FromArgb(255, 31, 111, 235)   # #1F6FEB
$c2 = [System.Drawing.Color]::FromArgb(255, 45, 212, 191)  # #2DD4BF
$brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush (
  (New-Object System.Drawing.Point 0, 0),
  (New-Object System.Drawing.Point $size, $size),
  $c1,
  $c2
)
$g.FillPath($brush, $path)

# 白色粗体 M（对应官网 font-weight: 800 / 19px @ 36 → ~68px @ 128）
$fontSize = [single](19.0 / 36.0 * $size)
$font = New-Object System.Drawing.Font "Segoe UI", $fontSize, ([System.Drawing.FontStyle]::Bold), ([System.Drawing.GraphicsUnit]::Pixel)
$sf = New-Object System.Drawing.StringFormat
$sf.Alignment = [System.Drawing.StringAlignment]::Center
$sf.LineAlignment = [System.Drawing.StringAlignment]::Center
$white = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::White)
# 轻微下移，视觉居中
$rect = New-Object System.Drawing.RectangleF 0, 1.5, $size, $size
$g.DrawString("M", $font, $white, $rect, $sf)

$bmp.Save($dst, [System.Drawing.Imaging.ImageFormat]::Png)

$g.Dispose(); $bmp.Dispose(); $brush.Dispose(); $path.Dispose()
$font.Dispose(); $sf.Dispose(); $white.Dispose()
Write-Output "wrote $dst"
