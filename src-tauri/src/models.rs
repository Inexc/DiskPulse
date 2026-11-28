use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum FileCategory {
    Folder,
    Video,
    Audio,
    Images,
    Archives,
    CodeDev,
    Executables,
    Documents,
    System,
    Other,
}

impl FileCategory {
    pub fn from_extension(ext: Option<&str>, is_dir: bool) -> Self {
        if is_dir {
            return Self::Folder;
        }
        let Some(e) = ext else {
            return Self::Other;
        };
        match e.to_ascii_lowercase().as_str() {
            "mp4" | "mkv" | "avi" | "mov" | "wmv" | "webm" | "flv" | "m4v" => Self::Video,
            "mp3" | "wav" | "flac" | "aac" | "ogg" | "m4a" | "wma" | "opus" => Self::Audio,
            "png" | "jpg" | "jpeg" | "gif" | "webp" | "bmp" | "svg" | "ico" | "raw" | "psd" | "heic" | "tiff" => {
                Self::Images
            }
            "zip" | "rar" | "7z" | "tar" | "gz" | "bz2" | "xz" | "iso" | "cab" | "zst" => Self::Archives,
            "rs" | "ts" | "tsx" | "js" | "jsx" | "py" | "go" | "cpp" | "c" | "h" | "cs" | "java" | "json"
            | "toml" | "yaml" | "yml" | "html" | "css" | "scss" | "sql" | "wasm" | "pdb" | "rlib" | "lib" => {
                Self::CodeDev
            }
            "exe" | "msi" | "dll" | "appx" | "msix" | "bat" | "cmd" | "ps1" | "apk" => Self::Executables,
            "pdf" | "doc" | "docx" | "xls" | "xlsx" | "ppt" | "pptx" | "txt" | "md" | "csv" | "rtf" => {
                Self::Documents
            }
            "sys" | "tmp" | "dmp" | "log" | "evtx" | "dat" | "etl" | "vhdx" | "vmdk" => Self::System,
            _ => Self::Other,
        }
    }

    pub fn label_ru(&self) -> &'static str {
        match self {
            Self::Folder => "Папки",
            Self::Video => "Видео",
            Self::Audio => "Аудио",
            Self::Images => "Изображения",
            Self::Archives => "Архивы и ISO",
            Self::CodeDev => "Код и сборки",
            Self::Executables => "Программы",
            Self::Documents => "Документы",
            Self::System => "Система и логи",
            Self::Other => "Прочее",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiskInfo {
    pub drive: String,
    pub label: String,
    pub fs_type: String,
    pub drive_type: String,
    pub total_bytes: u64,
    pub free_bytes: u64,
    pub used_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FileNodeDto {
    pub name: String,
    pub path: String,
    pub size: u64,
    pub percent: f64,
    pub is_dir: bool,
    pub file_count: u64,
    pub dir_count: u64,
    pub extension: Option<String>,
    pub category: FileCategory,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BreadcrumbItem {
    pub name: String,
    pub path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CategoryStat {
    pub category: FileCategory,
    pub label: String,
    pub size_bytes: u64,
    pub file_count: u64,
    pub percent: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FolderView {
    pub current_path: String,
    pub root_path: String,
    pub total_size: u64,
    pub total_files: u64,
    pub total_dirs: u64,
    pub breadcrumbs: Vec<BreadcrumbItem>,
    pub children: Vec<FileNodeDto>,
    pub treemap_items: Vec<FileNodeDto>,
    pub top_files: Vec<FileNodeDto>,
    pub category_stats: Vec<CategoryStat>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScanProgress {
    pub root_path: String,
    pub files_scanned: u64,
    pub dirs_scanned: u64,
    pub bytes_scanned: u64,
    pub current_path: String,
    pub elapsed_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScanCompleted {
    pub root_path: String,
    pub total_bytes: u64,
    pub total_files: u64,
    pub total_dirs: u64,
    pub elapsed_ms: u64,
    pub errors_skipped: u64,
    pub cancelled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum CleanCategory {
    Messengers,
    Browsers,
    Gaming,
    Developer,
    SystemTemp,
    RecycleBin,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum SafetyLevel {
    Safe,
    Moderate,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CleanTarget {
    pub id: String,
    pub name: String,
    pub category: CleanCategory,
    pub description: String,
    pub safety_note: String,
    pub safety_level: SafetyLevel,
    pub paths: Vec<String>,
    pub size_bytes: u64,
    pub item_count: u64,
    pub exists: bool,
    pub default_checked: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CleanResult {
    pub freed_bytes: u64,
    pub deleted_items: u64,
    pub skipped_locked: u64,
    pub errors: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DevArtifact {
    pub name: String,
    pub kind: String,
    pub project_name: String,
    pub path: String,
    pub size_bytes: u64,
    pub file_count: u64,
}
