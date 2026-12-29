# 排课系统 Course Scheduler

[繁體中文](README.md) | **简体中文** | [English](README.en.md) | [Tiếng Việt](README.vi.md) | [हिन्दी](README.hi.md)

面向大学院系的排课工具。自动避开老师、班级与教室的冲突，计算老师课时，并打印 A4 纵向课表。数据保存在自己的电脑或服务器上，不需要数据库，也不需要准备 Excel。

## 界面

![课表](docs/timetable-zh-CN.webp)

| 总览 | 课时（深色模式、收起侧边栏） |
|---|---|
| ![总览](docs/overview-zh-CN.webp) | ![课时（深色模式、收起侧边栏）](docs/dark-zh-CN.webp) |

画面中的学校、老师与课程均为虚构。

## 版本

请到 [Releases](https://github.com/Yucheng0208/Course-Scheduler/releases/latest) 下载。

| 版本 | 文件 | 使用方式 |
|---|---|---|
| Windows 10／11 | `…-Windows-x64.exe` | 直接运行，以自带的 Edge 打开独立窗口 |
| macOS 13 以上 | `…-macOS.dmg` | 拖到“应用程序”，支持 Intel 与 Apple 芯片 |
| Linux | `…-Linux.tar.gz` | 解压后运行 `sh 安裝.sh`，建议先安装 Chrome 或 Chromium |
| Docker | `…-Docker.tar.gz` | 见下方说明 |
| HTML | `Course-Scheduler-….html` | 用浏览器打开，数据保存在该浏览器 |

程序没有购买代码签名，Windows 与 macOS 第一次打开时会出现安全提醒。HTML 版的数据会随浏览数据一起被清除，请定期导出备份。

### Docker

解压后把 `env.example` 改名为 `.env` 并填写密码，再运行：

```sh
docker compose up -d --build
```

打开 http://localhost:8080 并输入密码。没有设置密码时会随机生成，可用 `docker compose logs` 查看。默认只有本机能连接；开放给其他电脑时，请放在有 HTTPS 的反向代理后面。

## 主要功能

- 自动排课、手动拖动、对调与锁定，冲突时可自动换备用教室
- 合班、共同授课、年级共同选修、周末班、寒暑修
- 老师可以／不能排课的时段、班主任与辅导时间、专长与历年课程建议
- 专职、兼职、项目制老师的课时与超课时规则，标准可以自行修改
- 总览、快速搜索（Ctrl／⌘＋K）、深色模式、自定义校徽与配色
- 每日自动备份（桌面版与 Docker），可导出与导入 Excel
- 界面语言：繁體中文、简体中文、English、Tiếng Việt、हिन्दी

## 数据位置

- Windows：`%AppData%\排課系統`
- macOS：`~/Library/Application Support/排課系統`
- Linux：`~/.config/排課系統`
- Docker：volume `paike-data`

## 自行构建

在 macOS 上需要 Go 1.27、Node.js、Xcode 命令行工具与 mingw-w64，没有其他第三方依赖：

```sh
go test ./...
sh build.sh dist
```

- `web/`：界面与排课核心，不使用框架
- `server.go`：读写课表的本机服务；`window_*.go`、`window_darwin.m`：各系统的窗口
- `lang/`：翻译，每行对应 `zh.txt` 的同一行；修改后运行 `python3 tools/langpack.py`

## 作者

[Yu-Cheng Chang](https://github.com/Yucheng0208)

## 许可证

Copyright © 2026 Yu-Cheng Chang

本项目采用 [GNU GPL 3.0](LICENSE) 或更新版本。你可以使用、修改与分发；分发修改版时，也必须以相同条款公开源代码。本程序不提供任何担保。
