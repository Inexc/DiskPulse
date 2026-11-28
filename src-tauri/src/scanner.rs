use crate::models::{
    BreadcrumbItem, CategoryStat, DevArtifact, FileCategory, FileNodeDto, FolderView, ScanProgress,
};
use rayon::prelude::*;
use std::collections::{BinaryHeap, HashMap};
use std::cmp::Reverse;
use std::fs;
use std::os::windows::fs::MetadataExt;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, RwLock};
use std::time::Instant;

const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x0400;

#[derive(Debug, Clone)]
pub struct RawNode {
    pub name: String,
    pub path: String,
    pub size: u64,
    pub is_dir: bool,
    pub file_count: u64,
    pub dir_count: u64,
    pub extension: Option<String>,
    pub category: FileCategory,
    pub children: Vec<RawNode>,
}

pub struct ScanCounters {
    pub files_scanned: AtomicU64,
    pub dirs_scanned: AtomicU64,
    pub bytes_scanned: AtomicU64,
    pub errors_skipped: AtomicU64,
    pub current_path: Mutex<String>,
}

impl ScanCounters {
    pub fn new() -> Self {
        Self {
            files_scanned: AtomicU64::new(0),
            dirs_scanned: AtomicU64::new(0),
            bytes_scanned: AtomicU64::new(0),
            errors_skipped: AtomicU64::new(0),
            current_path: Mutex::new(String::new()),
        }
    }
}

pub struct ScanEngine {
    pub is_scanning: Arc<AtomicBool>,
    pub cancel_flag: Arc<AtomicBool>,
    pub tree: Arc<RwLock<Option<RawNode>>>,
}

impl ScanEngine {
    pub fn new() -> Self {
        Self {
            is_scanning: Arc::new(AtomicBool::new(false)),
            cancel_flag: Arc::new(AtomicBool::new(false)),
            tree: Arc::new(RwLock::new(None)),
        }
    }

    pub fn request_cancel(&self) {
        self.cancel_flag.store(true, Ordering::SeqCst);
    }
}

fn is_reparse_point(meta: &fs::Metadata) -> bool {
    meta.file_type().is_symlink() || (meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT) != 0
}

pub fn normalize_win_path(p: &str) -> String {
    let mut s = p.trim().replace('/', "\\");
    // Keep "C:\" as "C:\", strip trailing backslash for deeper paths
    if s.len() > 3 && s.ends_with('\\') {
        while s.len() > 3 && s.ends_with('\\') {
            s.pop();
        }
    } else if s.len() == 2 && s.ends_with(':') {
        s.push('\\');
    }
    s
}

fn paths_equal(a: &str, b: &str) -> bool {
    normalize_win_path(a).eq_ignore_ascii_case(&normalize_win_path(b))
}

fn scan_dir_recursive(
    path: &Path,
    counters: &ScanCounters,
    cancel_flag: &AtomicBool,
    depth: usize,
) -> Option<RawNode> {
    if cancel_flag.load(Ordering::Relaxed) {
        return None;
    }

    let entries = match fs::read_dir(path) {
        Ok(rd) => rd,
        Err(_) => {
            counters.errors_skipped.fetch_add(1, Ordering::Relaxed);
            return None;
        }
    };

    let dir_num = counters.dirs_scanned.fetch_add(1, Ordering::Relaxed);
    if dir_num % 128 == 0 {
        if let Ok(mut cp) = counters.current_path.try_lock() {
            *cp = path.to_string_lossy().to_string();
        }
    }

    let mut subdirs: Vec<PathBuf> = Vec::new();
    let mut children: Vec<RawNode> = Vec::new();
    let mut local_size: u64 = 0;
    let mut local_files: u64 = 0;
    let mut local_dirs: u64 = 0;

    for entry_res in entries {
        if cancel_flag.load(Ordering::Relaxed) {
            return None;
        }
        let entry = match entry_res {
            Ok(e) => e,
            Err(_) => {
                counters.errors_skipped.fetch_add(1, Ordering::Relaxed);
                continue;
            }
        };

        let child_path = entry.path();
        let meta = match fs::symlink_metadata(&child_path) {
            Ok(m) => m,
            Err(_) => {
                counters.errors_skipped.fetch_add(1, Ordering::Relaxed);
                continue;
            }
        };

        // Never follow NTFS junctions or symlinks to prevent double-counting or loops
        if is_reparse_point(&meta) {
            continue;
        }

        let name = entry.file_name().to_string_lossy().to_string();

        if meta.is_dir() {
            // Skip Windows protected pseudo-directory if encountered at drive root
            if depth == 0 && name.eq_ignore_ascii_case("System Volume Information") {
                continue;
            }
            subdirs.push(child_path);
        } else {
            let fsize = meta.len();
            local_size = local_size.saturating_add(fsize);
            local_files += 1;

            counters.files_scanned.fetch_add(1, Ordering::Relaxed);
            counters.bytes_scanned.fetch_add(fsize, Ordering::Relaxed);

            let ext = child_path
                .extension()
                .and_then(|e| e.to_str())
                .map(|s| s.to_ascii_lowercase());
            let category = FileCategory::from_extension(ext.as_deref(), false);

            children.push(RawNode {
                name,
                path: child_path.to_string_lossy().to_string(),
                size: fsize,
                is_dir: false,
                file_count: 1,
                dir_count: 0,
                extension: ext,
                category,
                children: Vec::new(),
            });
        }
    }

    // Parallelize directory recursion at upper depths where fan-out pays off
    let dir_nodes: Vec<RawNode> = if depth <= 6 && subdirs.len() > 1 {
        subdirs
            .into_par_iter()
            .filter_map(|sd| scan_dir_recursive(&sd, counters, cancel_flag, depth + 1))
            .collect()
    } else {
        subdirs
            .into_iter()
            .filter_map(|sd| scan_dir_recursive(&sd, counters, cancel_flag, depth + 1))
            .collect()
    };

    for dn in dir_nodes {
        local_size = local_size.saturating_add(dn.size);
        local_files = local_files.saturating_add(dn.file_count);
        local_dirs = local_dirs.saturating_add(dn.dir_count + 1);
        children.push(dn);
    }

    children.sort_unstable_by(|a, b| b.size.cmp(&a.size));

    let path_str = normalize_win_path(&path.to_string_lossy());
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| path_str.clone());

    Some(RawNode {
        name,
        path: path_str,
        size: local_size,
        is_dir: true,
        file_count: local_files,
        dir_count: local_dirs,
        extension: None,
        category: FileCategory::Folder,
        children,
    })
}

pub fn run_scan<F>(
    root_path: &str,
    counters: Arc<ScanCounters>,
    cancel_flag: Arc<AtomicBool>,
    mut on_progress: F,
) -> Option<RawNode>
where
    F: FnMut(ScanProgress) + Send + 'static,
{
    let normalized = normalize_win_path(root_path);
    let path = PathBuf::from(&normalized);
    if !path.exists() {
        return None;
    }

    let started = Instant::now();
    let done_flag = Arc::new(AtomicBool::new(false));
    let done_clone = done_flag.clone();
    let counters_clone = counters.clone();
    let cancel_clone = cancel_flag.clone();
    let root_clone = normalized.clone();

    let reporter = std::thread::spawn(move || {
        while !done_clone.load(Ordering::Relaxed) && !cancel_clone.load(Ordering::Relaxed) {
            std::thread::sleep(std::time::Duration::from_millis(85));
            let cur = counters_clone
                .current_path
                .lock()
                .map(|g| g.clone())
                .unwrap_or_default();
            on_progress(ScanProgress {
                root_path: root_clone.clone(),
                files_scanned: counters_clone.files_scanned.load(Ordering::Relaxed),
                dirs_scanned: counters_clone.dirs_scanned.load(Ordering::Relaxed),
                bytes_scanned: counters_clone.bytes_scanned.load(Ordering::Relaxed),
                current_path: cur,
                elapsed_ms: started.elapsed().as_millis() as u64,
            });
        }
    });

    let result = scan_dir_recursive(&path, &counters, &cancel_flag, 0);
    done_flag.store(true, Ordering::Relaxed);
    let _ = reporter.join();

    if cancel_flag.load(Ordering::Relaxed) {
        None
    } else {
        result
    }
}

fn find_node_with_breadcrumbs<'a>(
    node: &'a RawNode,
    target_path: &str,
    trail: &mut Vec<BreadcrumbItem>,
) -> Option<&'a RawNode> {
    trail.push(BreadcrumbItem {
        name: node.name.clone(),
        path: node.path.clone(),
    });

    if paths_equal(&node.path, target_path) {
        return Some(node);
    }

    let norm_target = normalize_win_path(target_path).to_ascii_lowercase();
    for child in &node.children {
        if child.is_dir {
            let norm_child = normalize_win_path(&child.path).to_ascii_lowercase();
            let prefix = if norm_child.ends_with('\\') {
                norm_child.clone()
            } else {
                format!("{}\\", norm_child)
            };
            if norm_target == norm_child || norm_target.starts_with(&prefix) {
                if let Some(found) = find_node_with_breadcrumbs(child, target_path, trail) {
                    return Some(found);
                }
            }
        }
    }

    trail.pop();
    None
}

#[derive(Eq, PartialEq)]
struct FileEntryWrap {
    size: u64,
    idx: usize,
}

impl Ord for FileEntryWrap {
    fn cmp(&self, other: &Self) -> std::cmp::Ordering {
        self.size.cmp(&other.size)
    }
}

impl PartialOrd for FileEntryWrap {
    fn partial_cmp(&self, other: &Self) -> Option<std::cmp::Ordering> {
        Some(self.cmp(other))
    }
}

fn collect_stats_and_top_files<'a>(
    node: &'a RawNode,
    top_candidates: &mut Vec<&'a RawNode>,
    cat_map: &mut HashMap<&'static str, (FileCategory, u64, u64)>,
) {
    if !node.is_dir {
        top_candidates.push(node);
        let label = node.category.label_ru();
        let entry = cat_map
            .entry(label)
            .or_insert_with(|| (node.category.clone(), 0, 0));
        entry.1 = entry.1.saturating_add(node.size);
        entry.2 += 1;
        return;
    }

    for child in &node.children {
        collect_stats_and_top_files(child, top_candidates, cat_map);
    }
}

fn collect_top_n_files<'a>(node: &'a RawNode, max_n: usize) -> (Vec<&'a RawNode>, Vec<CategoryStat>) {
    let mut all_files: Vec<&'a RawNode> = Vec::new();
    let mut cat_map: HashMap<&'static str, (FileCategory, u64, u64)> = HashMap::new();
    collect_stats_and_top_files(node, &mut all_files, &mut cat_map);

    // Partial sort / min-heap for top_n files without sorting millions of items
    let mut heap: BinaryHeap<Reverse<FileEntryWrap>> = BinaryHeap::with_capacity(max_n + 1);
    for (idx, f) in all_files.iter().enumerate() {
        if heap.len() < max_n {
            heap.push(Reverse(FileEntryWrap { size: f.size, idx }));
        } else if let Some(min_top) = heap.peek() {
            if f.size > min_top.0.size {
                heap.pop();
                heap.push(Reverse(FileEntryWrap { size: f.size, idx }));
            }
        }
    }

    let mut top_indices: Vec<FileEntryWrap> = heap.into_iter().map(|r| r.0).collect();
    top_indices.sort_unstable_by(|a, b| b.size.cmp(&a.size));
    let top_files = top_indices.into_iter().map(|w| all_files[w.idx]).collect();

    let total_sz = node.size.max(1);
    let mut stats: Vec<CategoryStat> = cat_map
        .into_iter()
        .map(|(label, (cat, sz, cnt))| CategoryStat {
            category: cat,
            label: label.to_string(),
            size_bytes: sz,
            file_count: cnt,
            percent: (sz as f64 / total_sz as f64) * 100.0,
        })
        .collect();
    stats.sort_unstable_by(|a, b| b.size_bytes.cmp(&a.size_bytes));

    (top_files, stats)
}

fn to_dto(n: &RawNode, parent_size: u64) -> FileNodeDto {
    let pct = if parent_size > 0 {
        (n.size as f64 / parent_size as f64) * 100.0
    } else {
        0.0
    };
    FileNodeDto {
        name: n.name.clone(),
        path: n.path.clone(),
        size: n.size,
        percent: pct,
        is_dir: n.is_dir,
        file_count: n.file_count,
        dir_count: n.dir_count,
        extension: n.extension.clone(),
        category: n.category.clone(),
    }
}

/// Builds a fast, bounded FolderView for any path inside the scanned tree.
pub fn build_folder_view(root: &RawNode, target_path: Option<&str>) -> FolderView {
    let mut breadcrumbs = Vec::new();
    let target = target_path
        .filter(|p| !p.trim().is_empty())
        .and_then(|p| find_node_with_breadcrumbs(root, p, &mut breadcrumbs))
        .unwrap_or_else(|| {
            breadcrumbs.clear();
            breadcrumbs.push(BreadcrumbItem {
                name: root.name.clone(),
                path: root.path.clone(),
            });
            root
        });

    let parent_size = target.size;
    let children: Vec<FileNodeDto> = target
        .children
        .iter()
        .take(1000)
        .map(|c| to_dto(c, parent_size))
        .collect();

    // Treemap items: top 36 largest items, group tail into "Остальное" if significant
    let mut treemap_items: Vec<FileNodeDto> = Vec::new();
    let max_treemap = 36;
    let mut tail_size: u64 = 0;
    let mut tail_files: u64 = 0;
    let mut tail_dirs: u64 = 0;
    let mut tail_count: usize = 0;

    for (idx, c) in target.children.iter().enumerate() {
        if c.size == 0 {
            continue;
        }
        if idx < max_treemap {
            treemap_items.push(to_dto(c, parent_size));
        } else {
            tail_size = tail_size.saturating_add(c.size);
            tail_files = tail_files.saturating_add(c.file_count);
            tail_dirs = tail_dirs.saturating_add(c.dir_count + if c.is_dir { 1 } else { 0 });
            tail_count += 1;
        }
    }

    if tail_size > 0 && tail_count > 0 {
        treemap_items.push(FileNodeDto {
            name: format!("Прочее ({} шт.)", tail_count),
            path: String::new(),
            size: tail_size,
            percent: if parent_size > 0 {
                (tail_size as f64 / parent_size as f64) * 100.0
            } else {
                0.0
            },
            is_dir: false,
            file_count: tail_files,
            dir_count: tail_dirs,
            extension: None,
            category: FileCategory::Other,
        });
    }

    let (raw_top_files, category_stats) = collect_top_n_files(target, 100);
    let top_files = raw_top_files
        .into_iter()
        .map(|f| to_dto(f, parent_size))
        .collect();

    FolderView {
        current_path: target.path.clone(),
        root_path: root.path.clone(),
        total_size: target.size,
        total_files: target.file_count,
        total_dirs: target.dir_count,
        breadcrumbs,
        children,
        treemap_items,
        top_files,
        category_stats,
    }
}

/// Removes a deleted item from the in-memory tree and adjusts parent sizes/counts immediately.
pub fn remove_node_from_tree(node: &mut RawNode, target_path: &str) -> Option<(u64, u64, u64)> {
    if let Some(pos) = node
        .children
        .iter()
        .position(|c| paths_equal(&c.path, target_path))
    {
        let removed = node.children.remove(pos);
        let removed_dirs = removed.dir_count + if removed.is_dir { 1 } else { 0 };
        node.size = node.size.saturating_sub(removed.size);
        node.file_count = node.file_count.saturating_sub(removed.file_count);
        node.dir_count = node.dir_count.saturating_sub(removed_dirs);
        return Some((removed.size, removed.file_count, removed_dirs));
    }

    let norm_target = normalize_win_path(target_path).to_ascii_lowercase();
    for child in &mut node.children {
        if child.is_dir {
            let norm_child = normalize_win_path(&child.path).to_ascii_lowercase();
            let prefix = if norm_child.ends_with('\\') {
                norm_child.clone()
            } else {
                format!("{}\\", norm_child)
            };
            if norm_target.starts_with(&prefix) {
                if let Some((sz, fc, dc)) = remove_node_from_tree(child, target_path) {
                    node.size = node.size.saturating_sub(sz);
                    node.file_count = node.file_count.saturating_sub(fc);
                    node.dir_count = node.dir_count.saturating_sub(dc);
                    node.children.sort_unstable_by(|a, b| b.size.cmp(&a.size));
                    return Some((sz, fc, dc));
                }
            }
        }
    }

    None
}

/// Computes total size & file count of a directory cleanly (skipping reparse points).
pub fn dir_size_fast(path: &Path) -> (u64, u64) {
    let entries = match fs::read_dir(path) {
        Ok(e) => e,
        Err(_) => return (0, 0),
    };
    let mut total_bytes: u64 = 0;
    let mut total_files: u64 = 0;
    let mut subdirs = Vec::new();

    for entry_res in entries.flatten() {
        let p = entry_res.path();
        let Ok(meta) = fs::symlink_metadata(&p) else {
            continue;
        };
        if is_reparse_point(&meta) {
            continue;
        }
        if meta.is_dir() {
            subdirs.push(p);
        } else {
            total_bytes = total_bytes.saturating_add(meta.len());
            total_files += 1;
        }
    }

    if subdirs.len() > 1 {
        let subs: Vec<(u64, u64)> = subdirs.into_par_iter().map(|d| dir_size_fast(&d)).collect();
        for (b, f) in subs {
            total_bytes = total_bytes.saturating_add(b);
            total_files += f;
        }
    } else {
        for d in subdirs {
            let (b, f) = dir_size_fast(&d);
            total_bytes = total_bytes.saturating_add(b);
            total_files += f;
        }
    }

    (total_bytes, total_files)
}

/// Finds heavy forgotten developer build/dependency folders (`node_modules`, Rust `target`, `.venv`, `.next`, `.gradle`).
pub fn find_dev_artifacts(root: &Path, min_bytes: u64) -> Vec<DevArtifact> {
    let mut found = Vec::new();
    collect_dev_artifacts_recursive(root, 0, min_bytes, &mut found);
    found.sort_unstable_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
    found
}

fn collect_dev_artifacts_recursive(
    dir: &Path,
    depth: usize,
    min_bytes: u64,
    out: &mut Vec<DevArtifact>,
) {
    if depth > 7 {
        return;
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };

    let mut subdirs: Vec<PathBuf> = Vec::new();
    for entry in entries.flatten() {
        let p = entry.path();
        let Ok(meta) = fs::symlink_metadata(&p) else {
            continue;
        };
        if !meta.is_dir() || is_reparse_point(&meta) {
            continue;
        }
        let name = entry.file_name().to_string_lossy().to_string();
        let lower = name.to_ascii_lowercase();

        // Skip OS / system directories
        if matches!(
            lower.as_str(),
            "windows" | "program files" | "program files (x86)" | "programdata" | "$recycle.bin" | ".git"
        ) {
            continue;
        }

        let artifact_kind = if lower == "node_modules" {
            Some("Node.js (node_modules)")
        } else if lower == "target" && dir.join("Cargo.toml").exists() {
            Some("Rust (target)")
        } else if (lower == ".venv" || lower == "venv")
            && (p.join("pyvenv.cfg").exists() || p.join("Scripts").join("python.exe").exists())
        {
            Some("Python (.venv)")
        } else if lower == ".next" && dir.join("package.json").exists() {
            Some("Next.js (.next)")
        } else if lower == ".gradle" {
            Some("Gradle (.gradle)")
        } else {
            None
        };

        if let Some(kind) = artifact_kind {
            let (sz, fc) = dir_size_fast(&p);
            if sz >= min_bytes {
                let project_name = dir
                    .file_name()
                    .map(|n| n.to_string_lossy().to_string())
                    .unwrap_or_else(|| dir.to_string_lossy().to_string());
                out.push(DevArtifact {
                    name,
                    kind: kind.to_string(),
                    project_name,
                    path: p.to_string_lossy().to_string(),
                    size_bytes: sz,
                    file_count: fc,
                });
            }
            // Never recurse inside node_modules / target / .venv
            continue;
        }

        subdirs.push(p);
    }

    if depth <= 3 && subdirs.len() > 1 {
        let nested: Vec<Vec<DevArtifact>> = subdirs
            .into_par_iter()
            .map(|sd| {
                let mut local = Vec::new();
                collect_dev_artifacts_recursive(&sd, depth + 1, min_bytes, &mut local);
                local
            })
            .collect();
        for vec in nested {
            out.extend(vec);
        }
    } else {
        for sd in subdirs {
            collect_dev_artifacts_recursive(&sd, depth + 1, min_bytes, out);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    #[test]
    fn test_scan_and_folder_view_and_remove() {
        let temp_base = std::env::temp_dir().join("diskpulse_test_tree");
        let _ = fs::remove_dir_all(&temp_base);
        let sub_a = temp_base.join("Videos");
        let sub_b = temp_base.join("Docs");
        fs::create_dir_all(&sub_a).unwrap();
        fs::create_dir_all(&sub_b).unwrap();

        {
            let mut f1 = fs::File::create(sub_a.join("clip.mp4")).unwrap();
            f1.write_all(&vec![0u8; 4096]).unwrap();
            let mut f2 = fs::File::create(sub_b.join("notes.txt")).unwrap();
            f2.write_all(&vec![0u8; 512]).unwrap();
        }

        let counters = Arc::new(ScanCounters::new());
        let cancel = Arc::new(AtomicBool::new(false));
        let root = run_scan(&temp_base.to_string_lossy(), counters, cancel, |_| {}).unwrap();

        assert_eq!(root.size, 4608);
        assert_eq!(root.file_count, 2);
        assert_eq!(root.children[0].name, "Videos");

        let view = build_folder_view(&root, Some(&sub_a.to_string_lossy()));
        assert_eq!(view.total_size, 4096);
        assert_eq!(view.breadcrumbs.len(), 2);
        assert_eq!(view.top_files[0].name, "clip.mp4");

        let mut mutable_root = root;
        let removed = remove_node_from_tree(&mut mutable_root, &sub_a.join("clip.mp4").to_string_lossy());
        assert!(removed.is_some());
        assert_eq!(mutable_root.size, 512);
        assert_eq!(mutable_root.file_count, 1);

        let _ = fs::remove_dir_all(&temp_base);
    }
}
