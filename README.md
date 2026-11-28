# DiskPulse

**DiskPulse** — быстрый нативный анализатор занятого пространства на диске и безопасный чистильщик кэшей для Windows. Построен на **Tauri v2**, **Rust** и **React 19**.

> **[Скачать DiskPulse v1.0.0 для Windows x64 (.exe)](https://github.com/Inexc/DiskPulse/releases/latest)**

## Скриншоты

### Анализ диска (Treemap + Проводник)
![Анализ диска DiskPulse](docs/screenshots/analyzer.png)

### Безопасная очистка кэшей
![Очистка кэшей DiskPulse](docs/screenshots/cleaner.jpg)

## Основные возможности

### 1. Анализ диска (Squarified Treemap + Проводник)
- **Win32 API перечисления дисков:** мгновенное определение локальных и съёмных накопителей (`GetLogicalDrives`, `GetDiskFreeSpaceExW`, `GetVolumeInformationW`).
- **Многопоточный сканер на Rust (`rayon`):** быстро обходит сотни тысяч файлов и папок, пропуская NTFS junctions и симлинки (`FILE_ATTRIBUTE_REPARSE_POINT`) во избежание дублирования размера.
- **Интерактивная карта (Squarified Treemap):** наглядно показывает, какие папки и файлы занимают место, с проваливанием внутрь каталогов и хлебными крошками.
- **Топ-100 гигантов и типы файлов:** поиск самых тяжёлых одиночных файлов (`.iso`, `.mkv`, архивы, дампы) и разбивка по категориям.

### 2. Безопасная очистка кэшей
Сканирует и очищает временные файлы популярных приложений, **не затрагивая пароли, куки, историю и переписки**:
- **Мессенджеры:** медиа-кэш Telegram Desktop (`user_data/cache`, `media_cache` без ключей сессии) и Discord.
- **Браузеры:** Google Chrome, Microsoft Edge, Яндекс Браузер, Mozilla Firefox, Opera / Opera GX / Brave (только `Cache`, `Code Cache`, `GPUCache`).
- **Игры и драйверы:** кэш/логи Steam и Epic Games Launcher, кэш шейдеров NVIDIA / AMD / DirectX.
- **Дизайн и Dev:** Adobe Media Cache, кэши `npm` / `pip` / `Yarn`.
- **Система и Корзина:** `%TEMP%`, `CrashDumps`, `C:\Windows\Temp`, кэш обновлений Windows и Корзина (через Win32 `SHEmptyRecycleBinW`).

### 3. Поиск тяжёлых проектов (Dev)
Быстрый поиск забытых папок сборки и зависимостей тяжелее 10 МБ (`node_modules`, Rust `target`, Python `.venv`, `.next`, `.gradle`) с безопасным удалением без ущерба для исходного кода.

## Стек технологий
- **Backend:** Rust (Edition 2024), Tauri v2, `rayon`, `windows-sys`
- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4

## Сборка из исходников

```bash
npm install
npm run build
npx tauri build --no-bundle
```

Тесты Rust-модулей (`drives`, `scanner`, `cleaner`):

```bash
cargo test --manifest-path src-tauri/Cargo.toml
```
