#!/bin/sh
# 在 Mac 上產生所有版本。需要 Go、Xcode 命令列工具、mingw-w64。用法：sh build.sh <輸出資料夾>
set -e
cd "$(dirname "$0")"; out="${1:?請指定輸出資料夾}"; mkdir -p "$out"; out="$(cd "$out" && pwd)"; b=build; rm -rf $b; mkdir -p $b
python3 tools/langpack.py; go run tools/icon.go $b; cp $b/logo.png $b/icon.png web/
F="-trimpath"; L="-s -w"
# HTML
node tools/html.mjs "$out/排課系統.html"
# Windows
x86_64-w64-mingw32-windres -c 65001 -I pkg/win pkg/win/app.rc -O coff -o rsrc_windows_amd64.syso
GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build $F -ldflags "$L -H windowsgui" -o "$out/排課系統.exe" .
# macOS（Intel 與 Apple 晶片）
for a in arm64 amd64; do GOOS=darwin GOARCH=$a CGO_ENABLED=1 CC="clang -arch $([ $a = amd64 ] && echo x86_64 || echo arm64)" MACOSX_DEPLOYMENT_TARGET=13.0 go build $F -ldflags "$L" -o $b/paike-mac-$a .; done
A="$b/dmg/排課系統.app"; mkdir -p "$A/Contents/MacOS" "$A/Contents/Resources"; lipo -create $b/paike-mac-arm64 $b/paike-mac-amd64 -output "$A/Contents/MacOS/paike"
cp pkg/mac/Info.plist "$A/Contents/"; iconutil -c icns $b/app.iconset -o "$A/Contents/Resources/app.icns"
for l in zh-Hant:排課系統 zh-Hans:排课系统 en:"Course Scheduler" vi:"Hệ thống xếp thời khóa biểu" hi:"समय-सारणी प्रणाली"; do d="$A/Contents/Resources/${l%%:*}.lproj"; mkdir -p "$d"; printf 'CFBundleName = "%s";\nCFBundleDisplayName = "%s";\n' "${l#*:}" "${l#*:}" > "$d/InfoPlist.strings"; done
codesign --force --sign - "$A"; ln -s /Applications $b/dmg/Applications
rm -f "$out/排課系統.dmg"; hdiutil create -quiet -volname 排課系統 -srcfolder $b/dmg -fs HFS+ -format UDZO "$out/排課系統.dmg"
# Linux 與 Docker
for a in amd64 arm64; do GOOS=linux GOARCH=$a CGO_ENABLED=0 go build $F -ldflags "$L" -o $b/paike-$a .; done
D=$b/排課系統-Linux; mkdir -p $D; cp $b/paike-amd64 $D/paike-x64; cp $b/paike-arm64 $D/paike-arm64; cp $b/icon.png pkg/linux/安裝.sh $D/; COPYFILE_DISABLE=1 tar --no-xattrs -C $b -czf "$out/排課系統-Linux.tar.gz" 排課系統-Linux
D=$b/排課系統-Docker; mkdir -p $D/data; touch $D/data/.keep; cp $b/paike-amd64 $b/paike-arm64 pkg/docker/* $D/; COPYFILE_DISABLE=1 tar --no-xattrs -C $b -czf "$out/排課系統-Docker.tar.gz" 排課系統-Docker
ls -la "$out"
