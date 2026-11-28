use crate::models::{CleanCategory, CleanResult, CleanTarget, SafetyLevel};
use crate::scanner::dir_size_fast;
use rayon::prelude::*;
use std::env;
use std::fs;
use std::path::{Path, PathBuf};
use windows_sys::Win32::UI::Shell::{
    SHEmptyRecycleBinW, SHQueryRecycleBinW, SHERB_NOCONFIRMATION, SHERB_NOPROGRESSUI,
    SHERB_NOSOUND, SHQUERYRBINFO,
};

struct TargetSpec {
    id: &'static str,
    name: &'static str,
    category: CleanCategory,
    description: &'static str,
    safety_note: &'static str,
    safety_level: SafetyLevel,
    default_checked: bool,
    paths: Vec<PathBuf>,
}

fn env_path(var: &str) -> Option<PathBuf> {
    env::var_os(var).map(PathBuf::from)
}

fn collect_existing_subdirs_matching(base: &Path, sub_paths: &[&str]) -> Vec<PathBuf> {
    let mut out = Vec::new();
    if !base.exists() {
        return out;
    }
    for sub in sub_paths {
        let candidate = base.join(sub);
        if candidate.exists() {
            out.push(candidate);
        }
    }
    out
}

fn collect_profile_caches(user_data_dir: &Path, cache_subdirs: &[&str]) -> Vec<PathBuf> {
    let mut out = Vec::new();
    let Ok(entries) = fs::read_dir(user_data_dir) else {
        return out;
    };
    for entry in entries.flatten() {
        let p = entry.path();
        if !p.is_dir() {
            continue;
        }
        let name = entry.file_name().to_string_lossy().to_string();
        if name == "Default" || name.starts_with("Profile ") {
            for sub in cache_subdirs {
                let candidate = p.join(sub);
                if candidate.exists() {
                    out.push(candidate);
                }
            }
        }
    }
    out
}

fn query_recycle_bin() -> (u64, u64) {
    let mut info = SHQUERYRBINFO {
        cbSize: std::mem::size_of::<SHQUERYRBINFO>() as u32,
        i64Size: 0,
        i64NumItems: 0,
    };
    let hr = unsafe { SHQueryRecycleBinW(std::ptr::null(), &mut info) };
    if hr >= 0 {
        (info.i64Size.max(0) as u64, info.i64NumItems.max(0) as u64)
    } else {
        (0, 0)
    }
}

fn empty_recycle_bin() -> Result<(), String> {
    let flags = SHERB_NOCONFIRMATION | SHERB_NOPROGRESSUI | SHERB_NOSOUND;
    let hr = unsafe { SHEmptyRecycleBinW(std::ptr::null_mut(), std::ptr::null(), flags) };
    if hr >= 0 {
        Ok(())
    } else {
        Err(format!("Не удалось очистить Корзину (код HRESULT: 0x{:08X})", hr))
    }
}

fn build_target_specs() -> Vec<TargetSpec> {
    let appdata = env_path("APPDATA");
    let local = env_path("LOCALAPPDATA");
    let mut specs = Vec::new();

    // 1. Telegram Desktop (media cache only - NEVER touches auth keys in tdata root!)
    let mut tg_paths = Vec::new();
    if let Some(ref ad) = appdata {
        tg_paths.extend(collect_existing_subdirs_matching(
            &ad.join("Telegram Desktop").join("tdata").join("user_data"),
            &["cache", "media_cache"],
        ));
    }
    if let Some(ref ld) = local {
        if let Ok(pkgs) = fs::read_dir(ld.join("Packages")) {
            for entry in pkgs.flatten() {
                let name = entry.file_name().to_string_lossy().to_string();
                if name.starts_with("TelegramMessengerLLP") {
                    tg_paths.extend(collect_existing_subdirs_matching(
                        &entry
                            .path()
                            .join("LocalCache")
                            .join("Roaming")
                            .join("Telegram Desktop")
                            .join("tdata")
                            .join("user_data"),
                        &["cache", "media_cache"],
                    ));
                }
            }
        }
    }
    specs.push(TargetSpec {
        id: "telegram_cache",
        name: "Telegram Desktop (медиа-кэш)",
        category: CleanCategory::Messengers,
        description: "Кэшированные видео, кружочки, фото и стикеры из чатов.",
        safety_note: "100% безопасно: сессия входа, переписки и файлы в Загрузках не трогаются.",
        safety_level: SafetyLevel::Safe,
        default_checked: true,
        paths: tg_paths,
    });

    // 2. Discord
    let mut discord_paths = Vec::new();
    if let Some(ref ad) = appdata {
        for variant in ["discord", "discordptb", "discordcanary"] {
            discord_paths.extend(collect_existing_subdirs_matching(
                &ad.join(variant),
                &["Cache", "Code Cache", "GPUCache", "DawnCache", "DawnGraphiteCache", "DawnWebGPUCache"],
            ));
        }
    }
    specs.push(TargetSpec {
        id: "discord_cache",
        name: "Discord (кэш и гифки)",
        category: CleanCategory::Messengers,
        description: "Временный кэш картинок, видео, стикеров и GPU-шейдеров Discord.",
        safety_note: "100% безопасно: авторизация и настройки сохраняются.",
        safety_level: SafetyLevel::Safe,
        default_checked: true,
        paths: discord_paths,
    });

    // 3. Google Chrome
    let mut chrome_paths = Vec::new();
    if let Some(ref ld) = local {
        chrome_paths.extend(collect_profile_caches(
            &ld.join("Google").join("Chrome").join("User Data"),
            &["Cache", "Code Cache", "GPUCache", "Service Worker\\CacheStorage"],
        ));
    }
    specs.push(TargetSpec {
        id: "chrome_cache",
        name: "Google Chrome",
        category: CleanCategory::Browsers,
        description: "Веб-кэш страниц, скриптов и изображений во всех профилях Chrome.",
        safety_note: "100% безопасно: пароли, закладки, куки и история НЕ удаляются.",
        safety_level: SafetyLevel::Safe,
        default_checked: true,
        paths: chrome_paths,
    });

    // 4. Microsoft Edge
    let mut edge_paths = Vec::new();
    if let Some(ref ld) = local {
        edge_paths.extend(collect_profile_caches(
            &ld.join("Microsoft").join("Edge").join("User Data"),
            &["Cache", "Code Cache", "GPUCache", "Service Worker\\CacheStorage"],
        ));
    }
    specs.push(TargetSpec {
        id: "edge_cache",
        name: "Microsoft Edge",
        category: CleanCategory::Browsers,
        description: "Кэш сайтов и GPU-кэш браузера Edge.",
        safety_note: "100% безопасно: пароли, вкладки и сессии сохраняются.",
        safety_level: SafetyLevel::Safe,
        default_checked: true,
        paths: edge_paths,
    });

    // 5. Yandex Browser
    let mut yandex_paths = Vec::new();
    if let Some(ref ld) = local {
        yandex_paths.extend(collect_profile_caches(
            &ld.join("Yandex").join("YandexBrowser").join("User Data"),
            &["Cache", "Code Cache", "GPUCache", "Service Worker\\CacheStorage"],
        ));
    }
    specs.push(TargetSpec {
        id: "yandex_cache",
        name: "Яндекс Браузер",
        category: CleanCategory::Browsers,
        description: "Кэш страниц, видео и графики Яндекс Браузера.",
        safety_note: "100% безопасно: закладки, куки и пароли не затрагиваются.",
        safety_level: SafetyLevel::Safe,
        default_checked: true,
        paths: yandex_paths,
    });

    // 6. Firefox
    let mut ff_paths = Vec::new();
    if let Some(ref ld) = local {
        let profs = ld.join("Mozilla").join("Firefox").join("Profiles");
        if let Ok(entries) = fs::read_dir(profs) {
            for e in entries.flatten() {
                let c2 = e.path().join("cache2");
                if c2.exists() {
                    ff_paths.push(c2);
                }
            }
        }
    }
    specs.push(TargetSpec {
        id: "firefox_cache",
        name: "Mozilla Firefox",
        category: CleanCategory::Browsers,
        description: "Файлы кэша cache2 во всех профилях Firefox.",
        safety_note: "100% безопасно: пароли, куки и история не затрагиваются.",
        safety_level: SafetyLevel::Safe,
        default_checked: true,
        paths: ff_paths,
    });

    // 7. Opera / Opera GX / Brave
    let mut other_browser_paths = Vec::new();
    if let Some(ref ad) = appdata {
        other_browser_paths.extend(collect_existing_subdirs_matching(
            &ad.join("Opera Software").join("Opera Stable"),
            &["Cache", "Code Cache", "GPUCache"],
        ));
        other_browser_paths.extend(collect_existing_subdirs_matching(
            &ad.join("Opera Software").join("Opera GX Stable"),
            &["Cache", "Code Cache", "GPUCache"],
        ));
    }
    if let Some(ref ld) = local {
        other_browser_paths.extend(collect_profile_caches(
            &ld.join("BraveSoftware").join("Brave-Browser").join("User Data"),
            &["Cache", "Code Cache", "GPUCache"],
        ));
    }
    specs.push(TargetSpec {
        id: "other_browsers_cache",
        name: "Opera / Opera GX / Brave",
        category: CleanCategory::Browsers,
        description: "Кэш браузеров Opera, Opera GX и Brave.",
        safety_note: "100% безопасно: данные аккаунтов и куки сохраняются.",
        safety_level: SafetyLevel::Safe,
        default_checked: true,
        paths: other_browser_paths,
    });

    // 8. Steam & Epic Games
    let mut steam_paths = Vec::new();
    for base in [
        PathBuf::from(r"C:\Program Files (x86)\Steam"),
        PathBuf::from(r"C:\Program Files\Steam"),
        PathBuf::from(r"D:\Steam"),
    ] {
        steam_paths.extend(collect_existing_subdirs_matching(
            &base,
            &["appcache\\httpcache", "logs", "dumps"],
        ));
    }
    if let Some(ref ld) = local {
        steam_paths.extend(collect_existing_subdirs_matching(
            &ld.join("Steam"),
            &["htmlcache"],
        ));
        steam_paths.extend(collect_existing_subdirs_matching(
            &ld.join("EpicGamesLauncher").join("Saved"),
            &["webcache", "webcache_4147", "webcache_4430", "Logs"],
        ));
    }
    specs.push(TargetSpec {
        id: "gaming_launchers_cache",
        name: "Steam и Epic Games (кэш и логи)",
        category: CleanCategory::Gaming,
        description: "Встроенный веб-кэш магазинов, логи и дампы сбоев лаунчеров.",
        safety_note: "100% безопасно: сами игры, сохранения и логин не удаляются.",
        safety_level: SafetyLevel::Safe,
        default_checked: true,
        paths: steam_paths,
    });

    // 9. NVIDIA / AMD / DirectX Shader Cache
    let mut gpu_paths = Vec::new();
    if let Some(ref ld) = local {
        gpu_paths.extend(collect_existing_subdirs_matching(
            ld,
            &[
                "NVIDIA\\DXCache",
                "NVIDIA\\GLCache",
                "D3DSCache",
                "AMD\\DxCache",
                "AMD\\GLCache",
            ],
        ));
    }
    specs.push(TargetSpec {
        id: "gpu_shader_cache",
        name: "Кэш шейдеров (NVIDIA / AMD / DirectX)",
        category: CleanCategory::Gaming,
        description: "Скомпилированные шейдеры игр. Со временем раздуваются на несколько гигабайт.",
        safety_note: "Умеренно: игры пересоберут нужные шейдеры автоматически при следующем запуске.",
        safety_level: SafetyLevel::Moderate,
        default_checked: false,
        paths: gpu_paths,
    });

    // 10. Adobe Media Cache
    let mut adobe_paths = Vec::new();
    if let Some(ref ad) = appdata {
        adobe_paths.extend(collect_existing_subdirs_matching(
            &ad.join("Adobe").join("Common"),
            &["Media Cache Files", "Media Cache", "Peak Files"],
        ));
    }
    specs.push(TargetSpec {
        id: "adobe_cache",
        name: "Adobe Premiere / After Effects (Media Cache)",
        category: CleanCategory::Developer,
        description: "Кэшированные пики аудио и рендер-фрагменты Adobe.",
        safety_note: "100% безопасно: исходники и проекты .prproj/.aep не затрагиваются.",
        safety_level: SafetyLevel::Safe,
        default_checked: true,
        paths: adobe_paths,
    });

    // 11. npm / pip / Yarn caches
    let mut dev_cache_paths = Vec::new();
    if let Some(ref ld) = local {
        dev_cache_paths.extend(collect_existing_subdirs_matching(
            ld,
            &["npm-cache", "pip\\cache", "Yarn\\Cache"],
        ));
    }
    if let Some(ref ad) = appdata {
        dev_cache_paths.extend(collect_existing_subdirs_matching(ad, &["npm-cache"]));
    }
    specs.push(TargetSpec {
        id: "dev_package_caches",
        name: "Кэш пакетов (npm / pip / Yarn)",
        category: CleanCategory::Developer,
        description: "Локальные архивы скачанных библиотек Node.js и Python.",
        safety_note: "Умеренно: текущие проекты продолжат работать, пакеты перекачаются при новой установке.",
        safety_level: SafetyLevel::Moderate,
        default_checked: false,
        paths: dev_cache_paths,
    });

    // 12. Windows User %TEMP% & CrashDumps
    let mut temp_paths = Vec::new();
    let user_temp = env::temp_dir();
    if user_temp.exists() {
        temp_paths.push(user_temp);
    }
    if let Some(ref ld) = local {
        if ld.join("CrashDumps").exists() {
            temp_paths.push(ld.join("CrashDumps"));
        }
    }
    let win_temp = PathBuf::from(r"C:\Windows\Temp");
    if win_temp.exists() {
        temp_paths.push(win_temp);
    }
    specs.push(TargetSpec {
        id: "windows_temp",
        name: "Временные файлы (%TEMP%) и CrashDumps",
        category: CleanCategory::SystemTemp,
        description: "Оставшиеся установщики, временные файлы программ и дампы вылетов.",
        safety_note: "100% безопасно: файлы, занятые запущенными программами, автоматически пропускаются.",
        safety_level: SafetyLevel::Safe,
        default_checked: true,
        paths: temp_paths,
    });

    // 13. Windows Update Download Cache
    let mut wu_paths = Vec::new();
    let wu_dl = PathBuf::from(r"C:\Windows\SoftwareDistribution\Download");
    if wu_dl.exists() {
        wu_paths.push(wu_dl);
    }
    specs.push(TargetSpec {
        id: "windows_update_cache",
        name: "Кэш загрузок Центра обновлений Windows",
        category: CleanCategory::SystemTemp,
        description: "Старые скачанные пакеты обновлений Windows, которые уже установились.",
        safety_note: "Умеренно: для системной папки может потребоваться запуск от имени администратора.",
        safety_level: SafetyLevel::Moderate,
        default_checked: false,
        paths: wu_paths,
    });

    specs
}

pub fn scan_clean_targets() -> Vec<CleanTarget> {
    let specs = build_target_specs();

    let mut targets: Vec<CleanTarget> = specs
        .into_par_iter()
        .map(|spec| {
            let mut total_size: u64 = 0;
            let mut total_items: u64 = 0;
            let mut path_strings = Vec::new();

            for p in &spec.paths {
                path_strings.push(p.to_string_lossy().to_string());
                let (sz, cnt) = dir_size_fast(p);
                total_size = total_size.saturating_add(sz);
                total_items = total_items.saturating_add(cnt);
            }

            CleanTarget {
                id: spec.id.to_string(),
                name: spec.name.to_string(),
                category: spec.category,
                description: spec.description.to_string(),
                safety_note: spec.safety_note.to_string(),
                safety_level: spec.safety_level,
                paths: path_strings,
                size_bytes: total_size,
                item_count: total_items,
                exists: !spec.paths.is_empty(),
                default_checked: spec.default_checked,
            }
        })
        .collect();

    // Add Windows Recycle Bin via native Win32 API
    let (rb_size, rb_items) = query_recycle_bin();
    targets.push(CleanTarget {
        id: "recycle_bin".to_string(),
        name: "Корзина Windows".to_string(),
        category: CleanCategory::RecycleBin,
        description: "Удалённые файлы, всё ещё занимающие место в Корзине на всех дисках.".to_string(),
        safety_note: "Проверьте, что в Корзине не осталось нужных файлов перед очисткой.".to_string(),
        safety_level: SafetyLevel::Moderate,
        paths: vec!["$Recycle.Bin".to_string()],
        size_bytes: rb_size,
        item_count: rb_items,
        exists: true,
        default_checked: false,
    });

    targets.sort_unstable_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
    targets
}

/// Safely removes contents INSIDE a cache folder while leaving the cache folder itself intact.
fn clear_directory_contents(dir: &Path, result: &mut CleanResult) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };

    for entry in entries.flatten() {
        let p = entry.path();
        let Ok(meta) = fs::symlink_metadata(&p) else {
            continue;
        };

        // Never follow junctions/symlinks
        if meta.file_type().is_symlink() {
            continue;
        }

        if meta.is_dir() {
            let (sz, fc) = dir_size_fast(&p);
            match fs::remove_dir_all(&p) {
                Ok(_) => {
                    result.freed_bytes = result.freed_bytes.saturating_add(sz);
                    result.deleted_items = result.deleted_items.saturating_add(fc.max(1));
                }
                Err(_) => {
                    // Fallback: delete inside subdir file-by-file so unlocked files still free space!
                    clear_directory_contents(&p, result);
                    let _ = fs::remove_dir(&p);
                }
            }
        } else {
            let sz = meta.len();
            match fs::remove_file(&p) {
                Ok(_) => {
                    result.freed_bytes = result.freed_bytes.saturating_add(sz);
                    result.deleted_items += 1;
                }
                Err(_) => {
                    result.skipped_locked += 1;
                }
            }
        }
    }
}

pub fn clean_targets_by_ids(ids: &[String]) -> CleanResult {
    let specs = build_target_specs();
    let mut result = CleanResult {
        freed_bytes: 0,
        deleted_items: 0,
        skipped_locked: 0,
        errors: Vec::new(),
    };

    for id in ids {
        if id == "recycle_bin" {
            let (rb_size, rb_items) = query_recycle_bin();
            if rb_size > 0 || rb_items > 0 {
                match empty_recycle_bin() {
                    Ok(_) => {
                        result.freed_bytes = result.freed_bytes.saturating_add(rb_size);
                        result.deleted_items = result.deleted_items.saturating_add(rb_items.max(1));
                    }
                    Err(e) => result.errors.push(e),
                }
            }
            continue;
        }

        if let Some(spec) = specs.iter().find(|s| s.id == id) {
            for p in &spec.paths {
                if p.exists() {
                    clear_directory_contents(p, &mut result);
                }
            }
        }
    }

    result
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    #[test]
    fn test_clear_directory_contents_preserves_parent_dir() {
        let base = env::temp_dir().join("diskpulse_cleaner_test");
        let _ = fs::remove_dir_all(&base);
        let nested = base.join("sub");
        fs::create_dir_all(&nested).unwrap();

        {
            let mut f1 = fs::File::create(base.join("a.tmp")).unwrap();
            f1.write_all(&[1u8; 1024]).unwrap();
            let mut f2 = fs::File::create(nested.join("b.tmp")).unwrap();
            f2.write_all(&[2u8; 2048]).unwrap();
        }

        let mut res = CleanResult {
            freed_bytes: 0,
            deleted_items: 0,
            skipped_locked: 0,
            errors: Vec::new(),
        };
        clear_directory_contents(&base, &mut res);

        assert!(base.exists(), "Root cache dir itself should remain intact");
        assert_eq!(res.freed_bytes, 3072);
        assert_eq!(res.deleted_items, 2);

        let _ = fs::remove_dir_all(&base);
    }
}
