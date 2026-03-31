param()

$ErrorActionPreference = "Stop"

$projectRoot = Split-Path -Parent $PSScriptRoot
$packageJson = Get-Content (Join-Path $projectRoot "package.json") | ConvertFrom-Json
$version = $packageJson.version
$releaseRoot = Join-Path $projectRoot "release"
$ffmpegPath = Join-Path $projectRoot "src-tauri\tools\ffmpeg.exe"
$ffprobePath = Join-Path $projectRoot "src-tauri\tools\ffprobe.exe"

Push-Location $projectRoot
try {
  if (-not (Test-Path $ffmpegPath)) {
    throw "Missing ffmpeg.exe at $ffmpegPath. Place a local FFmpeg binary in src-tauri\\tools before packaging."
  }

  if (-not (Test-Path $ffprobePath)) {
    throw "Missing ffprobe.exe at $ffprobePath. Place a local FFprobe binary in src-tauri\\tools before packaging."
  }

  npm run tauri:build -- --no-bundle

  $exePath = Join-Path $projectRoot "src-tauri\target\release\frame-conversion.exe"
  if (-not (Test-Path $exePath)) {
    throw "Built executable not found: $exePath"
  }

  if (-not (Test-Path $releaseRoot)) {
    New-Item -ItemType Directory -Path $releaseRoot | Out-Null
  }

  $portableRoot = Join-Path $releaseRoot "FrameConversion_$version`_portable"
  $zipPath = "$portableRoot.zip"

  if (Test-Path $portableRoot) {
    Remove-Item $portableRoot -Recurse -Force
  }
  if (Test-Path $zipPath) {
    Remove-Item $zipPath -Force
  }

  New-Item -ItemType Directory -Path $portableRoot | Out-Null
  Copy-Item $exePath $portableRoot
  Copy-Item $ffmpegPath $portableRoot
  Copy-Item $ffprobePath $portableRoot
  Copy-Item (Join-Path $projectRoot "src-tauri\tools\FFMPEG_LICENSE.txt") $portableRoot
  Copy-Item (Join-Path $projectRoot "src-tauri\tools\PORTABLE_README.txt") $portableRoot

  Compress-Archive -Path (Join-Path $portableRoot "*") -DestinationPath $zipPath
}
finally {
  Pop-Location
}
