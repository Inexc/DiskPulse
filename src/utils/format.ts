import { FileCategory } from "../types";

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 Б";
  const units = ["Б", "КБ", "МБ", "ГБ", "ТБ"];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  const decimals = idx === 0 ? 0 : val >= 100 ? 0 : val >= 10 ? 1 : 2;
  return `${val.toFixed(decimals)} ${units[idx]}`;
}

export function formatNumber(n: number): string {
  return n.toLocaleString("ru-RU");
}

export function formatDurationMs(ms: number): string {
  if (ms < 1000) return `${ms} мс`;
  const sec = ms / 1000;
  if (sec < 60) return `${sec.toFixed(1)} сек`;
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m} мин ${s} сек`;
}

// Calm, matte earth & slate palette (no neon glare)
const FOLDER_PALETTE = [
  "#355c7d",
  "#476c8a",
  "#3d6b66",
  "#54637a",
  "#4c5c75",
  "#3f6a58",
  "#5d6575",
  "#4a616d",
];

export function getCategoryColor(category: FileCategory, index = 0): string {
  switch (category) {
    case "folder":
      return FOLDER_PALETTE[index % FOLDER_PALETTE.length];
    case "video":
      return "#6d597a";
    case "audio":
      return "#925e78";
    case "images":
      return "#3f705d";
    case "archives":
      return "#8d6a3e";
    case "code_dev":
      return "#386b7a";
    case "executables":
      return "#8c4a4a";
    case "documents":
      return "#42638a";
    case "system":
      return "#525866";
    default:
      return "#464a54";
  }
}

export function getCategoryBadgeLabel(category: FileCategory): string {
  switch (category) {
    case "folder":
      return "Папка";
    case "video":
      return "Видео";
    case "audio":
      return "Аудио";
    case "images":
      return "Изображение";
    case "archives":
      return "Архив / Образ";
    case "code_dev":
      return "Код / Сборка";
    case "executables":
      return "Программа";
    case "documents":
      return "Документ";
    case "system":
      return "Система";
    default:
      return "Файл";
  }
}
