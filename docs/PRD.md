# Frame Conversion PRD

## Product Summary

Frame Conversion is a Windows desktop app for cleaning up inconsistent frame-rate source clips before they enter a downstream delivery workflow.

## Problem

Source clips coming from AI video tools or mixed production pipelines often arrive with unstable frame-rate behavior, inconsistent bitrate behavior, or codec/container combinations that are risky for delivery.

Teams need a fast local utility that can:

- inspect clips before conversion
- normalize target FPS
- preserve resolution
- avoid accidental overwrite
- produce a predictable output path and bitrate strategy

## Primary User

- Editors
- Motion teams
- AI content operators
- Anyone who receives unstable source clips and needs a fast standardization pass

## Product Goals

- Make frame-rate normalization a one-screen task
- Reduce manual FFmpeg command writing
- Show enough metadata to verify the conversion target before running
- Keep packaging local-first and Windows-friendly

## Non-Goals for v1

- Timeline editing
- GPU encoder management UI
- Automatic watch folders
- Multi-profile preset libraries beyond the built-in defaults

## v1 Success Criteria

- A user can queue one or more videos in under a minute
- A user can see source FPS, bitrate, and codec context before converting
- A user can generate a stable `24.000 fps` output without changing source resolution
- A user receives a new output file next to the original source

## v1 Constraints

- Windows-focused desktop packaging
- Keep-resolution only
- Audio/subtitles copy only
- Source-average CBR targeting only

## Packaging Goal

Ship a portable desktop build that can run locally with bundled FFmpeg tools when those binaries are present in the local packaging directory.
