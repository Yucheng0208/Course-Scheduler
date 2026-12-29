# 排課系統 Course Scheduler

**繁體中文** | [简体中文](README.zh-CN.md) | [English](README.en.md) | [Tiếng Việt](README.vi.md) | [हिन्दी](README.hi.md)

大學系所用的排課工具。自動避開老師、班級與教室的衝堂，計算老師鐘點，並列印 A4 直式課表。資料存在自己的電腦或伺服器，不需要資料庫，也不需要準備 Excel。

## 畫面

![課表](docs/timetable-zh-TW.webp)

| 總覽 | 鐘點（深色模式、收折側邊欄） |
|---|---|
| ![總覽](docs/overview-zh-TW.webp) | ![鐘點（深色模式、收折側邊欄）](docs/dark-zh-TW.webp) |

畫面中的學校、老師與課程皆為虛構。

## 版本

請到 [Releases](https://github.com/Yucheng0208/Course-Scheduler/releases/latest) 下載。

| 版本 | 檔案 | 使用方式 |
|---|---|---|
| Windows 10／11 | `…-Windows-x64.exe` | 直接執行，以內建的 Edge 開啟獨立視窗 |
| macOS 13 以上 | `…-macOS.dmg` | 拖到「應用程式」，支援 Intel 與 Apple 晶片 |
| Linux | `…-Linux.tar.gz` | 解壓縮後執行 `sh 安裝.sh`，建議先裝 Chrome 或 Chromium |
| Docker | `…-Docker.tar.gz` | 見下方說明 |
| HTML | `Course-Scheduler-….html` | 用瀏覽器開啟，資料存在該瀏覽器 |

程式沒有購買程式碼簽章，Windows 與 macOS 第一次開啟時會出現安全提醒。HTML 版的資料會隨瀏覽資料一起被清除，請定期匯出備份。

### Docker

解壓縮後把 `env.example` 改名為 `.env` 並填入密碼，再執行：

```sh
docker compose up -d --build
```

開啟 http://localhost:8080 並輸入密碼。沒有設定密碼時會隨機產生，可用 `docker compose logs` 查看。預設只有本機能連；開放給其他電腦時，請放在有 HTTPS 的反向代理後面。

## 主要功能

- 自動排課、手動拖曳、對調與鎖定，衝堂時可自動換備用教室
- 合班、共同授課、年級共同選修、假日班、寒暑修
- 老師可以／不能排課時段、導師與輔導時間、專長與歷年課程建議
- 專任、兼任、專案老師的鐘點與超鐘點規則，標準可以自行修改
- 總覽、快速搜尋（Ctrl／⌘＋K）、深色模式、自訂校徽與配色
- 每日自動備份（桌面版與 Docker），可匯出與匯入 Excel
- 介面語言：繁體中文、简体中文、English、Tiếng Việt、हिन्दी

## 資料位置

- Windows：`%AppData%\排課系統`
- macOS：`~/Library/Application Support/排課系統`
- Linux：`~/.config/排課系統`
- Docker：volume `paike-data`

## 自行建置

在 macOS 上需要 Go 1.27、Node.js、Xcode 命令列工具與 mingw-w64，沒有其他第三方套件：

```sh
go test ./...
sh build.sh dist
```

- `web/`：畫面與排課核心，不使用框架
- `server.go`：讀寫課表的本機服務；`window_*.go`、`window_darwin.m`：各系統的視窗
- `lang/`：翻譯，每行對應 `zh.txt` 的同一行；修改後執行 `python3 tools/langpack.py`

## 作者

[Yu-Cheng Chang](https://github.com/Yucheng0208)

## 授權

Copyright © 2026 Yu-Cheng Chang

本專案採用 [GNU GPL 3.0](LICENSE) 或更新版本。你可以使用、修改與散布；散布修改版時，也必須以相同條款公開原始碼。本程式不提供任何擔保。
