Add-Type -AssemblyName System.Drawing

$dst = "D:\Mick\cursor_account\media\icon.png"
$preview = "C:\Users\Administrator\.cursor\projects\d-Mick\assets\icon-preview.png"
$size = 128
$bmp = New-Object System.Drawing.Bitmap $size, $size
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality

$bgColor = [System.Drawing.Color]::FromArgb(255, 31, 35, 40)
$fgColor = [System.Drawing.Color]::FromArgb(255, 245, 245, 245)
$bg = New-Object System.Drawing.SolidBrush $bgColor
$fg = New-Object System.Drawing.SolidBrush $fgColor

$g.Clear($bgColor)

# 圆角遮罩：先铺底，再画内容，最后用圆角裁切更麻烦；这里直接画圆角矩形底
$round = New-Object System.Drawing.Drawing2D.GraphicsPath
$rad = 28
$round.AddArc(0, 0, $rad, $rad, 180, 90)
$round.AddArc($size - $rad, 0, $rad, $rad, 270, 90)
$round.AddArc($size - $rad, $size - $rad, $rad, $rad, 0, 90)
$round.AddArc(0, $size - $rad, $rad, $rad, 90, 90)
$round.CloseFigure()
$g.SetClip($round)
$g.Clear($bgColor)

# 左柱
$g.FillRectangle($fg, 22, 24, 18, 84)
# 右柱
$g.FillRectangle($fg, 88, 24, 18, 84)
# 左斜
$leftDiag = New-Object System.Drawing.Drawing2D.GraphicsPath
$leftDiag.AddPolygon(@(
  (New-Object System.Drawing.PointF 40, 24),
  (New-Object System.Drawing.PointF 58, 24),
  (New-Object System.Drawing.PointF 64, 52),
  (New-Object System.Drawing.PointF 52, 52)
))
$g.FillPath($fg, $leftDiag)
# 右斜
$rightDiag = New-Object System.Drawing.Drawing2D.GraphicsPath
$rightDiag.AddPolygon(@(
  (New-Object System.Drawing.PointF 70, 24),
  (New-Object System.Drawing.PointF 88, 24),
  (New-Object System.Drawing.PointF 76, 52),
  (New-Object System.Drawing.PointF 64, 52)
))
$g.FillPath($fg, $rightDiag)
# 中间横梁（平直谷底，不要半圆缺口）
$g.FillRectangle($fg, 52, 48, 24, 10)

# 小人：完整圆头 + 肩，和 M 之间是普通空隙，没有半圆罩
$g.FillEllipse($fg, 54, 62, 20, 20)
$shoulder = New-Object System.Drawing.Drawing2D.GraphicsPath
$shoulder.AddArc(46, 82, 36, 30, 200, 140)
$shoulder.AddLine(78, 108, 50, 108)
$shoulder.CloseFigure()
$g.FillPath($fg, $shoulder)

$bmp.Save($dst, [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Save($preview, [System.Drawing.Imaging.ImageFormat]::Png)

$g.Dispose(); $bmp.Dispose(); $bg.Dispose(); $fg.Dispose()
$round.Dispose(); $leftDiag.Dispose(); $rightDiag.Dispose(); $shoulder.Dispose()
Write-Output "ok"
