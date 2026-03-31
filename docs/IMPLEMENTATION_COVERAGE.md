# Frame Conversion Implementation Coverage

## Implemented in v1

| Area | Status | Notes |
| --- | --- | --- |
| Batch file picking | Implemented | Uses native file picker with common delivery/source video formats |
| Drag and drop queueing | Implemented | Files can be dropped into the window and probe starts immediately |
| FFprobe metadata analysis | Implemented | Resolution, FPS, bitrate, codecs, size, duration, and container are parsed |
| Thumbnail extraction | Implemented | A thumbnail data URL is generated and rendered in the UI |
| Thumbnail card stack | Implemented | Click and wheel interaction supported inside the preview stage |
| FPS presets + custom input | Implemented | Presets plus custom FPS entry in the output section |
| Video conversion | Implemented | Uses FFmpeg with video re-encode and `fps` filtering |
| CBR output targeting | Implemented | Uses source average bitrate as the target CBR |
| Audio / subtitle copy | Implemented | Preserved in v1 |
| Codec/container fallback | Implemented | Falls back to H.264/MP4 when source retention is unsafe |
| Output naming + placement | Implemented | Writes a new file next to the source without overwrite |
| Progress events | Implemented | `job-progress`, `job-finished`, `job-failed` style event flow is wired into the UI |
| Portable packaging | Implemented | Build script creates a Windows portable folder and zip |
| Desktop icon pipeline | Implemented | Tauri icon assets regenerate from the current SVG source |

## Intentionally Constrained in v1

| Area | Constraint |
| --- | --- |
| OS support | Windows-focused packaging |
| Resolution policy | Keep-resolution only |
| Audio handling | Copy only |
| Subtitle handling | Copy only |
| Bitrate policy | Match-source-average CBR only |
| Codec retention | Safe retention path limited to H.264 / H.265 |

## Expected Local Prerequisites

- Node.js
- Rust toolchain
- Local `ffmpeg.exe`
- Local `ffprobe.exe`

The large FFmpeg binaries are intentionally not committed to this repository.
