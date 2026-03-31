# Frame Conversion Notes

## Current State

- Tauri desktop shell is in place
- React UI is tuned for a compact `960 x 640` workflow
- Source probing, thumbnail extraction, queueing, conversion, and portable packaging are all wired up
- Desktop icon assets are generated from `src-tauri/app-icon.svg`

## Local Packaging Reminder

The portable build script expects these local files:

```text
src-tauri/tools/ffmpeg.exe
src-tauri/tools/ffprobe.exe
```

They are intentionally ignored in git because each binary is too large for normal repository storage.

## Useful Commands

```bash
npm install
npm run tauri:dev
npm run build
npm run lint
npm run portable:build
```

## Artifact Paths

```text
release/FrameConversion_0.1.0_portable/
release/FrameConversion_0.1.0_portable.zip
```
