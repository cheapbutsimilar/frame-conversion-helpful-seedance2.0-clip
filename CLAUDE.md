# Frame Conversion

This repository contains the `Frame Conversion` desktop app.

## Project Intent

Normalize uneven source clips into delivery-ready outputs with:

- source probing
- thumbnail previews
- stable target FPS conversion
- keep-resolution behavior
- source-average CBR output targeting

## Stack

- Tauri 2
- React 19
- TypeScript
- Rust
- FFmpeg / FFprobe

## Local Build Notes

- Portable builds expect local FFmpeg binaries in `src-tauri/tools/`
- Release artifacts are written into `release/`
- Large binary tools are not committed to git
