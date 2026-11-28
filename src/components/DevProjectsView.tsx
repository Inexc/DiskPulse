import React, { useMemo, useState } from "react";
import {
  Search,
  ExternalLink,
  Trash2,
  AlertTriangle,
} from "lucide-react";
import { DevArtifact } from "../types";
import { formatBytes, formatNumber } from "../utils/format";

interface DevProjectsViewProps {
  artifacts: DevArtifact[];
  isScanning: boolean;
  onScan: (rootPath: string) => void;
  onOpenInExplorer: (path: string) => void;
  onDeleteArtifact: (artifact: DevArtifact) => Promise<void>;
}

function getArtifactIconSrc(kind: string): string {
  const lower = kind.toLowerCase();
  if (lower.includes("node")) return "/icons/nodejs.svg";
  if (lower.includes("rust")) return "/icons/rust.svg";
  if (lower.includes("python")) return "/icons/python.svg";
  if (lower.includes("next")) return "/icons/nextjs.svg";
  if (lower.includes("gradle")) return "/icons/gradle.svg";
  return "/icons/folder.svg";
}

export const DevProjectsView: React.FC<DevProjectsViewProps> = ({
  artifacts,
  isScanning,
  onScan,
  onOpenInExplorer,
  onDeleteArtifact,
}) => {
  const [rootPath, setRootPath] = useState("C:\\Users");
  const [confirmItem, setConfirmItem] = useState<DevArtifact | null>(null);
  const [deleting, setDeleting] = useState(false);

  const totalSize = useMemo(
    () => artifacts.reduce((acc, a) => acc + a.size_bytes, 0),
    [artifacts]
  );

  const handleConfirmDelete = async () => {
    if (!confirmItem) return;
    setDeleting(true);
    try {
      await onDeleteArtifact(confirmItem);
    } finally {
      setDeleting(false);
      setConfirmItem(null);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden px-5 py-4 gap-3.5">
      <div className="win-card p-4 space-y-3 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-white">
              Поиск тяжёлых папок сборки (node_modules, Rust target, .venv, .next)
            </h2>
            <p className="text-[11px] text-[#8b949e] mt-0.5">
              Находит забытые зависимости старых проектов тяжелее 10 МБ. Исходный код проектов не затрагивается.
            </p>
          </div>
          {artifacts.length > 0 && (
            <div className="text-right">
              <div className="text-lg font-semibold text-white">{formatBytes(totalSize)}</div>
              <div className="text-[10px] text-[#8b949e]">
                Найдено папок: {artifacts.length}
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={rootPath}
            onChange={(e) => setRootPath(e.target.value)}
            placeholder="Папка с проектами (например C:\Users или D:\)"
            className="flex-1 min-w-[220px] h-8 px-3 rounded-md bg-[#111214] border border-white/10 text-xs text-white focus:border-white/30 focus:outline-none"
          />
          <button
            type="button"
            disabled={isScanning || !rootPath.trim()}
            onClick={() => onScan(rootPath.trim())}
            className="win-btn-primary h-8 px-4 text-xs"
          >
            <Search className="w-3.5 h-3.5" />
            <span>{isScanning ? "Поиск..." : "Найти проекты"}</span>
          </button>

          {["C:\\Users", "D:\\", "D:\\GitHub"].map((p) => (
            <button
              key={p}
              type="button"
              disabled={isScanning}
              onClick={() => {
                setRootPath(p);
                onScan(p);
              }}
              className="win-btn h-8 px-2.5 text-[11px]"
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 min-h-0 win-card overflow-hidden flex flex-col">
        <div className="overflow-auto flex-1">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 bg-[#1e2024] border-b border-white/[0.08] text-[11px] text-[#8b949e]">
              <tr>
                <th className="py-2 px-3 font-medium">Проект и путь</th>
                <th className="py-2 px-3 font-medium w-48">Тип артефакта</th>
                <th className="py-2 px-3 font-medium w-28 text-right">Файлов</th>
                <th className="py-2 px-3 font-medium w-28 text-right">Размер</th>
                <th className="py-2 px-3 font-medium w-24 text-right">Действия</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {artifacts.map((art) => (
                <tr key={art.path} className="hover:bg-white/[0.04] transition-colors">
                  <td className="py-2 px-3 max-w-md">
                    <div className="flex items-center gap-2 font-medium text-white">
                      <img
                        src={getArtifactIconSrc(art.kind)}
                        alt=""
                        className="w-4 h-4 shrink-0 object-contain"
                      />
                      <span className="truncate">{art.project_name}</span>
                    </div>
                    <div className="text-[10px] text-[#6b7280] truncate pl-6">{art.path}</div>
                  </td>
                  <td className="py-2 px-3">
                    <span className="px-2 py-0.5 rounded bg-[#23252a] text-[#d1d5db] border border-white/[0.08] text-[10px] font-medium">
                      {art.kind}
                    </span>
                  </td>
                  <td className="py-2 px-3 text-right text-[#8b949e]">
                    {formatNumber(art.file_count)}
                  </td>
                  <td className="py-2 px-3 text-right font-semibold text-white">
                    {formatBytes(art.size_bytes)}
                  </td>
                  <td className="py-2 px-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onOpenInExplorer(art.path)}
                        className="p-1 rounded hover:bg-white/10 text-[#8b949e] hover:text-white cursor-pointer"
                        title="Открыть в Проводнике"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmItem(art)}
                        className="p-1 rounded hover:bg-[#3a2024] text-[#8b949e] hover:text-[#fca5a5] cursor-pointer"
                        title="Удалить папку сборки"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {artifacts.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-[#6b7280]">
                    {isScanning
                      ? "Сканирую директории проектов..."
                      : "Укажите папку с проектами и нажмите «Найти проекты»."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {confirmItem && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="w-full max-w-md win-card p-5 shadow-lg border border-white/15 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-[#352023] text-[#fca5a5] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-white">
                  Удалить {confirmItem.name} проекта «{confirmItem.project_name}»?
                </h3>
                <p className="text-xs text-[#9ca3af] mt-1 leading-relaxed">
                  Исходный код проекта не удалится. Освободится{" "}
                  <strong className="text-white">{formatBytes(confirmItem.size_bytes)}</strong>.
                </p>
                <div className="mt-2 p-2 rounded bg-[#141517] border border-white/[0.06] text-[11px] text-[#d1d5db] break-all">
                  {confirmItem.path}
                </div>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmItem(null)}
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
