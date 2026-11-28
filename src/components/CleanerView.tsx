import React, { useMemo, useState } from "react";
import {
  RefreshCw,
  ShieldCheck,
  AlertCircle,
  ExternalLink,
  Trash2,
  CheckCircle2,
} from "lucide-react";
import { CleanCategory, CleanResult, CleanTarget } from "../types";
import { formatBytes, formatNumber } from "../utils/format";

interface CleanerViewProps {
  targets: CleanTarget[];
  selectedIds: Set<string>;
  isScanning: boolean;
  isCleaning: boolean;
  lastResult: CleanResult | null;
  onToggleId: (id: string) => void;
  onSelectPreset: (mode: "safe" | "all" | "none") => void;
  onRescan: () => void;
  onCleanSelected: () => Promise<void>;
  onOpenInExplorer: (path: string) => void;
}

const CATEGORY_LABELS: Record<CleanCategory | "all", string> = {
  all: "Все категории",
  messengers: "Мессенджеры",
  browsers: "Браузеры",
  gaming: "Игры и GPU",
  developer: "Дизайн и Dev",
  system_temp: "Система и Temp",
  recycle_bin: "Корзина",
};

function getTargetIconSrc(id: string): string {
  switch (id) {
    case "telegram_cache":
      return "/icons/telegram.svg";
    case "discord_cache":
      return "/icons/discord.svg";
    case "chrome_cache":
      return "/icons/chrome.svg";
    case "edge_cache":
      return "/icons/edge.svg";
    case "yandex_cache":
      return "/icons/yandex.svg";
    case "firefox_cache":
      return "/icons/firefox.svg";
    case "other_browsers_cache":
      return "/icons/opera.svg";
    case "gaming_launchers_cache":
      return "/icons/steam.svg";
    case "gpu_shader_cache":
      return "/icons/nvidia.svg";
    case "adobe_cache":
      return "/icons/adobe.svg";
    case "dev_package_caches":
      return "/icons/npm.svg";
    case "recycle_bin":
      return "/icons/recycle.svg";
    default:
      return "/icons/windows.svg";
  }
}

export const CleanerView: React.FC<CleanerViewProps> = ({
  targets,
  selectedIds,
  isScanning,
  isCleaning,
  lastResult,
  onToggleId,
  onSelectPreset,
  onRescan,
  onCleanSelected,
  onOpenInExplorer,
}) => {
  const [catFilter, setCatFilter] = useState<CleanCategory | "all">("all");
  const [showConfirm, setShowConfirm] = useState(false);

  const visibleTargets = useMemo(() => {
    const base = targets.filter((t) => t.exists || t.size_bytes > 0);
    if (catFilter === "all") return base;
    return base.filter((t) => t.category === catFilter);
  }, [targets, catFilter]);

  const totalReclaimable = useMemo(
    () => targets.reduce((acc, t) => acc + t.size_bytes, 0),
    [targets]
  );

  const selectedBytes = useMemo(
    () =>
      targets
        .filter((t) => selectedIds.has(t.id))
        .reduce((acc, t) => acc + t.size_bytes, 0),
    [targets, selectedIds]
  );

  const handleConfirmClean = async () => {
    setShowConfirm(false);
    await onCleanSelected();
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden px-5 py-4 gap-3.5">
      {/* Clean Matte Summary Header */}
      <div className="win-card p-4 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs text-[#8b949e]">
              <ShieldCheck className="w-4 h-4 text-[#6ee7b7]" />
              <span>Пароли, куки, переписки и личные файлы не затрагиваются</span>
            </div>
            <div className="flex items-baseline gap-3 pt-0.5">
              <span className="text-2xl font-semibold text-white tracking-tight">
                {isScanning ? "Подсчёт кэшей..." : formatBytes(totalReclaimable)}
              </span>
              <span className="text-xs text-[#8b949e]">
                можно освободить • выбрано:{" "}
                <strong className="text-white">{formatBytes(selectedBytes)}</strong>
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isScanning || isCleaning}
              onClick={onRescan}
              className="win-btn h-8 px-3.5 text-xs"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? "animate-spin" : ""}`} />
              <span>Пересканировать</span>
            </button>

            <button
              type="button"
              disabled={isScanning || isCleaning || selectedBytes === 0}
              onClick={() => setShowConfirm(true)}
              className="win-btn-primary h-8 px-4 text-xs"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>
                {isCleaning
                  ? "Очистка..."
                  : `Очистить выбранное (${formatBytes(selectedBytes)})`}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Last Clean Summary */}
      {lastResult && (
        <div className="px-4 py-2.5 rounded-lg bg-[#1d2822] border border-[#2d4437] flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          <div className="flex items-center gap-2 text-[#a7f3d0] font-medium">
            <CheckCircle2 className="w-4 h-4" />
            <span>
              Освобождено {formatBytes(lastResult.freed_bytes)}. Удалено файлов:{" "}
              {formatNumber(lastResult.deleted_items)}
            </span>
          </div>
          {lastResult.skipped_locked > 0 && (
            <span className="text-[11px] text-[#9ca3af]">
              Пропущено занятых открытыми программами: {lastResult.skipped_locked}
            </span>
          )}
        </div>
      )}

      {/* Filter Pills & Presets */}
      <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-1.5">
          {(Object.keys(CATEGORY_LABELS) as Array<CleanCategory | "all">).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setCatFilter(key)}
              className={`h-7 px-3 rounded-md text-[11px] border transition-colors cursor-pointer ${
                catFilter === key
                  ? "bg-[#292b32] text-white border-white/20 font-medium"
                  : "bg-[#1b1c1f] text-[#8b949e] border-white/[0.07] hover:text-white"
              }`}
            >
              {CATEGORY_LABELS[key]}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 text-[11px]">
          <button
            type="button"
            onClick={() => onSelectPreset("safe")}
            className="win-btn h-7 px-2.5"
          >
            Только безопасные
          </button>
          <button
            type="button"
            onClick={() => onSelectPreset("all")}
            className="win-btn h-7 px-2.5"
          >
            Выбрать все
          </button>
          <button
            type="button"
            onClick={() => onSelectPreset("none")}
            className="win-btn h-7 px-2.5"
          >
            Снять все
          </button>
        </div>
      </div>

      {/* Cards Grid */}
      <div className="flex-1 min-h-0 overflow-auto pr-1">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pb-2">
          {visibleTargets.map((t) => {
            const checked = selectedIds.has(t.id);
            const isEmpty = t.size_bytes === 0;

            return (
              <div
                key={t.id}
                onClick={() => !isEmpty && onToggleId(t.id)}
                className={`win-card p-4 transition-colors flex flex-col justify-between gap-3 ${
                  isEmpty
                    ? "opacity-45 cursor-default"
                    : checked
                    ? "border-white/25 bg-[#22242a] cursor-pointer"
                    : "hover:border-white/15 cursor-pointer"
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={isEmpty}
                      onChange={() => {}}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (!isEmpty) onToggleId(t.id);
                      }}
                      className="win-checkbox mt-1"
                    />

                    <img
                      src={getTargetIconSrc(t.id)}
                      alt=""
                      className="w-6 h-6 shrink-0 mt-0.5 object-contain"
                    />

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-white">{t.name}</span>
                        {t.safety_level === "safe" ? (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#1f2923] text-[#86efac]">
                            Безопасно
                          </span>
                        ) : (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#2d261a] text-[#fcd34d]">
                            Умеренно
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#8b949e] mt-1 leading-relaxed">
                        {t.description}
                      </p>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div
                      className={`text-sm font-semibold ${
                        t.size_bytes > 0 ? "text-white" : "text-[#6b7280]"
                      }`}
                    >
                      {formatBytes(t.size_bytes)}
                    </div>
                    <div className="text-[10px] text-[#6b7280]">
                      {formatNumber(t.item_count)} файлов
                    </div>
                  </div>
                </div>

                <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between gap-2 text-[10px]">
                  <span className="text-[#8b949e] truncate">{t.safety_note}</span>

                  {t.paths[0] && t.id !== "recycle_bin" && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenInExplorer(t.paths[0]);
                      }}
                      className="inline-flex items-center gap-1 text-[#8b949e] hover:text-white shrink-0 cursor-pointer px-1.5 py-0.5 rounded hover:bg-white/[0.07]"
                      title={t.paths.join("\n")}
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>Папка</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Confirmation Modal */}
      {showConfirm && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="w-full max-w-md win-card p-5 shadow-lg border border-white/15 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-[#23252a] text-[#e6e8ec] flex items-center justify-center shrink-0">
                <AlertCircle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-white">
                  Подтвердить очистку кэшей?
                </h3>
                <p className="text-xs text-[#9ca3af] mt-1 leading-relaxed">
                  Будет очищено выбранных категорий:{" "}
                  <strong className="text-white">{selectedIds.size}</strong> на сумму{" "}
                  <strong className="text-white">{formatBytes(selectedBytes)}</strong>.
                  Если какие-то программы сейчас открыты, занятые файлы будут безопасно пропущены.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowConfirm(false)}
                className="win-btn h-8 px-4 text-xs"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={handleConfirmClean}
                className="win-btn-primary h-8 px-4 text-xs"
              >
                Очистить сейчас
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
