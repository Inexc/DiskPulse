import React, { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Minus, Square, Copy, X } from "lucide-react";

export const TitleBar: React.FC = () => {
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    const win = getCurrentWindow();
    win.isMaximized().then(setIsMaximized).catch(() => {});
    const unlisten = win.onResized(async () => {
      try {
        setIsMaximized(await win.isMaximized());
      } catch {
        // ignore in browser preview
      }
    });
    return () => {
      unlisten.then((fn) => fn()).catch(() => {});
    };
  }, []);

  const handleMinimize = () => getCurrentWindow().minimize().catch(() => {});
  const handleToggleMax = () => getCurrentWindow().toggleMaximize().catch(() => {});
  const handleClose = () => getCurrentWindow().close().catch(() => {});

  return (
    <header
      data-tauri-drag-region
      className="h-9 bg-[#141517] border-b border-white/[0.06] flex items-center justify-between px-3 shrink-0 select-none z-30"
    >
      <div data-tauri-drag-region className="flex items-center gap-2 pointer-events-none">
        <img src="/icons/drive.svg" alt="" className="w-4 h-4 shrink-0" />
        <span className="text-xs font-semibold text-[#e6e8ec]">DiskPulse</span>
        <span className="text-[11px] text-[#7c828d]">• Анализатор диска</span>
      </div>

      <div className="flex items-center h-full -mr-3">
        <button
          type="button"
          onClick={handleMinimize}
          className="w-11 h-full flex items-center justify-center text-[#9ca3af] hover:bg-white/[0.06] hover:text-white transition-colors cursor-pointer"
          title="Свернуть"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={handleToggleMax}
          className="w-11 h-full flex items-center justify-center text-[#9ca3af] hover:bg-white/[0.06] hover:text-white transition-colors cursor-pointer"
          title={isMaximized ? "Восстановить" : "Развернуть"}
        >
          {isMaximized ? <Copy className="w-3 h-3" /> : <Square className="w-3 h-3" />}
        </button>
        <button
          type="button"
          onClick={handleClose}
          className="w-11 h-full flex items-center justify-center text-[#9ca3af] hover:bg-[#c42b1c] hover:text-white transition-colors cursor-pointer"
          title="Закрыть"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  );
};
