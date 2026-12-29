#!/bin/sh
# 安裝到目前使用者，不需要管理員權限。解除安裝：sh 安裝.sh 移除
set -e
bin="$HOME/.local/bin" apps="$HOME/.local/share/applications" icons="$HOME/.local/share/icons/hicolor/256x256/apps"
if [ "$1" = "移除" ]; then rm -f "$bin/paike" "$apps/paike.desktop" "$icons/paike.png"; echo "已移除程式。課表資料仍保留在 ~/.config/排課系統"; exit 0; fi
cd "$(dirname "$0")"
case "$(uname -m)" in x86_64|amd64) a=x64;; aarch64|arm64) a=arm64;; *) echo "不支援這種處理器：$(uname -m)"; exit 1;; esac
mkdir -p "$bin" "$apps" "$icons"
install -m 755 "paike-$a" "$bin/paike"; install -m 644 icon.png "$icons/paike.png"
cat > "$apps/paike.desktop" <<D
[Desktop Entry]
Type=Application
Name=Course Scheduler
Name[zh_TW]=排課系統
Name[zh_CN]=排课系统
Name[vi]=Hệ thống xếp thời khóa biểu
Name[hi]=समय-सारणी प्रणाली
Exec="$bin/paike"
Icon=paike
Categories=Office;Education;
StartupWMClass=paike
D
echo "安裝完成，請從應用程式選單開啟「排課系統」。"
