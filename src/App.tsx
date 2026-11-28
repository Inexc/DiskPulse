import { useCallback, useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { CheckCircle2, AlertTriangle, Info } from "lucide-react";
import {
  AppTab,
  CleanResult,
  CleanTarget,
  DevArtifact,
  DiskInfo,
  FileNodeDto,
  FolderView,
  ScanCompleted,
  ScanProgress,
} from "./types";
import { formatBytes } from "./utils/format";
import { TitleBar } from "./components/TitleBar";
import { AnalyzerView } from "./components/AnalyzerView";
import { CleanerView } from "./components/CleanerView";
import { DevProjectsView } from "./components/DevProjectsView";

interface ToastMsg {
  id: number;
  text: string;
  type: "success" | "error" | "info";
}

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>("analyzer");
  const [drives, setDrives] = useState<DiskInfo[]>([]);

  // Disk Analyzer State
  const [isScanning, setIsScanning] = useState(false);
  const [progress, setProgress] = useState<ScanProgress | null>(null);
  const [lastCompleted, setLastCompleted] = useState<ScanCompleted | null>(null);
  const [folderView, setFolderView] = useState<FolderView | null>(null);

  // Cache Cleaner State
  const [cleanTargets, setCleanTargets] = useState<CleanTarget[]>([]);
  const [selectedCleanIds, setSelectedCleanIds] = useState<Set<string>>(new Set());
  const [isScanningCaches, setIsScanningCaches] = useState(false);
  const [isCleaningCaches, setIsCleaningCaches] = useState(false);
  const [lastCleanResult, setLastCleanResult] = useState<CleanResult | null>(null);

  // Dev Artifacts State
  const [devArtifacts, setDevArtifacts] = useState<DevArtifact[]>([]);
  const [isScanningDev, setIsScanningDev] = useState(false);

  // Toasts
  const [toasts, setToasts] = useState<ToastMsg[]>([]);

  const showToast = useCallback((text: string, type: ToastMsg["type"] = "info") => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev, { id, text, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

  const loadDrives = useCallback(async () => {
    try {
      const list = await invoke<DiskInfo[]>("get_drives");
      setDrives(list);
    } catch (err) {
      showToast(String(err), "error");
    }
  }, [showToast]);

  const loadCaches = useCallback(async () => {
    setIsScanningCaches(true);
    try {
      const list = await invoke<CleanTarget[]>("scan_caches");
      setCleanTargets(list);
      setSelectedCleanIds(
        new Set(list.filter((t) => t.default_checked && t.size_bytes > 0).map((t) => t.id))
      );
    } catch (err) {
      showToast(String(err), "error");
    } finally {
      setIsScanningCaches(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadDrives();
    loadCaches();

    const unlistenProg = listen<ScanProgress>("scan-progress", (e) => {
      setProgress(e.payload);
    });

    const unlistenDone = listen<ScanCompleted>("scan-completed", async (e) => {
      setIsScanning(false);
      setLastCompleted(e.payload);
      if (e.payload.cancelled) {
        showToast("Сканирование остановлено", "info");
        return;
      }
      try {
        const view = await invoke<FolderView>("get_folder_view", { path: null });
        setFolderView(view);
        showToast(
          `Сканирование завершено: ${formatBytes(e.payload.total_bytes)}`,
          "success"
        );
      } catch (err) {
        showToast(String(err), "error");
      }
    });

    return () => {
      unlistenProg.then((fn) => fn()).catch(() => {});
      unlistenDone.then((fn) => fn()).catch(() => {});
    };
  }, [loadDrives, loadCaches, showToast]);

  const handleStartScan = async (rootPath: string) => {
    setIsScanning(true);
    setProgress({
      root_path: rootPath,
      files_scanned: 0,
      dirs_scanned: 0,
      bytes_scanned: 0,
      current_path: rootPath,
      elapsed_ms: 0,
    });
    try {
      await invoke("start_scan", { rootPath });
    } catch (err) {
      setIsScanning(false);
      showToast(String(err), "error");
    }
  };

  const handleCancelScan = async () => {
    try {
      await invoke("cancel_scan");
    } catch {
      // ignore
    }
  };

  const handleNavigateFolder = async (path: string) => {
    try {
      const view = await invoke<FolderView>("get_folder_view", { path });
      setFolderView(view);
    } catch (err) {
      showToast(String(err), "error");
    }
  };

  const handleOpenInExplorer = async (path: string) => {
    try {
      await invoke("open_in_explorer", { path });
    } catch (err) {
      showToast(String(err), "error");
    }
  };

  const handleDeleteAnalyzerItem = async (item: FileNodeDto) => {
    try {
      const freed = await invoke<number>("delete_fs_item", { path: item.path });
      showToast(`Удалено: ${item.name} (${formatBytes(freed)})`, "success");
      if (folderView) {
        const refreshed = await invoke<FolderView>("get_folder_view", {
          path: folderView.current_path,
        });
        setFolderView(refreshed);
      }
      loadDrives();
    } catch (err) {
      showToast(String(err), "error");
    }
  };

  const handleToggleCleanId = (id: string) => {
    setSelectedCleanIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectCleanPreset = (mode: "safe" | "all" | "none") => {
    if (mode === "none") {
      setSelectedCleanIds(new Set());
      return;
    }
    if (mode === "all") {
      setSelectedCleanIds(
        new Set(cleanTargets.filter((t) => t.size_bytes > 0).map((t) => t.id))
      );
      return;
    }
    setSelectedCleanIds(
      new Set(
        cleanTargets
          .filter((t) => t.safety_level === "safe" && t.size_bytes > 0)
          .map((t) => t.id)
      )
    );
  };

  const handleCleanSelected = async () => {
    const ids = Array.from(selectedCleanIds);
    if (ids.length === 0) return;
    setIsCleaningCaches(true);
    try {
      const res = await invoke<CleanResult>("clean_caches", { ids });
      setLastCleanResult(res);
      showToast(`Очищено ${formatBytes(res.freed_bytes)}`, "success");
      await Promise.all([loadCaches(), loadDrives()]);
    } catch (err) {
      showToast(String(err), "error");
    } finally {
      setIsCleaningCaches(false);
    }
  };

  const handleScanDev = async (rootPath: string) => {
    setIsScanningDev(true);
    try {
      const list = await invoke<DevArtifact[]>("scan_dev_artifacts", { rootPath });
      setDevArtifacts(list);
      showToast(`Найдено артефактов сборки: ${list.length}`, "info");
    } catch (err) {
      showToast(String(err), "error");
    } finally {
      setIsScanningDev(false);
    }
  };

  const handleDeleteDevArtifact = async (art: DevArtifact) => {
    try {
      const freed = await invoke<number>("delete_fs_item", { path: art.path });
      setDevArtifacts((prev) => prev.filter((a) => a.path !== art.path));
      showToast(`Удалено ${art.name} (${formatBytes(freed)})`, "success");
      loadDrives();
    } catch (err) {
      showToast(String(err), "error");
    }
  };

  const reclaimableBytes = useMemo(
    () => cleanTargets.reduce((acc, t) => acc + t.size_bytes, 0),
    [cleanTargets]
  );

  return (
    <div className="h-screen w-screen flex flex-col bg-[#141517] text-[#e6e8ec] overflow-hidden border border-white/[0.08]">
      <TitleBar />

      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left Navigation Rail */}
        <aside className="w-52 bg-[#16171a] border-r border-white/[0.06] p-2.5 flex flex-col justify-between shrink-0">
          <div className="space-y-1">
            <div className="px-2.5 pb-1 text-[10px] font-medium uppercase tracking-wider text-[#6b7280]">
              Разделы
            </div>

            <button
              type="button"
              onClick={() => setActiveTab("analyzer")}
              className={`w-full px-3 py-2 rounded-md text-xs flex items-center justify-between transition-colors cursor-pointer ${
                activeTab === "analyzer"
                  ? "bg-[#25272d] text-white font-medium border border-white/10"
                  : "text-[#8b949e] hover:text-white hover:bg-white/[0.04] border border-transparent"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <img src="/icons/nav_analyzer.svg" alt="" className="w-4 h-4 shrink-0" />
                <span>Анализ диска</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("cleaner")}
              className={`w-full px-3 py-2 rounded-md text-xs flex items-center justify-between transition-colors cursor-pointer ${
                activeTab === "cleaner"
                  ? "bg-[#25272d] text-white font-medium border border-white/10"
                  : "text-[#8b949e] hover:text-white hover:bg-white/[0.04] border border-transparent"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <img src="/icons/nav_cleaner.svg" alt="" className="w-4 h-4 shrink-0" />
                <span>Очистка кэшей</span>
              </span>
              {reclaimableBytes > 0 && (
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#2d3038] text-[#d6d9e0] font-medium">
                  {formatBytes(reclaimableBytes)}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("dev")}
              className={`w-full px-3 py-2 rounded-md text-xs flex items-center justify-between transition-colors cursor-pointer ${
                activeTab === "dev"
                  ? "bg-[#25272d] text-white font-medium border border-white/10"
                  : "text-[#8b949e] hover:text-white hover:bg-white/[0.04] border border-transparent"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <img src="/icons/nav_projects.svg" alt="" className="w-4 h-4 shrink-0" />
                <span>Тяжёлые проекты</span>
              </span>
            </button>
          </div>

          <div className="p-2.5 rounded-md bg-[#1b1c20] border border-white/[0.06] text-[10px] text-[#7c828d] leading-relaxed">
            Файлы системной защиты и переписки не затрагиваются при очистке кэшей.
          </div>
        </aside>

        {/* Active View */}
        <main className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
          {activeTab === "analyzer" && (
            <AnalyzerView
              drives={drives}
              isScanning={isScanning}
              progress={progress}
              lastCompleted={lastCompleted}
              folderView={folderView}
              onStartScan={handleStartScan}
              onCancelScan={handleCancelScan}
              onNavigateFolder={handleNavigateFolder}
              onOpenInExplorer={handleOpenInExplorer}
              onDeleteItem={handleDeleteAnalyzerItem}
            />
          )}

          {activeTab === "cleaner" && (
            <CleanerView
              targets={cleanTargets}
              selectedIds={selectedCleanIds}
              isScanning={isScanningCaches}
              isCleaning={isCleaningCaches}
              lastResult={lastCleanResult}
              onToggleId={handleToggleCleanId}
              onSelectPreset={handleSelectCleanPreset}
              onRescan={loadCaches}
              onCleanSelected={handleCleanSelected}
              onOpenInExplorer={handleOpenInExplorer}
            />
          )}

          {activeTab === "dev" && (
            <DevProjectsView
              artifacts={devArtifacts}
              isScanning={isScanningDev}
              onScan={handleScanDev}
              onOpenInExplorer={handleOpenInExplorer}
              onDeleteArtifact={handleDeleteDevArtifact}
            />
          )}
        </main>
      </div>

      {/* Flat Studio Toasts */}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`px-3.5 py-2.5 rounded-md border shadow-md text-xs flex items-center gap-2 ${
              t.type === "success"
                ? "bg-[#1d2822] border-[#2d4437] text-[#a7f3d0]"
                : t.type === "error"
                ? "bg-[#301e21] border-[#4f2c31] text-[#fca5a5]"
                : "bg-[#22242a] border-white/15 text-[#e6e8ec]"
            }`}
          >
            {t.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : t.type === "error" ? (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            ) : (
              <Info className="w-4 h-4 shrink-0" />
            )}
            <span>{t.text}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
