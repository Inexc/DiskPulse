export type FileCategory =
  | "folder"
  | "video"
  | "audio"
  | "images"
  | "archives"
  | "code_dev"
  | "executables"
  | "documents"
  | "system"
  | "other";

export interface DiskInfo {
  drive: string;
  label: string;
  fs_type: string;
  drive_type: string;
  total_bytes: number;
  free_bytes: number;
  used_bytes: number;
}

export interface FileNodeDto {
  name: string;
  path: string;
  size: number;
  percent: number;
  is_dir: boolean;
  file_count: number;
  dir_count: number;
  extension: string | null;
  category: FileCategory;
}

export interface BreadcrumbItem {
  name: string;
  path: string;
}

export interface CategoryStat {
  category: FileCategory;
  label: string;
  size_bytes: number;
  file_count: number;
  percent: number;
}

export interface FolderView {
  current_path: string;
  root_path: string;
  total_size: number;
  total_files: number;
  total_dirs: number;
  breadcrumbs: BreadcrumbItem[];
  children: FileNodeDto[];
  treemap_items: FileNodeDto[];
  top_files: FileNodeDto[];
  category_stats: CategoryStat[];
}

export interface ScanProgress {
  root_path: string;
  files_scanned: number;
  dirs_scanned: number;
  bytes_scanned: number;
  current_path: string;
  elapsed_ms: number;
}

export interface ScanCompleted {
  root_path: string;
  total_bytes: number;
  total_files: number;
  total_dirs: number;
  elapsed_ms: number;
  errors_skipped: number;
  cancelled: boolean;
}

export type CleanCategory =
  | "messengers"
  | "browsers"
  | "gaming"
  | "developer"
  | "system_temp"
  | "recycle_bin";

export type SafetyLevel = "safe" | "moderate";

export interface CleanTarget {
  id: string;
  name: string;
  category: CleanCategory;
  description: string;
  safety_note: string;
  safety_level: SafetyLevel;
  paths: string[];
  size_bytes: number;
  item_count: number;
  exists: boolean;
  default_checked: boolean;
}

export interface CleanResult {
  freed_bytes: number;
  deleted_items: number;
  skipped_locked: number;
  errors: string[];
}

export interface DevArtifact {
  name: string;
  kind: string;
  project_name: string;
  path: string;
  size_bytes: number;
  file_count: number;
}

export type AppTab = "analyzer" | "cleaner" | "dev";
