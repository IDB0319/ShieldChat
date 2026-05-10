use serde::{Deserialize, Serialize};
use std::fs;
use std::io::Cursor;
use std::path::PathBuf;
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, TrayIconBuilder, TrayIconEvent},
    AppHandle, Manager, WindowEvent,
};

// --- Pet position persistence ---

#[derive(Serialize, Deserialize)]
struct PetPosition {
    x: i32,
    y: i32,
}

fn pet_position_path(app: &AppHandle) -> Result<PathBuf, String> {
    let mut path = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to get app data dir: {}", e))?;
    fs::create_dir_all(&path).map_err(|e| format!("Failed to create app data dir: {}", e))?;
    path.push("pet_position.json");
    Ok(path)
}

#[tauri::command]
fn save_pet_position(app: AppHandle, x: i32, y: i32) -> Result<(), String> {
    let path = pet_position_path(&app)?;
    let pos = PetPosition { x, y };
    let json = serde_json::to_string(&pos).map_err(|e| e.to_string())?;
    fs::write(&path, json).map_err(|e| format!("Failed to write position: {}", e))?;
    Ok(())
}

#[tauri::command]
fn load_pet_position(app: AppHandle) -> Result<Option<(i32, i32)>, String> {
    let path = pet_position_path(&app)?;
    if path.exists() {
        let content =
            fs::read_to_string(&path).map_err(|e| format!("Failed to read position: {}", e))?;
        let pos: PetPosition =
            serde_json::from_str(&content).map_err(|e| format!("Invalid position JSON: {}", e))?;
        Ok(Some((pos.x, pos.y)))
    } else {
        Ok(None)
    }
}

// --- Helper functions ---

#[tauri::command]
fn quit_app(app: AppHandle) -> Result<(), String> {
    app.exit(0);
    Ok(())
}

fn toggle_pet(app: &AppHandle) {
    if let Some(pet) = app.get_webview_window("pet") {
        if pet.is_visible().unwrap_or(false) {
            let _ = pet.hide();
        } else {
            let _ = pet.show();
            let _ = pet.set_focus();
        }
    }
}

// --- App entry ---

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }

            let pet_win = app
                .get_webview_window("pet")
                .expect("pet window not found");
            let app_h = app.handle().clone();

            // Ensure transparent background (fixes black border on Windows)
            for label in ["pet", "popup", "menu"] {
                if let Some(win) = app.get_webview_window(label) {
                    let _ = win.set_background_color(Some(tauri::webview::Color(0, 0, 0, 0)));
                }
            }

            // Restore saved pet position
            if let Ok(Some((px, py))) = load_pet_position(app.handle().clone()) {
                let _ = pet_win.set_position(tauri::PhysicalPosition::new(px, py));
            }

            // Pet window: close → really exit
            let app_pet_close = app_h.clone();
            pet_win.on_window_event(move |event| {
                if let WindowEvent::CloseRequested { .. } = event {
                    app_pet_close.exit(0);
                }
            });

            // --- System tray ---
            let toggle_item =
                MenuItem::with_id(app.handle(), "toggle", "显示/隐藏悬浮球", true, None::<&str>)?;
            let separator = PredefinedMenuItem::separator(app.handle())?;
            let quit_item =
                MenuItem::with_id(app.handle(), "quit", "退出", true, None::<&str>)?;

            let menu = Menu::with_items(app.handle(), &[&toggle_item, &separator, &quit_item])?;

            let tray_app = app_h.clone();

            let icon_bytes = include_bytes!("../icons/32x32.png");
            let decoder = png::Decoder::new(Cursor::new(icon_bytes));
            let mut reader = decoder.read_info().expect("Failed to read PNG info");
            let mut rgba = vec![0u8; reader.output_buffer_size()];
            let info = reader.next_frame(&mut rgba).expect("Failed to decode PNG");
            let app_icon = tauri::image::Image::new_owned(rgba, info.width, info.height);

            let _tray = TrayIconBuilder::new()
                .icon(app_icon)
                .tooltip("职场语言优化")
                .menu(&menu)
                .on_menu_event(move |app_handle, event| match event.id().as_ref() {
                    "toggle" => toggle_pet(app_handle),
                    "quit" => app_handle.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(move |_tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        ..
                    } = event
                    {
                        toggle_pet(&tray_app);
                    }
                })
                .build(app.handle())?;

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![save_pet_position, load_pet_position, quit_app])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
