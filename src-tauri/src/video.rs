use base64::{engine::general_purpose::STANDARD as BASE64_STANDARD, Engine as _};
use rfd::FileDialog;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    collections::hash_map::DefaultHasher,
    collections::HashMap,
    ffi::OsString,
    fs,
    hash::{Hash, Hasher},
    io::{BufRead, BufReader},
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::{
        atomic::{AtomicBool, AtomicU64, Ordering},
        Arc, Mutex,
    },
    thread,
    time::Duration,
};
use tauri::{AppHandle, Emitter, Manager, Runtime, State};

#[derive(Default)]
pub struct AppState {
    next_batch_id: AtomicU64,
    cancellations: Mutex<HashMap<String, Arc<AtomicBool>>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoProbe {
    path: String,
    file_name: String,
    thumbnail_data_url: Option<String>,
    size_bytes: Option<u64>,
    duration_seconds: Option<f64>,
    width: u32,
    height: u32,
    container_extension: String,
    container_label: String,
    video_codec: String,
    video_codec_label: String,
    audio_codec: Option<String>,
    audio_codec_label: Option<String>,
    pixel_format: Option<String>,
    source_frame_rate: Option<f64>,
    source_bitrate_bps: Option<u64>,
    source_bitrate_kbps: Option<f64>,
    codec_strategy: String,
    output_video_codec: String,
    output_video_codec_label: String,
    output_container_extension: String,
    warnings: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TransformProfile {
    id: String,
    name: String,
    preset_key: String,
    fps_value: f64,
    output_suffix: String,
    keep_resolution: bool,
    bitrate_mode: String,
    audio_mode: String,
    subtitle_mode: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TransformRequest {
    profile: TransformProfile,
    items: Vec<TransformItem>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TransformItem {
    path: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct JobProgress {
    batch_id: String,
    item_path: String,
    stage: String,
    percent: Option<f64>,
    message: String,
    output_path: Option<String>,
    frame: Option<u64>,
    fps: Option<f64>,
    bitrate_kbps: Option<f64>,
    speed: Option<f64>,
    item_index: usize,
    total_items: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct JobResult {
    batch_id: String,
    item_path: String,
    output_path: Option<String>,
    status: String,
    message: String,
    warnings: Vec<String>,
    duration_seconds: Option<f64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct JobFinishedEvent {
    batch_id: String,
    item_path: String,
    file_name: Option<String>,
    result: JobResult,
}

#[derive(Debug, Clone)]
struct OutputStrategy {
    encoder: &'static str,
    output_video_codec: String,
    output_video_codec_label: String,
    output_container_extension: String,
    warnings: Vec<String>,
    codec_strategy: String,
}

#[derive(Debug, Clone)]
struct ProgressSnapshot {
    frame: Option<u64>,
    fps: Option<f64>,
    bitrate_kbps: Option<f64>,
    speed: Option<f64>,
    out_time_seconds: Option<f64>,
}

#[tauri::command]
pub fn pick_video_files() -> Result<Vec<String>, String> {
    let files = FileDialog::new()
        .add_filter(
            "Video",
            &["mp4", "mov", "mkv", "webm", "avi", "m4v", "ts", "mts"],
        )
        .pick_files()
        .unwrap_or_default();

    Ok(files
        .into_iter()
        .map(|path| path.to_string_lossy().to_string())
        .collect())
}

#[tauri::command]
pub fn probe_video<R: Runtime>(app: AppHandle<R>, path: String) -> Result<VideoProbe, String> {
    probe_video_internal(&app, Path::new(&path))
}

#[tauri::command]
pub fn run_transcode<R: Runtime>(
    app: AppHandle<R>,
    request: TransformRequest,
    state: State<'_, AppState>,
) -> Result<String, String> {
    if request.items.is_empty() {
        return Err("Queue is empty.".to_string());
    }

    validate_profile(&request.profile)?;

    let batch_number = state.next_batch_id.fetch_add(1, Ordering::Relaxed) + 1;
    let batch_id = format!("batch-{batch_number}");
    let cancel_flag = Arc::new(AtomicBool::new(false));
    state
        .cancellations
        .lock()
        .map_err(|_| "Cancellation store is unavailable.".to_string())?
        .insert(batch_id.clone(), cancel_flag.clone());

    let app_handle = app.clone();
    let batch_id_for_thread = batch_id.clone();

    thread::spawn(move || {
        process_batch(app_handle, batch_id_for_thread, request, cancel_flag);
    });

    Ok(batch_id)
}

#[tauri::command]
pub fn cancel_transcode(job_id: String, state: State<'_, AppState>) -> Result<(), String> {
    let guard = state
        .cancellations
        .lock()
        .map_err(|_| "Cancellation store is unavailable.".to_string())?;

    let Some(flag) = guard.get(&job_id) else {
        return Err("Active batch not found.".to_string());
    };

    flag.store(true, Ordering::Relaxed);
    Ok(())
}

#[tauri::command]
pub fn open_output_folder(path: String) -> Result<(), String> {
    let target = PathBuf::from(&path);
    if !target.exists() {
        return Err("Output path no longer exists.".to_string());
    }

    #[cfg(target_os = "windows")]
    {
        if target.is_file() {
            Command::new("explorer.exe")
                .arg(format!("/select,{}", target.to_string_lossy()))
                .spawn()
                .map_err(|error| format!("Failed to open Explorer: {error}"))?;
        } else {
            Command::new("explorer.exe")
                .arg(target.as_os_str())
                .spawn()
                .map_err(|error| format!("Failed to open Explorer: {error}"))?;
        }
    }

    #[cfg(not(target_os = "windows"))]
    {
        return Err("Frame Conversion is currently packaged for Windows only.".to_string());
    }

    Ok(())
}

fn validate_profile(profile: &TransformProfile) -> Result<(), String> {
    if profile.id.trim().is_empty() || profile.name.trim().is_empty() {
        return Err("Profile id and name are required.".to_string());
    }
    if !(0.001..=240.0).contains(&profile.fps_value) {
        return Err("Target frame rate must be between 0.001 and 240.".to_string());
    }
    if profile.output_suffix.trim().is_empty() {
        return Err("Profile output suffix is required.".to_string());
    }
    if !profile.keep_resolution {
        return Err("v1 only supports keep-resolution profiles.".to_string());
    }
    if profile.bitrate_mode != "match-source-avg-cbr" {
        return Err("v1 only supports match-source-avg-cbr bitrate mode.".to_string());
    }
    if profile.audio_mode != "copy" || profile.subtitle_mode != "copy" {
        return Err("v1 only supports copy mode for audio and subtitle streams.".to_string());
    }
    if profile.preset_key.trim().is_empty() {
        return Err("Profile preset key is required.".to_string());
    }
    Ok(())
}

fn probe_video_internal<R: Runtime>(app: &AppHandle<R>, path: &Path) -> Result<VideoProbe, String> {
    if !path.exists() {
        return Err(format!("Input file not found: {}", path.display()));
    }

    let ffprobe_path = resolve_tool_path(app, "ffprobe.exe")?;
    let output = Command::new(ffprobe_path)
        .arg("-v")
        .arg("quiet")
        .arg("-print_format")
        .arg("json")
        .arg("-show_streams")
        .arg("-show_format")
        .arg(path)
        .output()
        .map_err(|error| format!("Failed to run ffprobe: {error}"))?;

    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).trim().to_string());
    }

    let payload: Value =
        serde_json::from_slice(&output.stdout).map_err(|error| format!("Invalid ffprobe JSON: {error}"))?;

    let streams = payload
        .get("streams")
        .and_then(Value::as_array)
        .ok_or_else(|| "ffprobe did not return any stream information.".to_string())?;

    let video_stream = streams
        .iter()
        .find(|stream| stream.get("codec_type").and_then(Value::as_str) == Some("video"))
        .ok_or_else(|| "No video stream was found in this file.".to_string())?;

    let audio_stream = streams
        .iter()
        .find(|stream| stream.get("codec_type").and_then(Value::as_str) == Some("audio"));

    let format = payload.get("format").and_then(Value::as_object);
    let path_string = path.to_string_lossy().to_string();
    let file_name = path
        .file_name()
        .map(|name| name.to_string_lossy().to_string())
        .unwrap_or_else(|| path_string.clone());
    let container_extension = path
        .extension()
        .map(|ext| ext.to_string_lossy().to_ascii_lowercase())
        .unwrap_or_else(|| "mp4".to_string());
    let container_label = container_label(&container_extension);
    let strategy = resolve_output_strategy(
        video_stream
            .get("codec_name")
            .and_then(Value::as_str)
            .unwrap_or("unknown"),
        &container_extension,
    );

    let duration_seconds = format.and_then(|value| parse_f64_field(value.get("duration")));
    let size_bytes = format.and_then(|value| parse_u64_field(value.get("size")));
    let video_bitrate_bps = extract_video_bitrate_bps(video_stream, audio_stream, format);
    let thumbnail_data_url = generate_thumbnail_data_url(app, path, duration_seconds);

    Ok(VideoProbe {
        path: path_string,
        file_name,
        thumbnail_data_url,
        size_bytes,
        duration_seconds,
        width: parse_u32_field(video_stream.get("width")).unwrap_or(0),
        height: parse_u32_field(video_stream.get("height")).unwrap_or(0),
        container_extension,
        container_label,
        video_codec: video_stream
            .get("codec_name")
            .and_then(Value::as_str)
            .unwrap_or("unknown")
            .to_string(),
        video_codec_label: codec_label(
            video_stream
                .get("codec_name")
                .and_then(Value::as_str)
                .unwrap_or("unknown"),
        ),
        audio_codec: audio_stream
            .and_then(|stream| stream.get("codec_name").and_then(Value::as_str))
            .map(str::to_string),
        audio_codec_label: audio_stream
            .and_then(|stream| stream.get("codec_name").and_then(Value::as_str))
            .map(codec_label),
        pixel_format: video_stream
            .get("pix_fmt")
            .and_then(Value::as_str)
            .map(str::to_string),
        source_frame_rate: parse_ratio_field(
            video_stream
                .get("avg_frame_rate")
                .or_else(|| video_stream.get("r_frame_rate")),
        ),
        source_bitrate_bps: video_bitrate_bps,
        source_bitrate_kbps: video_bitrate_bps.map(|value| value as f64 / 1000.0),
        codec_strategy: strategy.codec_strategy,
        output_video_codec: strategy.output_video_codec,
        output_video_codec_label: strategy.output_video_codec_label,
        output_container_extension: strategy.output_container_extension,
        warnings: strategy.warnings,
    })
}

fn generate_thumbnail_data_url<R: Runtime>(
    app: &AppHandle<R>,
    path: &Path,
    duration_seconds: Option<f64>,
) -> Option<String> {
    let ffmpeg_path = resolve_tool_path(app, "ffmpeg.exe").ok()?;
    let metadata = fs::metadata(path).ok();
    let modified_seconds = metadata
        .as_ref()
        .and_then(|entry| entry.modified().ok())
        .and_then(|timestamp| timestamp.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|duration| duration.as_secs())
        .unwrap_or(0);
    let file_size = metadata.as_ref().map(|entry| entry.len()).unwrap_or(0);

    let mut hasher = DefaultHasher::new();
    path.to_string_lossy().hash(&mut hasher);
    modified_seconds.hash(&mut hasher);
    file_size.hash(&mut hasher);
    let cache_key = hasher.finish();

    let thumbnail_dir = std::env::temp_dir().join("frame-conversion-thumbnails");
    fs::create_dir_all(&thumbnail_dir).ok()?;

    let thumbnail_path = thumbnail_dir.join(format!("{cache_key:016x}.jpg"));
    if thumbnail_path.exists() {
        return fs::read(&thumbnail_path)
            .ok()
            .map(|bytes| format!("data:image/jpeg;base64,{}", BASE64_STANDARD.encode(bytes)));
    }

    let seek_seconds = match duration_seconds {
        Some(duration) if duration <= 0.35 => 0.0,
        Some(duration) => (duration * 0.15).clamp(0.15, 3.0),
        None => 0.6,
    };

    let status = Command::new(ffmpeg_path)
        .arg("-hide_banner")
        .arg("-loglevel")
        .arg("error")
        .arg("-y")
        .arg("-ss")
        .arg(format!("{seek_seconds:.3}"))
        .arg("-i")
        .arg(path)
        .arg("-frames:v")
        .arg("1")
        .arg("-vf")
        .arg("thumbnail,scale=640:-2")
        .arg("-q:v")
        .arg("4")
        .arg(&thumbnail_path)
        .status()
        .ok()?;

    if status.success() && thumbnail_path.exists() {
        fs::read(&thumbnail_path)
            .ok()
            .map(|bytes| format!("data:image/jpeg;base64,{}", BASE64_STANDARD.encode(bytes)))
    } else {
        None
    }
}

fn resolve_output_strategy(source_video_codec: &str, source_container_extension: &str) -> OutputStrategy {
    let lower_codec = source_video_codec.to_ascii_lowercase();
    let lower_container = source_container_extension.to_ascii_lowercase();
    let mut warnings = Vec::new();

    let (encoder, output_video_codec, output_video_codec_label, codec_strategy) =
        match lower_codec.as_str() {
            "h264" => ("libx264", "h264".to_string(), "H.264".to_string(), "keep".to_string()),
            "hevc" | "h265" => (
                "libx265",
                "hevc".to_string(),
                "H.265 / HEVC".to_string(),
                "keep".to_string(),
            ),
            _ => {
                warnings.push(
                    "Source video codec is not safely retainable in v1, so output will fall back to H.264."
                        .to_string(),
                );
                (
                    "libx264",
                    "h264".to_string(),
                    "H.264".to_string(),
                    "fallback".to_string(),
                )
            }
        };

    let output_container_extension = match lower_container.as_str() {
        "mp4" | "mov" | "mkv" => lower_container,
        _ => {
            warnings.push(
                "Source container is not part of the stable retain list, so output will fall back to MP4."
                    .to_string(),
            );
            "mp4".to_string()
        }
    };

    OutputStrategy {
        encoder,
        output_video_codec,
        output_video_codec_label,
        output_container_extension,
        warnings,
        codec_strategy,
    }
}

fn extract_video_bitrate_bps(
    video_stream: &Value,
    audio_stream: Option<&Value>,
    format: Option<&serde_json::Map<String, Value>>,
) -> Option<u64> {
    let direct = parse_u64_field(video_stream.get("bit_rate"));
    if direct.is_some() {
        return direct;
    }

    let format_bitrate = format.and_then(|value| parse_u64_field(value.get("bit_rate")));
    let audio_bitrate = audio_stream.and_then(|stream| parse_u64_field(stream.get("bit_rate")));

    match (format_bitrate, audio_bitrate) {
        (Some(total), Some(audio)) if total > audio => Some(total - audio),
        (Some(total), _) => Some(total),
        _ => None,
    }
}

fn parse_u32_field(value: Option<&Value>) -> Option<u32> {
    value.and_then(|entry| {
        entry
            .as_u64()
            .or_else(|| entry.as_str()?.parse::<u64>().ok())
            .and_then(|parsed| parsed.try_into().ok())
    })
}

fn parse_u64_field(value: Option<&Value>) -> Option<u64> {
    value.and_then(|entry| entry.as_u64().or_else(|| entry.as_str()?.parse::<u64>().ok()))
}

fn parse_f64_field(value: Option<&Value>) -> Option<f64> {
    value.and_then(|entry| entry.as_f64().or_else(|| entry.as_str()?.parse::<f64>().ok()))
}

fn parse_ratio_field(value: Option<&Value>) -> Option<f64> {
    let raw = value?.as_str()?;
    parse_ratio(raw)
}

fn parse_ratio(raw: &str) -> Option<f64> {
    let (numerator, denominator) = raw.split_once('/')?;
    let numerator = numerator.parse::<f64>().ok()?;
    let denominator = denominator.parse::<f64>().ok()?;
    if denominator == 0.0 {
        return None;
    }
    Some(numerator / denominator)
}

fn codec_label(codec_name: &str) -> String {
    match codec_name.to_ascii_lowercase().as_str() {
        "h264" => "H.264".to_string(),
        "hevc" | "h265" => "H.265 / HEVC".to_string(),
        "aac" => "AAC".to_string(),
        "opus" => "Opus".to_string(),
        "pcm_s16le" => "PCM 16-bit".to_string(),
        "vp9" => "VP9".to_string(),
        "av1" => "AV1".to_string(),
        other => other.to_ascii_uppercase(),
    }
}

fn container_label(extension: &str) -> String {
    match extension {
        "mp4" => "MP4".to_string(),
        "mov" => "QuickTime MOV".to_string(),
        "mkv" => "Matroska MKV".to_string(),
        "webm" => "WebM".to_string(),
        other => other.to_ascii_uppercase(),
    }
}

fn process_batch<R: Runtime>(
    app: AppHandle<R>,
    batch_id: String,
    request: TransformRequest,
    cancel_flag: Arc<AtomicBool>,
) {
    let total_items = request.items.len();

    for (index, item) in request.items.iter().enumerate() {
        let item_number = index + 1;
        let item_path = PathBuf::from(&item.path);
        let file_name = item_path
            .file_name()
            .map(|name| name.to_string_lossy().to_string())
            .unwrap_or_else(|| item.path.clone());

        if cancel_flag.load(Ordering::Relaxed) {
            emit_finished(
                &app,
                "job-finished",
                JobFinishedEvent {
                    batch_id: batch_id.clone(),
                    item_path: item.path.clone(),
                    file_name: Some(file_name),
                    result: JobResult {
                        batch_id: batch_id.clone(),
                        item_path: item.path.clone(),
                        output_path: None,
                        status: "cancelled".to_string(),
                        message: "Batch was cancelled before this file started.".to_string(),
                        warnings: Vec::new(),
                        duration_seconds: None,
                    },
                },
            );
            continue;
        }

        match process_item(
            &app,
            &batch_id,
            item_number,
            total_items,
            &request.profile,
            &item.path,
            &cancel_flag,
        ) {
            Ok(result) => {
                let event_name = if result.status == "completed" {
                    "job-finished"
                } else {
                    "job-failed"
                };

                emit_finished(
                    &app,
                    event_name,
                    JobFinishedEvent {
                        batch_id: batch_id.clone(),
                        item_path: item.path.clone(),
                        file_name: Some(file_name),
                        result,
                    },
                );
            }
            Err(message) => {
                emit_finished(
                    &app,
                    "job-failed",
                    JobFinishedEvent {
                        batch_id: batch_id.clone(),
                        item_path: item.path.clone(),
                        file_name: Some(file_name),
                        result: JobResult {
                            batch_id: batch_id.clone(),
                            item_path: item.path.clone(),
                            output_path: None,
                            status: if cancel_flag.load(Ordering::Relaxed) {
                                "cancelled".to_string()
                            } else {
                                "failed".to_string()
                            },
                            message,
                            warnings: Vec::new(),
                            duration_seconds: None,
                        },
                    },
                );
            }
        }
    }

    if let Ok(mut guard) = app.state::<AppState>().cancellations.lock() {
        guard.remove(&batch_id);
    }
}

fn process_item<R: Runtime>(
    app: &AppHandle<R>,
    batch_id: &str,
    item_index: usize,
    total_items: usize,
    profile: &TransformProfile,
    item_path: &str,
    cancel_flag: &Arc<AtomicBool>,
) -> Result<JobResult, String> {
    let source_path = PathBuf::from(item_path);
    let probe = probe_video_internal(app, &source_path)?;
    let strategy = resolve_output_strategy(&probe.video_codec, &probe.container_extension);
    let output_path = build_output_path(
        &source_path,
        &profile.output_suffix,
        &strategy.output_container_extension,
    )?;

    emit_progress(
        app,
        JobProgress {
            batch_id: batch_id.to_string(),
            item_path: item_path.to_string(),
            stage: "preparing".to_string(),
            percent: Some(0.0),
            message: format!(
                "Preparing {}/{}: {} -> {} @ {:.3} fps",
                item_index,
                total_items,
                probe.file_name,
                output_path
                    .file_name()
                    .map(|name| name.to_string_lossy().to_string())
                    .unwrap_or_else(|| output_path.to_string_lossy().to_string()),
                profile.fps_value
            ),
            output_path: Some(output_path.to_string_lossy().to_string()),
            frame: None,
            fps: None,
            bitrate_kbps: None,
            speed: None,
            item_index,
            total_items,
        },
    );

    if cancel_flag.load(Ordering::Relaxed) {
        return Ok(JobResult {
            batch_id: batch_id.to_string(),
            item_path: item_path.to_string(),
            output_path: None,
            status: "cancelled".to_string(),
            message: "Batch was cancelled before ffmpeg launched.".to_string(),
            warnings: probe.warnings.clone(),
            duration_seconds: None,
        });
    }

    let ffmpeg_path = resolve_tool_path(app, "ffmpeg.exe")?;
    let target_bitrate_bps = probe.source_bitrate_bps.unwrap_or(6_000_000).max(400_000);
    let target_bitrate_k = (target_bitrate_bps as f64 / 1000.0).round().max(400.0) as u64;
    let bufsize_k = (target_bitrate_k.saturating_mul(2)).max(800);
    let mut command = Command::new(ffmpeg_path);
    let mut args = ffmpeg_args(
        &source_path,
        &output_path,
        profile,
        &strategy,
        target_bitrate_k,
        bufsize_k,
    );

    command.args(args.drain(..));
    command.stdin(Stdio::null());
    command.stdout(Stdio::piped());
    command.stderr(Stdio::piped());

    let mut child = command
        .spawn()
        .map_err(|error| format!("Failed to start ffmpeg: {error}"))?;
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| "Unable to capture ffmpeg progress.".to_string())?;
    let stderr = child
        .stderr
        .take()
        .ok_or_else(|| "Unable to capture ffmpeg stderr.".to_string())?;

    let (progress_sender, progress_receiver) = std::sync::mpsc::channel::<ProgressSnapshot>();
    let (stderr_sender, stderr_receiver) = std::sync::mpsc::channel::<String>();

    thread::spawn(move || read_progress(stdout, progress_sender));
    thread::spawn(move || read_stderr(stderr, stderr_sender));

    loop {
        while let Ok(snapshot) = progress_receiver.try_recv() {
            let percent = match (snapshot.out_time_seconds, probe.duration_seconds) {
                (Some(current_seconds), Some(duration_seconds)) if duration_seconds > 0.0 => {
                    Some((current_seconds / duration_seconds * 100.0).clamp(0.0, 99.4))
                }
                _ => None,
            };

            emit_progress(
                app,
                JobProgress {
                    batch_id: batch_id.to_string(),
                    item_path: item_path.to_string(),
                    stage: "running".to_string(),
                    percent,
                    message: format!(
                        "Running {}/{}: {}",
                        item_index, total_items, probe.file_name
                    ),
                    output_path: Some(output_path.to_string_lossy().to_string()),
                    frame: snapshot.frame,
                    fps: snapshot.fps,
                    bitrate_kbps: snapshot.bitrate_kbps,
                    speed: snapshot.speed,
                    item_index,
                    total_items,
                },
            );
        }

        if cancel_flag.load(Ordering::Relaxed) {
            let _ = child.kill();
            let _ = child.wait();
            let _ = fs::remove_file(&output_path);
            return Ok(JobResult {
                batch_id: batch_id.to_string(),
                item_path: item_path.to_string(),
                output_path: None,
                status: "cancelled".to_string(),
                message: format!("Cancelled while processing {}.", probe.file_name),
                warnings: probe.warnings.clone(),
                duration_seconds: None,
            });
        }

        match child.try_wait() {
            Ok(Some(status)) => {
                let stderr_lines: Vec<String> = stderr_receiver.try_iter().collect();
                if status.success() {
                    return Ok(JobResult {
                        batch_id: batch_id.to_string(),
                        item_path: item_path.to_string(),
                        output_path: Some(output_path.to_string_lossy().to_string()),
                        status: "completed".to_string(),
                        message: format!(
                            "Finished {} with {} at {:.3} fps.",
                            probe.file_name, profile.name, profile.fps_value
                        ),
                        warnings: probe.warnings.clone(),
                        duration_seconds: probe.duration_seconds,
                    });
                }

                let _ = fs::remove_file(&output_path);
                let stderr_tail = stderr_lines
                    .into_iter()
                    .filter(|line| !line.trim().is_empty())
                    .last()
                    .unwrap_or_else(|| "ffmpeg exited with a non-zero status.".to_string());
                return Err(stderr_tail);
            }
            Ok(None) => thread::sleep(Duration::from_millis(120)),
            Err(error) => {
                let _ = fs::remove_file(&output_path);
                return Err(format!("Unable to monitor ffmpeg: {error}"));
            }
        }
    }
}

fn ffmpeg_args(
    source_path: &Path,
    output_path: &Path,
    profile: &TransformProfile,
    strategy: &OutputStrategy,
    target_bitrate_k: u64,
    bufsize_k: u64,
) -> Vec<OsString> {
    let mut args = vec![
        OsString::from("-hide_banner"),
        OsString::from("-y"),
        OsString::from("-i"),
        source_path.as_os_str().to_os_string(),
        OsString::from("-map"),
        OsString::from("0:v:0"),
        OsString::from("-map"),
        OsString::from("0:a?"),
        OsString::from("-map"),
        OsString::from("0:s?"),
        OsString::from("-vf"),
        OsString::from(format!("fps={:.6}", profile.fps_value)),
        OsString::from("-fps_mode"),
        OsString::from("cfr"),
        OsString::from("-c:v"),
        OsString::from(strategy.encoder),
        OsString::from("-preset"),
        OsString::from("medium"),
        OsString::from("-b:v"),
        OsString::from(format!("{target_bitrate_k}k")),
        OsString::from("-minrate"),
        OsString::from(format!("{target_bitrate_k}k")),
        OsString::from("-maxrate"),
        OsString::from(format!("{target_bitrate_k}k")),
        OsString::from("-bufsize"),
        OsString::from(format!("{bufsize_k}k")),
        OsString::from("-c:a"),
        OsString::from("copy"),
        OsString::from("-c:s"),
        OsString::from("copy"),
    ];

    if strategy.encoder == "libx264" {
        args.push(OsString::from("-x264-params"));
        args.push(OsString::from("nal-hrd=cbr:force-cfr=1"));
    }

    if strategy.encoder == "libx265" {
        args.push(OsString::from("-x265-params"));
        args.push(OsString::from(format!(
            "hrd=1:vbv-maxrate={target_bitrate_k}:vbv-bufsize={bufsize_k}"
        )));
    }

    if matches!(strategy.output_container_extension.as_str(), "mp4" | "mov") {
        args.push(OsString::from("-movflags"));
        args.push(OsString::from("+faststart"));
    }

    args.push(OsString::from("-progress"));
    args.push(OsString::from("pipe:1"));
    args.push(OsString::from("-nostats"));
    args.push(OsString::from("-loglevel"));
    args.push(OsString::from("error"));
    args.push(output_path.as_os_str().to_os_string());
    args
}

fn read_progress(stdout: impl std::io::Read + Send + 'static, sender: std::sync::mpsc::Sender<ProgressSnapshot>) {
    let reader = BufReader::new(stdout);
    let mut collected = HashMap::<String, String>::new();

    for line in reader.lines().map_while(Result::ok) {
        if let Some((key, value)) = line.split_once('=') {
            collected.insert(key.to_string(), value.to_string());
            if key == "progress" {
                let snapshot = ProgressSnapshot {
                    frame: collected.get("frame").and_then(|value| value.parse::<u64>().ok()),
                    fps: collected.get("fps").and_then(|value| value.parse::<f64>().ok()),
                    bitrate_kbps: collected
                        .get("bitrate")
                        .and_then(|value| value.trim_end_matches("kbits/s").parse::<f64>().ok()),
                    speed: collected
                        .get("speed")
                        .and_then(|value| value.trim_end_matches('x').parse::<f64>().ok()),
                    out_time_seconds: collected
                        .get("out_time_ms")
                        .and_then(|value| value.parse::<f64>().ok())
                        .map(|microseconds| microseconds / 1_000_000.0),
                };
                let _ = sender.send(snapshot);
                collected.clear();
            }
        }
    }
}

fn read_stderr(stderr: impl std::io::Read + Send + 'static, sender: std::sync::mpsc::Sender<String>) {
    for line in BufReader::new(stderr).lines().map_while(Result::ok) {
        let _ = sender.send(line);
    }
}

fn build_output_path(source_path: &Path, suffix: &str, extension: &str) -> Result<PathBuf, String> {
    let parent = source_path
        .parent()
        .ok_or_else(|| "Input file does not have a valid parent directory.".to_string())?;
    let stem = source_path
        .file_stem()
        .map(|name| name.to_string_lossy().to_string())
        .ok_or_else(|| "Input file does not have a valid file name.".to_string())?;

    let initial = parent.join(format!("{stem}{suffix}.{extension}"));
    if !initial.exists() {
        return Ok(initial);
    }

    for index in 2..1000 {
        let candidate = parent.join(format!("{stem}{suffix}_{index}.{extension}"));
        if !candidate.exists() {
            return Ok(candidate);
        }
    }

    Err("Unable to generate a unique output file name.".to_string())
}

fn resolve_tool_path<R: Runtime>(app: &AppHandle<R>, binary_name: &str) -> Result<PathBuf, String> {
    let mut candidates = Vec::new();

    if let Ok(current_exe) = std::env::current_exe() {
        if let Some(parent) = current_exe.parent() {
            candidates.push(parent.join(binary_name));
            candidates.push(parent.join("tools").join(binary_name));
        }
    }

    if let Ok(resource_dir) = app.path().resource_dir() {
        candidates.push(resource_dir.join(binary_name));
        candidates.push(resource_dir.join("tools").join(binary_name));
    }

    if let Ok(current_dir) = std::env::current_dir() {
        candidates.push(current_dir.join("src-tauri").join("tools").join(binary_name));
        candidates.push(current_dir.join("tools").join(binary_name));
    }

    if let Ok(manifest_dir) = std::env::var("CARGO_MANIFEST_DIR") {
        candidates.push(PathBuf::from(manifest_dir).join("tools").join(binary_name));
    }

    if let Some(found) = candidates.into_iter().find(|candidate| candidate.exists()) {
        return Ok(found);
    }

    Ok(PathBuf::from(binary_name))
}

fn emit_progress<R: Runtime>(app: &AppHandle<R>, payload: JobProgress) {
    let _ = app.emit("job-progress", payload);
}

fn emit_finished<R: Runtime>(app: &AppHandle<R>, event_name: &str, payload: JobFinishedEvent) {
    let _ = app.emit(event_name, payload);
}

#[cfg(test)]
mod tests {
    use super::{build_output_path, ffmpeg_args, parse_ratio, resolve_output_strategy, TransformProfile};
    use serde_json::Value;
    use std::{
        fs,
        path::{Path, PathBuf},
        process::Command,
        time::{SystemTime, UNIX_EPOCH},
    };

    #[test]
    fn parses_frame_rate_ratio() {
        let parsed = parse_ratio("24000/1000").expect("ratio should parse");
        assert!((parsed - 24.0).abs() < 0.0001);
    }

    #[test]
    fn keeps_supported_codec_and_container() {
        let strategy = resolve_output_strategy("h264", "mov");
        assert_eq!(strategy.encoder, "libx264");
        assert_eq!(strategy.output_container_extension, "mov");
        assert_eq!(strategy.codec_strategy, "keep");
    }

    #[test]
    fn falls_back_to_mp4_for_unknown_container() {
        let strategy = resolve_output_strategy("vp9", "webm");
        assert_eq!(strategy.output_container_extension, "mp4");
        assert_eq!(strategy.output_video_codec, "h264");
        assert_eq!(strategy.codec_strategy, "fallback");
    }

    #[test]
    fn creates_output_name_when_target_is_free() {
        let source = Path::new("C:\\clips\\sample.mp4");
        let output = build_output_path(source, "__fps24_cbr", "mp4").expect("path should build");
        assert!(output.to_string_lossy().contains("__fps24_cbr.mp4"));
    }

    #[test]
    fn transcode_args_produce_expected_output() {
        let workdir = std::env::temp_dir().join(format!(
            "frame-conversion-smoke-{}",
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .expect("time should be available")
                .as_millis()
        ));
        fs::create_dir_all(&workdir).expect("temp dir should be created");

        let ffmpeg = tool_path("ffmpeg.exe");
        let ffprobe = tool_path("ffprobe.exe");
        let input = workdir.join("input.mp4");
        let output = workdir.join("input__fps24_cbr.mp4");

        let generation_status = Command::new(&ffmpeg)
            .args([
                "-hide_banner",
                "-y",
                "-f",
                "lavfi",
                "-i",
                "testsrc=size=640x360:rate=30:duration=2",
                "-f",
                "lavfi",
                "-i",
                "sine=frequency=1000:duration=2",
                "-c:v",
                "libx264",
                "-b:v",
                "1200k",
                "-pix_fmt",
                "yuv420p",
                "-c:a",
                "aac",
                "-shortest",
            ])
            .arg(&input)
            .status()
            .expect("sample input should be generated");
        assert!(generation_status.success(), "sample input generation failed");

        let strategy = resolve_output_strategy("h264", "mp4");
        let profile = TransformProfile {
            id: "test".to_string(),
            name: "Test Profile".to_string(),
            preset_key: "preset-24".to_string(),
            fps_value: 24.0,
            output_suffix: "__fps24_cbr".to_string(),
            keep_resolution: true,
            bitrate_mode: "match-source-avg-cbr".to_string(),
            audio_mode: "copy".to_string(),
            subtitle_mode: "copy".to_string(),
        };

        let args = ffmpeg_args(&input, &output, &profile, &strategy, 1200, 2400);
        let status = Command::new(&ffmpeg)
            .args(args)
            .status()
            .expect("transcode should run");
        assert!(status.success(), "transcode command failed");

        let probe: Value = probe_json(&ffprobe, &output);
        let streams = probe
            .get("streams")
            .and_then(Value::as_array)
            .expect("streams should exist");
        let video = streams
            .iter()
            .find(|stream| stream.get("codec_type").and_then(Value::as_str) == Some("video"))
            .expect("video stream should exist");
        let audio = streams
            .iter()
            .find(|stream| stream.get("codec_type").and_then(Value::as_str) == Some("audio"))
            .expect("audio stream should exist");

        assert_eq!(video.get("width").and_then(Value::as_u64), Some(640));
        assert_eq!(video.get("height").and_then(Value::as_u64), Some(360));
        let fps = parse_ratio(
            video
                .get("avg_frame_rate")
                .and_then(Value::as_str)
                .expect("avg frame rate should exist"),
        )
        .expect("output fps should parse");
        assert!((fps - 24.0).abs() < 0.01, "expected 24 fps, got {fps}");
        assert!(audio.get("codec_name").and_then(Value::as_str).is_some());

        let _ = fs::remove_dir_all(&workdir);
    }

    fn tool_path(binary_name: &str) -> PathBuf {
        PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("tools")
            .join(binary_name)
    }

    fn probe_json(ffprobe: &Path, file: &Path) -> Value {
        let output = Command::new(ffprobe)
            .args([
                "-v",
                "quiet",
                "-print_format",
                "json",
                "-show_streams",
                "-show_format",
            ])
            .arg(file)
            .output()
            .expect("ffprobe should run");
        assert!(output.status.success(), "ffprobe should succeed");
        serde_json::from_slice(&output.stdout).expect("ffprobe json should parse")
    }
}
