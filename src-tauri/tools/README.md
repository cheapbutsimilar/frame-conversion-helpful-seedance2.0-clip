# Local FFmpeg Tools

Portable packaging expects these two local binaries in this folder:

- `ffmpeg.exe`
- `ffprobe.exe`

They are intentionally not committed to git because the executables are too large for standard repository storage.

Once both files are present, run:

```powershell
npm run portable:build
```
