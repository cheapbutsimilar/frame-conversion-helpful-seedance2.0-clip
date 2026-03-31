#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod video;

use video::AppState;

fn main() {
    tauri::Builder::default()
        .manage(AppState::default())
        .invoke_handler(tauri::generate_handler![
            video::pick_video_files,
            video::probe_video,
            video::run_transcode,
            video::cancel_transcode,
            video::open_output_folder,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Frame Conversion");
}
