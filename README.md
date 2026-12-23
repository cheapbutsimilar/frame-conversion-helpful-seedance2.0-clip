# Frame Conversion

Stop suffering through Seedance 2.0's uneven frame rates. With one click, lock every clip into a stable delivery profile and keep motion smooth even after upscale.

![version](https://img.shields.io/badge/version-0.1.2-blue)
![platform](https://img.shields.io/badge/platform-Windows-lightgrey)
![tauri](https://img.shields.io/badge/Tauri-2-orange)
![react](https://img.shields.io/badge/React-19-61DAFB)

Frame Conversion is a Windows desktop app for turning uneven source frame rates into delivery-ready clips.
It probes each source first, keeps the original resolution, matches the source average bitrate as CBR, and writes a new output file next to the source without overwriting it.

## What It Does

- Queues multiple source clips and probes them with `ffprobe`
- Generates thumbnail preview cards for each queued clip
- Converts VFR or inconsistent frame-rate sources into a stable target FPS
- Keeps source resolution intact
- Re-encodes video while copying audio and subtitle streams
- Matches source average bitrate as CBR for more predictable delivery files
- Falls back to `H.264 / MP4` when the source codec or container is not safely retainable in v1
- Streams progress updates and final job results back into the desktop UI

## Screenshots

### Empty Start

![Frame Conversion empty workspace](docs/screenshots/frame-conversion-empty-start.png)

The empty workspace shows the full delivery layout immediately, with the tips panel expanded so the click-to-add and drag-and-drop workflow is visible before any clips are queued.

### Multi-Clip Workspace

![Frame Conversion multi-clip queue](docs/screenshots/frame-conversion-multi-queue.png)

Once multiple videos are queued, the batch queue, layered thumbnail stage, selected clip metadata, and output controls stay aligned in one workspace without switching views.

## Current Delivery Rules

- Default target: `24.000 fps`
- Built-in presets: `23.976`, `24`, `25`, `29.97`, `30`, `50`, `59.94`, `60`, and custom FPS
- Output naming: `source__fps24_cbr.ext`
- Output location: next to the source file
- Overwrite policy: never overwrite the source
- Audio / subtitles: copy
- Resolution: keep source resolution

## Tech Stack

| Area | Stack |
| --- | --- |
| Desktop shell | Tauri 2 |
| Frontend | React 19 + TypeScript |
| Native backend | Rust |
| Build tools | Vite + npm |
| Video tools | FFmpeg / FFprobe |

## Local Development

```bash
npm install
npm run tauri:dev
```

## Portable Build

Portable packaging expects local FFmpeg binaries in:

```text
src-tauri/tools/ffmpeg.exe
src-tauri/tools/ffprobe.exe
```

Then run:

```bash
npm run portable:build
```

Artifacts are created under:

```text
release/
```

Typical output path:

```text
release/FrameConversion_0.1.2_portable/
```

## Project Structure

```text
src/                 React UI
src-tauri/src/       Tauri commands and FFmpeg orchestration
src-tauri/icons/     Desktop app icons
src-tauri/tools/     Local FFmpeg tool drop-in folder
docs/                Product and implementation notes
release/             Local portable build artifacts (ignored in git)
```

## Notes

- This repository is source-first and does not commit the large FFmpeg executables.
- The app is currently packaged for Windows.
- The current UX is optimized around quick batch cleanup for AI-generated or mixed-frame-rate source clips.
- The default desktop window size is `974 x 788`.

## License

The application source code in this repository is licensed under the [MIT License](LICENSE).

### FFmpeg notice

Portable Windows builds may bundle Gyan FFmpeg (`src-tauri/tools/ffmpeg.exe` and `ffprobe.exe`, not committed to this repository). FFmpeg is licensed under the **GNU General Public License v3.0 (GPLv3)** — see [`src-tauri/tools/FFMPEG_LICENSE.txt`](src-tauri/tools/FFMPEG_LICENSE.txt) — and is **not** covered by this repository's MIT License. Frame Conversion invokes `ffmpeg.exe` and `ffprobe.exe` as separate external processes and does not link against FFmpeg libraries. FFmpeg remains under the GPLv3, and anyone distributing builds that include the FFmpeg binaries must also comply with FFmpeg's own GPLv3 obligations, including making the corresponding FFmpeg source available.
