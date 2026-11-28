use crate::models::DiskInfo;
use std::ffi::OsString;
use std::os::windows::ffi::OsStringExt;
use windows_sys::Win32::Storage::FileSystem::{
    GetDiskFreeSpaceExW, GetDriveTypeW, GetLogicalDrives, GetVolumeInformationW,
};

// Win32 DriveType constants
const DRIVE_REMOVABLE: u32 = 2;
const DRIVE_FIXED: u32 = 3;
const DRIVE_REMOTE: u32 = 4;
const DRIVE_CDROM: u32 = 5;
const DRIVE_RAMDISK: u32 = 6;

fn to_wide_null(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

fn wide_buf_to_string(buf: &[u16]) -> String {
    let len = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
    OsString::from_wide(&buf[..len])
        .to_string_lossy()
        .trim()
        .to_string()
}

/// Enumerates mounted Windows logical drives with exact capacity, free space, label, and filesystem.
pub fn list_drives() -> Vec<DiskInfo> {
    let mut drives = Vec::new();
    let mask = unsafe { GetLogicalDrives() };

    for bit in 0..26u32 {
        if (mask & (1 << bit)) == 0 {
            continue;
        }
        let letter = (b'A' + bit as u8) as char;
        let root = format!("{}:\\", letter);
        let wide_root = to_wide_null(&root);

        let dtype_code = unsafe { GetDriveTypeW(wide_root.as_ptr()) };
        if dtype_code == DRIVE_CDROM {
            continue;
        }
        let drive_type = match dtype_code {
            DRIVE_FIXED => "Локальный диск",
            DRIVE_REMOVABLE => "Съёмный диск",
            DRIVE_REMOTE => "Сетевой диск",
            DRIVE_RAMDISK => "RAM-диск",
            _ => "Диск",
        }
        .to_string();

        let mut free_avail: u64 = 0;
        let mut total_bytes: u64 = 0;
        let mut total_free: u64 = 0;

        let ok_space = unsafe {
            GetDiskFreeSpaceExW(
                wide_root.as_ptr(),
                &mut free_avail,
                &mut total_bytes,
                &mut total_free,
            )
        };
        if ok_space == 0 || total_bytes == 0 {
            continue;
        }

        let mut vol_name = [0u16; 261];
        let mut fs_name = [0u16; 64];
        let ok_info = unsafe {
            GetVolumeInformationW(
                wide_root.as_ptr(),
                vol_name.as_mut_ptr(),
                vol_name.len() as u32,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                fs_name.as_mut_ptr(),
                fs_name.len() as u32,
            )
        };

        let (label, fs_type) = if ok_info != 0 {
            let lbl = wide_buf_to_string(&vol_name);
            let fs = wide_buf_to_string(&fs_name);
            (
                if lbl.is_empty() {
                    "Локальный диск".to_string()
                } else {
                    lbl
                },
                if fs.is_empty() {
                    "NTFS".to_string()
                } else {
                    fs
                },
            )
        } else {
            ("Локальный диск".to_string(), "NTFS".to_string())
        };

        let used_bytes = total_bytes.saturating_sub(total_free);

        drives.push(DiskInfo {
            drive: root,
            label,
            fs_type,
            drive_type,
            total_bytes,
            free_bytes: total_free,
            used_bytes,
        });
    }

    drives
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_list_drives_finds_system_drive() {
        let drives = list_drives();
        assert!(!drives.is_empty(), "Should detect at least C:\\ on Windows");
        for d in &drives {
            assert!(d.total_bytes > 0);
            assert!(d.used_bytes <= d.total_bytes);
        }
    }
}
