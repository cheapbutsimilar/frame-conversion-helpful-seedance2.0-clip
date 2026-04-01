# Frame Conversion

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

### Idle Workspace

![Frame Conversion overview](docs/screenshots/frame-conversion-screen-1.png)

The empty-state layout keeps the batch queue, thumbnail stage, output controls, metadata card, and status cards visible at the default window size.

### Native File Picker

![Frame Conversion file picker](docs/screenshots/frame-conversion-screen-2.png)

`Add files` opens the native Windows picker so clips can be added directly from the desktop workflow.

### Queue + Metadata Flow

![Frame Conversion ready state](docs/screenshots/frame-conversion-screen-3.png)

Each queued item exposes detected FPS, bitrate, codec strategy, duration, and output rule information.

### Thumbnail Preview Stage

![Frame Conversion thumbnail stack](docs/screenshots/frame-conversion-screen-4.png)

Queued clips surface as a layered thumbnail preview stage so you can inspect the selected frame card before conversion.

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
