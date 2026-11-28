import React, { useEffect, useMemo, useRef, useState } from "react";
import { Folder, File } from "lucide-react";
import { FileNodeDto } from "../types";
import { formatBytes, formatNumber, getCategoryColor } from "../utils/format";

interface TreemapProps {
  items: FileNodeDto[];
  totalSize: number;
  onSelectFolder: (path: string) => void;
  onHoverItem?: (item: FileNodeDto | null) => void;
}

interface LayoutRect {
  x: number;
  y: number;
  w: number;
  h: number;
  item: FileNodeDto;
  color: string;
}

function worstAspectRatio(row: number[], shortSide: number): number {
  if (row.length === 0 || shortSide <= 0) return Infinity;
  const sum = row.reduce((a, b) => a + b, 0);
  const maxVal = Math.max(...row);
  const minVal = Math.min(...row);
  if (minVal <= 0) return Infinity;
  const s2 = shortSide * shortSide;
  const sum2 = sum * sum;
  return Math.max((s2 * maxVal) / sum2, sum2 / (s2 * minVal));
}

function squarifyLayout(
  items: FileNodeDto[],
  width: number,
  height: number
): LayoutRect[] {
  const positive = items.filter((it) => it.size > 0);
  if (positive.length === 0 || width <= 4 || height <= 4) return [];

  const totalVal = positive.reduce((s, i) => s + i.size, 0);
  const totalArea = width * height;
  if (totalVal <= 0) return [];

  const nodes = positive.map((item, idx) => ({
    item,
    area: (item.size / totalVal) * totalArea,
    color: getCategoryColor(item.category, idx),
  }));

  const rects: LayoutRect[] = [];
  let rx = 0;
  let ry = 0;
  let rw = width;
  let rh = height;
  let row: typeof nodes = [];

  const layoutRow = (currentRow: typeof nodes) => {
    const rowArea = currentRow.reduce((s, n) => s + n.area, 0);
    if (rw >= rh) {
      const stripW = rh > 0 ? rowArea / rh : 0;
      let curY = ry;
      for (const n of currentRow) {
        const tileH = stripW > 0 ? n.area / stripW : 0;
        rects.push({
          x: rx,
          y: curY,
          w: stripW,
          h: tileH,
          item: n.item,
          color: n.color,
        });
        curY += tileH;
      }
      rx += stripW;
      rw = Math.max(0, rw - stripW);
    } else {
      const stripH = rw > 0 ? rowArea / rw : 0;
      let curX = rx;
      for (const n of currentRow) {
        const tileW = stripH > 0 ? n.area / stripH : 0;
        rects.push({
          x: curX,
          y: ry,
          w: tileW,
          h: stripH,
          item: n.item,
          color: n.color,
        });
        curX += tileW;
      }
      ry += stripH;
      rh = Math.max(0, rh - stripH);
    }
  };

  for (const node of nodes) {
    const shortSide = Math.min(rw, rh);
    if (shortSide <= 0) break;
    const currentAreas = row.map((r) => r.area);
    const nextAreas = [...currentAreas, node.area];
    if (
      row.length === 0 ||
      worstAspectRatio(nextAreas, shortSide) <= worstAspectRatio(currentAreas, shortSide)
    ) {
      row.push(node);
    } else {
      layoutRow(row);
      row = [node];
    }
  }
  if (row.length > 0) {
    layoutRow(row);
  }

  return rects;
}

export const Treemap: React.FC<TreemapProps> = ({
  items,
  totalSize,
  onSelectFolder,
  onHoverItem,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [dims, setDims] = useState({ width: 800, height: 245 });
  const [hovered, setHovered] = useState<LayoutRect | null>(null);
  const [cursorPos, setCursorPos] = useState({ x: 0, y: 0 });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 10 && height > 10) {
          setDims({ width, height });
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const rects = useMemo(
    () => squarifyLayout(items, dims.width, dims.height),
    [items, dims.width, dims.height]
  );

  return (
    <div
      ref={containerRef}
      className="relative w-full h-[245px] bg-[#141517] rounded-lg overflow-hidden border border-white/[0.08]"
      onMouseLeave={() => {
        setHovered(null);
        onHoverItem?.(null);
      }}
      onMouseMove={(e) => {
        const rect = containerRef.current?.getBoundingClientRect();
        if (rect) {
          setCursorPos({
            x: e.clientX - rect.left,
            y: e.clientY - rect.top,
          });
        }
      }}
    >
      {rects.length === 0 ? (
        <div className="w-full h-full flex items-center justify-center text-xs text-[#6b7280]">
          Пустая директория (0 Б)
        </div>
      ) : (
        rects.map((r, idx) => {
          const isClickable = r.item.is_dir && r.item.path !== "";
          const showTitle = r.w > 68 && r.h > 28;
          const showSize = r.w > 72 && r.h > 44;
          const showPct = r.w > 104 && r.h > 64;
          const isHovered = hovered?.item.path === r.item.path && hovered?.item.name === r.item.name;

          return (
            <div
              key={`${r.item.path || r.item.name}-${idx}`}
              onClick={() => {
                if (isClickable) {
                  onSelectFolder(r.item.path);
                }
              }}
              onMouseEnter={() => {
                setHovered(r);
                onHoverItem?.(r.item);
              }}
              style={{
                left: r.x + 1,
                top: r.y + 1,
                width: Math.max(0, r.w - 2),
                height: Math.max(0, r.h - 2),
                backgroundColor: r.color,
              }}
              className={`absolute rounded-[4px] overflow-hidden border transition-colors duration-75 ${
                isClickable ? "cursor-pointer" : "cursor-default"
              } ${isHovered ? "border-white/55 z-10 brightness-110" : "border-black/25"}`}
            >
              <div className="w-full h-full p-1.5 flex flex-col justify-between">
                {showTitle && (
                  <div className="flex items-center gap-1 min-w-0">
                    {r.item.is_dir ? (
                      <Folder className="w-3 h-3 text-white/85 shrink-0" />
                    ) : (
                      <File className="w-3 h-3 text-white/75 shrink-0" />
                    )}
                    <span className="text-[11px] font-medium text-white truncate">
                      {r.item.name}
                    </span>
                  </div>
                )}

                {showSize && (
                  <div className="flex items-baseline justify-between gap-1 text-[10px] text-white/90">
                    <span className="truncate font-medium">{formatBytes(r.item.size)}</span>
                    {showPct && totalSize > 0 && (
                      <span className="text-white/70 shrink-0">
                        {((r.item.size / totalSize) * 100).toFixed(1)}%
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })
      )}

      {/* Clean Matte Tooltip */}
      {hovered && (
        <div
          style={{
            left: Math.min(cursorPos.x + 14, Math.max(10, dims.width - 260)),
            top: Math.min(cursorPos.y + 14, Math.max(10, dims.height - 92)),
          }}
          className="pointer-events-none absolute z-30 w-60 rounded-md bg-[#1e2024] border border-white/15 px-3 py-2 shadow-md text-xs"
        >
          <div className="font-medium text-white truncate">{hovered.item.name}</div>
          <div className="flex items-center justify-between mt-1 text-[11px] text-[#9ca3af]">
            <span className="text-white font-semibold">{formatBytes(hovered.item.size)}</span>
            <span>{hovered.item.percent.toFixed(1)}% от папки</span>
          </div>
          {hovered.item.is_dir && (
            <div className="mt-1 text-[10px] text-[#9ca3af] flex items-center justify-between">
              <span>{formatNumber(hovered.item.file_count)} файлов</span>
              <span className="text-[#c9d1d9]">Клик — открыть</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
