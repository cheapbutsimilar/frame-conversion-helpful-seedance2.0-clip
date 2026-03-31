# Frame Conversion Feature Spec

## Core Goal

Provide a desktop-first workflow for normalizing inconsistent source clips into stable, delivery-ready frame-rate outputs.

## User-Facing Features

### 1. Batch Queue

- Add multiple clips with the file picker or drag and drop
- Show queue totals for total, ready, done, and warnings
- Keep each queued item visible with basic clip metadata and quick actions

### 2. Source Probing

- Probe each clip with `ffprobe`
- Detect resolution, duration, source FPS, source bitrate, container, audio codec, and video codec
- Generate a thumbnail preview image for the queue and preview stack

### 3. Thumbnail Preview Stage

- Show the selected clip inside a stacked preview-card layout
- Allow changing the selected preview card by clicking the stack
- Allow wheel-driven card cycling inside the thumbnail stage
- Open the file picker when the thumbnail stage is empty and clicked

### 4. Conversion Profile Controls

- Default to `24.000 fps`
- Support preset FPS targets and custom numeric entry
- Keep source resolution in v1
- Copy audio and subtitle streams in v1
- Preview the resulting output rule before running conversion

### 5. Conversion Engine

- Re-encode only the video stream
- Apply `fps=<target>` conversion
- Match source average bitrate as CBR
- Keep outputs next to the source and avoid overwriting
- Fall back to `H.264 / MP4` when direct retention is not safe

### 6. Status and Activity

- Stream conversion progress through Tauri events
- Show current status, progress, output rule, and recent activity
- Surface warnings and failures per job without collapsing the queue

## Packaging

- Windows-focused portable build
- FFmpeg and FFprobe copied into the portable folder at package time
- Desktop icon generated from the current Tauri icon set
