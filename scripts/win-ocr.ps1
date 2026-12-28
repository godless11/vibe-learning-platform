param(
  [string]$ImagePath = '',
  [string]$ImageListFile = ''
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName System.Runtime.WindowsRuntime
[Windows.Storage.StorageFile, Windows.Storage, ContentType=WindowsRuntime] | Out-Null
[Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType=WindowsRuntime] | Out-Null
[Windows.Media.Ocr.OcrEngine, Windows.Media.Ocr, ContentType=WindowsRuntime] | Out-Null

function Await-WinRT($op, [Type]$resultType) {
  $m = [System.WindowsRuntimeSystemExtensions].GetMethods() |
    Where-Object { $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 } |
    Select-Object -First 1
  $task = $m.MakeGenericMethod($resultType).Invoke($null, @($op))
  $task.Wait()
  return $task.Result
}

if ($ImageListFile -ne '') {
  if (-not (Test-Path -LiteralPath $ImageListFile)) { throw 'Image list file not found' }
  $paths = @(Get-Content -LiteralPath $ImageListFile -Encoding UTF8 | Where-Object { $_.Trim() -ne '' })
} elseif ($ImagePath -ne '') {
  $paths = @($ImagePath)
} else {
  throw 'ImagePath or ImageListFile is required'
}

$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage('zh-Hans-CN')
if (-not $engine) { $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages() }
if (-not $engine) { $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage('en-US') }
if (-not $engine) { throw 'No Windows OCR language pack available' }

$items = New-Object System.Collections.ArrayList
foreach ($rawP in $paths) {
  $p = ([string]$rawP).Trim()
  if ($p -eq '' -or -not (Test-Path -LiteralPath $p)) { continue }
  $file = Await-WinRT ([Windows.Storage.StorageFile]::GetFileFromPathAsync((Resolve-Path -LiteralPath $p).Path)) ([Windows.Storage.StorageFile])
  $stream = $null
  $bitmap = $null
  try {
    $stream = Await-WinRT ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
    $decoder = Await-WinRT ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $bitmap = Await-WinRT ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    $result = Await-WinRT ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
    $lines = @($result.Lines | ForEach-Object { $_.Text })
    [void]$items.Add([ordered]@{ path = $p; engine = $engine.RecognizerLanguage.LanguageTag; text = $result.Text; lines = $lines })
  } finally {
    if ($bitmap) { try { $bitmap.Dispose() } catch {} }
    if ($stream) { try { $stream.Dispose() } catch {} }
  }
}

if ($ImageListFile -ne '') {
  $out = ConvertTo-Json -InputObject @($items) -Compress -Depth 4
  if ($items.Count -eq 0) { $out = '[]' }
  Write-Output $out
} elseif ($items.Count -gt 0) {
  $items[0] | ConvertTo-Json -Compress -Depth 4
} else {
  throw 'Image file not found'
}
