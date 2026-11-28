pub mod cleaner;
pub mod drives;
pub mod models;
pub mod scanner;

use cleaner::{clean_targets_by_ids, scan_clean_targets};
use drives::list_drives;
use models::{CleanResult, CleanTarget, DevArtifact, DiskInfo, FolderView, ScanCompleted};
use scanner::{
    build_folder_view, find_dev_artifacts, normalize_win_path, remove_node_from_tree, run_scan,
    ScanCounters, ScanEngine,
};
use std::fs;
use std::path::Path;
use std::process::Command;
use std::sync::atomic::Ordering;
use std::sync::Arc;
use std::time::Instant;
use tauri::{AppHandle, Emitter, State};

pub struct AppState {
    pub engine: Arc<ScanEngine>,
}

#[tauri::command]
fn get_drives() -> Vec<DiskInfo> {
    list_drives()
}

#[tauri::command]
fn start_scan(
    root_path: String,
    state: State<'_, AppState>,
    app_handle: AppHandle,
) -> Result<(), String> {
    let engine = state.engine.clone();
    if engine.is_scanning.swap(true, Ordering::SeqCst) {
        return Err("Сканирование уже выполняется".to_string());
    }
    engine.cancel_flag.store(false, Ordering::SeqCst);

    let normalized = normalize_win_path(&root_path);
    if !Path::new(&normalized).exists() {
        engine.is_scanning.store(false, Ordering::SeqCst);
        return Err(format!("Путь не найден: {}", normalized));
    }

    tauri::async_runtime::spawn_blocking(move || {
        let started = Instant::now();
        let counters = Arc::new(ScanCounters::new());
        let counters_for_summary = counters.clone();
        let app_for_progress = app_handle.clone();

        let tree_opt = run_scan(
            &normalized,
            counters,
            engine.cancel_flag.clone(),
            move |progress| {
                let _ = app_for_progress.emit("scan-progress", progress);
            },
        );

        let cancelled = engine.cancel_flag.load(Ordering::Relaxed);
        let elapsed_ms = started.elapsed().as_millis() as u64;
        let errors_skipped = counters_for_summary.errors_skipped.load(Ordering::Relaxed);

        if let Some(root_node) = tree_opt {
            let summary = ScanCompleted {
                root_path: root_node.path.clone(),
                total_bytes: root_node.size,
                total_files: root_node.file_count,
                total_dirs: root_node.dir_count,
                elapsed_ms,
                errors_skipped,
                cancelled: false,
            };
            if let Ok(mut guard) = engine.tree.write() {
                *guard = Some(root_node);
            }
            engine.is_scanning.store(false, Ordering::SeqCst);
            let _ = app_handle.emit("scan-completed", summary);
        } else {
            engine.is_scanning.store(false, Ordering::SeqCst);
            let _ = app_handle.emit(
                "scan-completed",
                ScanCompleted {
                    root_path: normalized,
                    total_bytes: 0,
                    total_files: 0,
                    total_dirs: 0,
                    elapsed_ms,
                    errors_skipped,
                    cancelled,
                },
            );
        }
    });

    Ok(())
}

#[tauri::command]
fn cancel_scan(state: State<'_, AppState>) {
    state.engine.request_cancel();
}

#[tauri::command]
fn get_folder_view(path: Option<String>, state: State<'_, AppState>) -> Result<FolderView, String> {
    let guard = state
        .engine
        .tree
        .read()
        .map_err(|_| "Не удалось прочитать дерево сканирования".to_string())?;
    let root = guard
        .as_ref()
        .ok_or_else(|| "Сначала просканируйте диск или папку".to_string())?;
    Ok(build_folder_view(root, path.as_deref()))
}

#[tauri::command]
fn open_in_explorer(path: String) -> Result<(), String> {
    let p = Path::new(&path);
    if !p.exists() {
        return Err(format!("Путь не существует: {}", path));
    }
    if p.is_dir() {
        Command::new("explorer")
            .arg(&path)
            .spawn()
            .map_err(|e| format!("Не удалось открыть Проводник: {}", e))?;
    } else {
        Command::new("explorer")
            .arg(format!("/select,{}", path))
            .spawn()
            .map_err(|e| format!("Не удалось показать файл в Проводнике: {}", e))?;
    }
    Ok(())
}

#[tauri::command]
fn delete_fs_item(path: String, state: State<'_, AppState>) -> Result<u64, String> {
    let p = Path::new(&path);
    if !p.exists() {
        return Err("Файл или папка уже удалены".to_string());
    }

    // Safety guard: never allow deleting drive roots or Windows directory
    let norm = normalize_win_path(&path);
    let lower = norm.to_ascii_lowercase();
    if norm.len() <= 3 || lower == r"c:\windows" || lower.starts_with(r"c:\windows\") {
        return Err("Системные каталоги Windows защищены от удаления".to_string());
    }

    let freed_estimate = if p.is_dir() {
        let (sz, _) = scanner::dir_size_fast(p);
        fs::remove_dir_all(p).map_err(|e| format!("Ошибка удаления папки: {}", e))?;
        sz
    } else {
        let sz = fs::metadata(p).map(|m| m.len()).unwrap_or(0);
        fs::remove_file(p).map_err(|e| format!("Ошибка удаления файла: {}", e))?;
        sz
    };

    if let Ok(mut guard) = state.engine.tree.write() {
        if let Some(root) = guard.as_mut() {
            remove_node_from_tree(root, &norm);
        }
    }

    Ok(freed_estimate)
}

#[tauri::command]
async fn scan_caches() -> Result<Vec<CleanTarget>, String> {
    tauri::async_runtime::spawn_blocking(scan_clean_targets)
        .await
        .map_err(|e| format!("Ошибка сканирования кэшей: {}", e))
}

#[tauri::command]
async fn clean_caches(ids: Vec<String>) -> Result<CleanResult, String> {
    tauri::async_runtime::spawn_blocking(move || clean_targets_by_ids(&ids))
        .await
        .map_err(|e| format!("Ошибка очистки: {}", e))
}

#[tauri::command]
async fn scan_dev_artifacts(root_path: String) -> Result<Vec<DevArtifact>, String> {
    let p = normalize_win_path(&root_path);
    if !Path::new(&p).exists() {
        return Err(format!("Путь не найден: {}", p));
    }
    tauri::async_runtime::spawn_blocking(move || {
        find_dev_artifacts(Path::new(&p), 10 * 1024 * 1024) // >= 10 MB
    })
    .await
    .map_err(|e| format!("Ошибка поиска dev-папок: {}", e))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let engine = Arc::new(ScanEngine::new());

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(AppState { engine })
        .invoke_handler(tauri::generate_handler![
            get_drives,
            start_scan,
            cancel_scan,
            get_folder_view,
            open_in_explorer,
            delete_fs_item,
            scan_caches,
            clean_caches,
            scan_dev_artifacts,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
