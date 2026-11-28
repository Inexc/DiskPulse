import React, { useMemo, useState } from "react";
import {
  File,
  ArrowUp,
  ChevronRight,
  Search,
  Play,
  Square,
  ExternalLink,
  Trash2,
  BarChart3,
  LayoutGrid,
  FileWarning,
  X,
  AlertTriangle,
} from "lucide-react";
import {
  DiskInfo,
  FileNodeDto,
  FolderView,
  ScanCompleted,
  ScanProgress,
} from "../types";
import {
  formatBytes,
  formatDurationMs,
  formatNumber,
  getCategoryBadgeLabel,
  getCategoryColor,
} from "../utils/format";
import { Treemap } from "./Treemap";

interface AnalyzerViewProps {
  drives: DiskInfo[];
  isScanning: boolean;
  progress: ScanProgress | null;
  lastCompleted: ScanCompleted | null;
  folderView: FolderView | null;
  onStartScan: (rootPath: string) => void;
  onCancelScan: () => void;
  onNavigateFolder: (path: string) => void;
  onOpenInExplorer: (path: string) => void;
  onDeleteItem: (item: FileNodeDto) => Promise<void>;
}

type SubView = "explorer" | "top_files" | "categories";

export const AnalyzerView: React.FC<AnalyzerViewProps> = ({
  drives,
  isScanning,
  progress,
  lastCompleted,
  folderView,
  onStartScan,
  onCancelScan,
  onNavigateFolder,
  onOpenInExplorer,
  onDeleteItem,
}) => {
  const [customPath, setCustomPath] = useState("C:\\");
  const [subView, setSubView] = useState<SubView>("explorer");
  const [searchFilter, setSearchFilter] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<FileNodeDto | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filteredChildren = useMemo(() => {
    if (!folderView) return [];
    const q = searchFilter.trim().toLowerCase();
    if (!q) return folderView.children;
    return folderView.children.filter((c) => c.name.toLowerCase().includes(q));
  }, [folderView, searchFilter]);

  const filteredTopFiles = useMemo(() => {
    if (!folderView) return [];
    const q = searchFilter.trim().toLowerCase();
    if (!q) return folderView.top_files;
    return folderView.top_files.filter(
      (f) => f.name.toLowerCase().includes(q) || f.path.toLowerCase().includes(q)
    );
  }, [folderView, searchFilter]);

  const parentPath = useMemo(() => {
    if (!folderView || folderView.breadcrumbs.length <= 1) return null;
    return folderView.breadcrumbs[folderView.breadcrumbs.length - 2].path;
  }, [folderView]);

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      await onDeleteItem(confirmDelete);
    } finally {
      setDeleting(false);
      setConfirmDelete(null);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
      {/* Top Drive Selector & Custom Scan Bar */}
      <div className="px-5 pt-4 pb-3 border-b border-white/[0.06] bg-[#16171a] space-y-3 shrink-0">
        {/* Drive Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {drives.map((d) => {
            const pct = d.total_bytes > 0 ? (d.used_bytes / d.total_bytes) * 100 : 0;
            const isLowSpace = pct > 90;
            const isWarning = pct > 78 && pct <= 90;
            const isActiveDrive =
              folderView?.root_path.toUpperCase().startsWith(d.drive.toUpperCase()) ||
              (isScanning && progress?.root_path.toUpperCase().startsWith(d.drive.toUpperCase()));

            return (
              <button
                key={d.drive}
                type="button"
                disabled={isScanning}
                onClick={() => {
                  setCustomPath(d.drive);
                  onStartScan(d.drive);
                }}
                className={`text-left p-3 rounded-lg border transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                  isActiveDrive
                    ? "bg-[#22252b] border-white/25"
                    : "bg-[#1b1c20] border-white/[0.07] hover:border-white/15 hover:bg-[#202227]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img src="/icons/drive.svg" alt="" className="w-6 h-6 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white truncate">
                        {d.drive} {d.label}
                      </div>
                      <div className="text-[10px] text-[#8b949e] truncate">
                        {d.fs_type} • {d.drive_type}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`text-[10px] font-medium px-1.5 py-0.5 rounded shrink-0 ${
                      isLowSpace
                        ? "bg-[#352023] text-[#fca5a5]"
                        : isWarning
                        ? "bg-[#30291c] text-[#fcd34d]"
                        : "bg-[#23252a] text-[#9ca3af]"
                    }`}
                  >
                    {pct.toFixed(0)}%
                  </span>
                </div>

                {/* Usage Bar */}
                <div className="mt-2.5 h-1.5 w-full rounded-full bg-white/[0.07] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      isLowSpace
                        ? "bg-[#d15252]"
                        : isWarning
                        ? "bg-[#ca8a04]"
                        : "bg-[#3b82f6]"
                    }`}
                    style={{ width: `${Math.min(100, pct)}%` }}
                  />
                </div>

                <div className="mt-1.5 flex items-center justify-between text-[10px] text-[#8b949e]">
                  <span>Занято {formatBytes(d.used_bytes)}</span>
                  <span className="text-[#c9d1d9]">
                    Свободно {formatBytes(d.free_bytes)}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Custom Path Scan Bar */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex-1 min-w-[240px] relative flex items-center">
            <img
              src="/icons/folder.svg"
              alt=""
              className="w-3.5 h-3.5 absolute left-3 pointer-events-none"
            />
            <input
              type="text"
              value={customPath}
              onChange={(e) => setCustomPath(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !isScanning && customPath.trim()) {
                  onStartScan(customPath.trim());
                }
              }}
              placeholder="Путь к диску или папке (например, C:\ или C:\Users)"
              className="w-full h-8 pl-8 pr-3 rounded-md bg-[#111214] border border-white/10 focus:border-white/30 focus:outline-none text-xs text-white placeholder-[#6b7280]"
            />
          </div>

          {!isScanning ? (
            <button
              type="button"
              onClick={() => customPath.trim() && onStartScan(customPath.trim())}
              className="win-btn-primary h-8 px-4 text-xs"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Сканировать</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onCancelScan}
              className="h-8 px-4 rounded-md bg-[#a63232] hover:bg-[#b83b3b] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Square className="w-3 h-3 fill-current" />
              <span>Остановить</span>
            </button>
          )}

          {/* Quick Presets */}
          <div className="flex items-center gap-1.5 text-[11px]">
            <span className="text-[#6b7280]">Быстро:</span>
            {["C:\\", "C:\\Users", "D:\\"].map((p) => (
              <button
                key={p}
                type="button"
                disabled={isScanning}
                onClick={() => {
                  setCustomPath(p);
                  onStartScan(p);
                }}
                className="px-2 py-1 rounded bg-[#222429] hover:bg-[#2a2d34] text-[#c9d1d9] hover:text-white border border-white/[0.06] cursor-pointer transition-colors disabled:opacity-50"
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        {/* Live Scan Progress Bar (flat, calm) */}
        {isScanning && progress && (
          <div className="p-2.5 rounded-md bg-[#1c1e23] border border-white/10 flex flex-col gap-1">
            <div className="flex items-center justify-between text-xs">
              <div className="text-[#e6e8ec] font-medium">
                Сканирование {progress.root_path} — {formatBytes(progress.bytes_scanned)}
              </div>
              <div className="text-[11px] text-[#9ca3af] flex items-center gap-3">
                <span>{formatNumber(progress.files_scanned)} файлов</span>
                <span>{formatNumber(progress.dirs_scanned)} папок</span>
                <span>{formatDurationMs(progress.elapsed_ms)}</span>
              </div>
            </div>
            <div className="text-[10px] text-[#7c828d] truncate">
              {progress.current_path || progress.root_path}
            </div>
          </div>
        )}
      </div>

      {/* Main Content Area */}
      {!folderView ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
          <div className="w-14 h-14 rounded-xl bg-[#1b1c20] border border-white/[0.08] flex items-center justify-center mb-4">
            <img src="/icons/drive.svg" alt="" className="w-8 h-8" />
          </div>
          <h2 className="text-sm font-semibold text-white mb-1.5">
            Выберите диск или папку для анализа
          </h2>
          <p className="text-xs text-[#8b949e] max-w-md leading-relaxed mb-5">
            DiskPulse быстро просканирует каталоги, построит карту занятого места и покажет самые тяжёлые файлы.
          </p>
          {drives.length > 0 && (
            <button
              type="button"
              disabled={isScanning}
              onClick={() => onStartScan(drives[0].drive)}
              className="win-btn-primary h-9 px-5 text-xs"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Просканировать {drives[0].drive}</span>
            </button>
          )}
        </div>
      ) : (
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden px-5 py-3 gap-3">
          {/* Navigation Breadcrumbs + Sub-View Tabs + Filter */}
          <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-x-auto">
              <button
                type="button"
                disabled={!parentPath}
                onClick={() => parentPath && onNavigateFolder(parentPath)}
                className="win-btn h-7 px-2 text-xs shrink-0"
                title="На уровень вверх"
              >
                <ArrowUp className="w-3.5 h-3.5" />
              </button>

              <div className="flex items-center gap-1 text-xs overflow-x-auto py-0.5">
                {folderView.breadcrumbs.map((bc, idx) => {
                  const isLast = idx === folderView.breadcrumbs.length - 1;
                  return (
                    <React.Fragment key={bc.path}>
                      {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-[#6b7280] shrink-0" />}
                      <button
                        type="button"
                        onClick={() => onNavigateFolder(bc.path)}
                        className={`px-2 py-0.5 rounded transition-colors shrink-0 cursor-pointer ${
                          isLast
                            ? "bg-[#262930] text-white font-medium border border-white/15"
                            : "text-[#8b949e] hover:text-white hover:bg-white/[0.05]"
                        }`}
                      >
                        {bc.name}
                      </button>
                    </React.Fragment>
                  );
                })}
              </div>

              <span className="ml-2 text-[11px] text-[#8b949e] shrink-0">
                ({formatBytes(folderView.total_size)} • {formatNumber(folderView.total_files)} файлов)
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {/* Live Search */}
              <div className="relative flex items-center w-44">
                <Search className="w-3.5 h-3.5 text-[#6b7280] absolute left-2.5 pointer-events-none" />
                <input
                  type="text"
                  value={searchFilter}
                  onChange={(e) => setSearchFilter(e.target.value)}
                  placeholder="Поиск в папке..."
                  className="w-full h-7 pl-8 pr-6 rounded-md bg-[#1b1c1f] border border-white/10 text-[11px] text-white focus:border-white/30 focus:outline-none"
                />
                {searchFilter && (
                  <button
                    type="button"
                    onClick={() => setSearchFilter("")}
                    className="absolute right-1.5 text-[#6b7280] hover:text-white cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              {/* Sub-view Switcher */}
              <div className="flex items-center p-0.5 rounded-md bg-[#1b1c1f] border border-white/[0.08] text-[11px]">
                <button
                  type="button"
                  onClick={() => setSubView("explorer")}
                  className={`px-2.5 py-1 rounded flex items-center gap-1.5 cursor-pointer transition-colors ${
                    subView === "explorer"
                      ? "bg-[#292b32] text-white font-medium"
                      : "text-[#8b949e] hover:text-white"
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>Карта и папки</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSubView("top_files")}
                  className={`px-2.5 py-1 rounded flex items-center gap-1.5 cursor-pointer transition-colors ${
                    subView === "top_files"
                      ? "bg-[#292b32] text-white font-medium"
                      : "text-[#8b949e] hover:text-white"
                  }`}
                >
                  <FileWarning className="w-3.5 h-3.5" />
                  <span>Топ-100 гигантов</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSubView("categories")}
                  className={`px-2.5 py-1 rounded flex items-center gap-1.5 cursor-pointer transition-colors ${
                    subView === "categories"
                      ? "bg-[#292b32] text-white font-medium"
                      : "text-[#8b949e] hover:text-white"
                  }`}
                >
                  <BarChart3 className="w-3.5 h-3.5" />
                  <span>Типы файлов</span>
                </button>
              </div>
            </div>
          </div>

          {/* Sub-view 1: Treemap + Folder Table */}
          {subView === "explorer" && (
            <>
              <div className="shrink-0">
                <Treemap
                  items={folderView.treemap_items}
                  totalSize={folderView.total_size}
                  onSelectFolder={(path) => {
                    setSearchFilter("");
                    onNavigateFolder(path);
                  }}
                />
              </div>

              <div className="flex-1 min-h-0 win-card overflow-hidden flex flex-col">
                <div className="overflow-auto flex-1">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 bg-[#1e2024] border-b border-white/[0.08] text-[11px] text-[#8b949e] z-10">
                      <tr>
                        <th className="py-2 px-3 font-medium">Имя</th>
                        <th className="py-2 px-3 font-medium w-48">Размер и доля</th>
                        <th className="py-2 px-3 font-medium w-28 text-right">Файлов</th>
                        <th className="py-2 px-3 font-medium w-32">Тип</th>
                        <th className="py-2 px-3 font-medium w-24 text-right">Действия</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.04]">
                      {filteredChildren.map((item) => (
                        <tr
                          key={item.path}
                          onDoubleClick={() => {
                            if (item.is_dir) {
                              setSearchFilter("");
                              onNavigateFolder(item.path);
                            }
                          }}
                          className="hover:bg-white/[0.04] transition-colors group"
                        >
                          <td className="py-1.5 px-3">
                            <div
                              onClick={() => {
                                if (item.is_dir) {
                                  setSearchFilter("");
                                  onNavigateFolder(item.path);
                                }
                              }}
                              className={`flex items-center gap-2 min-w-0 ${
                                item.is_dir ? "cursor-pointer hover:underline" : ""
                              }`}
                            >
                              {item.is_dir ? (
                                <img
                                  src="/icons/folder.svg"
                                  alt=""
                                  className="w-4 h-4 shrink-0"
                                />
                              ) : (
                                <File
                                  className="w-4 h-4 shrink-0"
                                  style={{ color: getCategoryColor(item.category) }}
                                />
                              )}
                              <span className="truncate font-medium text-[#e6e8ec]">
                                {item.name}
                              </span>
                            </div>
                          </td>

                          <td className="py-1.5 px-3">
                            <div className="flex items-center gap-2">
                              <span className="w-16 font-semibold text-white shrink-0">
                                {formatBytes(item.size)}
                              </span>
                              <div className="flex-1 h-1.5 rounded-full bg-white/[0.07] overflow-hidden">
                                <div
                                  className="h-full rounded-full"
                                  style={{
                                    width: `${Math.max(1.5, Math.min(100, item.percent))}%`,
                                    backgroundColor: getCategoryColor(item.category),
                                  }}
                                />
                              </div>
                              <span className="w-10 text-right text-[10px] text-[#8b949e] shrink-0">
                                {item.percent.toFixed(1)}%
                              </span>
                            </div>
                          </td>

                          <td className="py-1.5 px-3 text-right text-[#8b949e]">
                            {item.is_dir ? formatNumber(item.file_count) : "1"}
                          </td>

                          <td className="py-1.5 px-3 text-[11px] text-[#8b949e]">
                            {item.is_dir
                              ? "Папка"
                              : item.extension
                              ? `.${item.extension.toUpperCase()}`
                              : getCategoryBadgeLabel(item.category)}
                          </td>

                          <td className="py-1.5 px-3 text-right">
                            <div className="inline-flex items-center gap-1 opacity-75 group-hover:opacity-100">
                              <button
                                type="button"
                                onClick={() => onOpenInExplorer(item.path)}
                                className="p-1 rounded hover:bg-white/10 text-[#8b949e] hover:text-white cursor-pointer"
                                title="Открыть в Проводнике"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDelete(item)}
                                className="p-1 rounded hover:bg-[#3a2024] text-[#8b949e] hover:text-[#fca5a5] cursor-pointer"
                                title="Удалить навсегда"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                      {filteredChildren.length === 0 && (
                        <tr>
                          <td colSpan={5} className="py-10 text-center text-[#6b7280]">
                            В этой папке нет подходящих элементов
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {/* Sub-view 2: Top 100 Largest Files */}
          {subView === "top_files" && (
            <div className="flex-1 min-h-0 win-card overflow-hidden flex flex-col">
              <div className="px-4 py-2.5 border-b border-white/[0.06] bg-[#1e2024] text-xs text-[#8b949e] flex items-center justify-between">
                <span>
                  Самые тяжёлые файлы внутри{" "}
                  <strong className="text-white">{folderView.current_path}</strong>
                </span>
                <span>Показано: {filteredTopFiles.length}</span>
              </div>
              <div className="overflow-auto flex-1">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-[#1e2024] border-b border-white/[0.08] text-[11px] text-[#8b949e]">
                    <tr>
                      <th className="py-2 px-3 font-medium w-10">#</th>
                      <th className="py-2 px-3 font-medium">Файл и путь</th>
                      <th className="py-2 px-3 font-medium w-32">Категория</th>
                      <th className="py-2 px-3 font-medium w-28 text-right">Размер</th>
                      <th className="py-2 px-3 font-medium w-24 text-right">Действия</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.04]">
                    {filteredTopFiles.map((f, idx) => (
                      <tr key={f.path} className="hover:bg-white/[0.04] transition-colors group">
                        <td className="py-2 px-3 text-[#6b7280]">{idx + 1}</td>
                        <td className="py-2 px-3 max-w-md">
                          <div className="font-medium text-white truncate">{f.name}</div>
                          <div className="text-[10px] text-[#6b7280] truncate">{f.path}</div>
                        </td>
                        <td className="py-2 px-3">
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-medium bg-[#23252a] text-[#d1d5db] border border-white/[0.08]">
                            <span
                              className="w-1.5 h-1.5 rounded-full"
                              style={{ backgroundColor: getCategoryColor(f.category) }}
                            />
                            {getCategoryBadgeLabel(f.category)}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-right font-semibold text-white">
                          {formatBytes(f.size)}
                        </td>
                        <td className="py-2 px-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onOpenInExplorer(f.path)}
                              className="p-1 rounded hover:bg-white/10 text-[#8b949e] hover:text-white cursor-pointer"
                              title="Показать в Проводнике"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDelete(f)}
                              className="p-1 rounded hover:bg-[#3a2024] text-[#8b949e] hover:text-[#fca5a5] cursor-pointer"
                              title="Удалить файл"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Sub-view 3: File Categories Breakdown */}
          {subView === "categories" && (
            <div className="flex-1 min-h-0 win-card p-5 overflow-auto space-y-3">
              <h3 className="text-sm font-semibold text-white mb-2">
                Распределение места по типам файлов ({folderView.current_path})
              </h3>
              {folderView.category_stats.map((st) => (
                <div key={st.label} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-sm"
                        style={{ backgroundColor: getCategoryColor(st.category) }}
                      />
                      <span className="font-medium text-white">{st.label}</span>
                      <span className="text-[11px] text-[#6b7280]">
                        ({formatNumber(st.file_count)} файлов)
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-semibold text-white">{formatBytes(st.size_bytes)}</span>
                      <span className="w-12 text-right text-[#8b949e]">
                        {st.percent.toFixed(1)}%
                      </span>
                    </div>
                  </div>
                  <div className="h-2 w-full rounded-full bg-white/[0.06] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${Math.max(1, Math.min(100, st.percent))}%`,
                        backgroundColor: getCategoryColor(st.category),
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Bottom Summary Bar */}
          {lastCompleted && !lastCompleted.cancelled && (
            <div className="text-[11px] text-[#6b7280] flex items-center justify-between shrink-0 pt-0.5">
              <span>
                Просканировано за {formatDurationMs(lastCompleted.elapsed_ms)} •{" "}
                {formatNumber(lastCompleted.total_files)} файлов в{" "}
                {formatNumber(lastCompleted.total_dirs)} папках
              </span>
              {lastCompleted.errors_skipped > 0 && (
                <span>
                  Защищённых системных папок пропущено: {lastCompleted.errors_skipped}
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="w-full max-w-md win-card p-5 shadow-lg border border-white/15 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-[#352023] text-[#fca5a5] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-white">
                  Удалить {confirmDelete.is_dir ? "папку" : "файл"}?
                </h3>
                <p className="text-xs text-[#9ca3af] mt-1 leading-relaxed">
                  Объект будет удалён с диска безвозвратно. Освободится{" "}
                  <strong className="text-white">{formatBytes(confirmDelete.size)}</strong>.
                </p>
                <div className="mt-2 p-2 rounded bg-[#141517] border border-white/[0.06] text-[11px] text-[#d1d5db] break-all">
                  {confirmDelete.path}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDelete(null)}
                className="win-btn h-8 px-4 text-xs"
              >
                Отмена
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="h-8 px-4 rounded-md bg-[#b83232] hover:bg-[#c83a3a] text-white text-xs font-medium cursor-pointer disabled:opacity-50"
              >
                {deleting ? "Удаление..." : "Удалить"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
