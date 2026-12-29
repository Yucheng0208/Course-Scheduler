# Course Scheduler

[繁體中文](README.md) | [简体中文](README.zh-CN.md) | **English** | [Tiếng Việt](README.vi.md) | [हिन्दी](README.hi.md)

A timetabling app for university departments. It avoids clashes between teachers, classes and rooms, calculates teaching loads, and prints A4 portrait timetables. Data stays on your own computer or server. You need neither a database nor a prepared Excel file.

## Screenshots

![Timetable](docs/timetable-en.webp)

| Overview | Teaching load (dark mode, collapsed sidebar) |
|---|---|
| ![Overview](docs/overview-en.webp) | ![Teaching load (dark mode, collapsed sidebar)](docs/dark-en.webp) |

The school, teachers and courses shown are fictional.

## Versions

Download from [Releases](https://github.com/Yucheng0208/Course-Scheduler/releases/latest).

| Version | File | How to use it |
|---|---|---|
| Windows 10/11 | `…-Windows-x64.exe` | Run it. It opens its own window using the built-in Edge |
| macOS 13 or later | `…-macOS.dmg` | Drag it to Applications. Supports Intel and Apple silicon |
| Linux | `…-Linux.tar.gz` | Extract it and run `sh 安裝.sh`. Chrome or Chromium is recommended |
| Docker | `…-Docker.tar.gz` | See below |
| HTML | `Course-Scheduler-….html` | Open it in a browser. Data is stored in that browser |

The app is not code-signed, so Windows and macOS show a security warning the first time you open it. In the HTML version, clearing browsing data also deletes your timetables, so export a backup regularly.

### Docker

Extract the archive, rename `env.example` to `.env`, set a password in it, then run:

```sh
docker compose up -d --build
```

Open http://localhost:8080 and enter the password. If you did not set one, a random password is generated; find it with `docker compose logs`. By default only the local machine can connect. To open it to other computers, put it behind a reverse proxy with HTTPS.

## Features

- Auto-scheduling, drag and drop, swapping and locking, with automatic backup rooms on clashes
- Combined classes, co-teaching, grade-wide electives, weekend classes, and winter and summer sessions
- Teacher availability, homeroom time and office hours, and teacher suggestions based on expertise and past courses
- Load and overload rules for full-time, part-time and contract teachers, with editable standards
- Overview, quick search (Ctrl/⌘+K), dark mode, and custom logo and colors
- Automatic daily backups (desktop and Docker), plus Excel export and import
- Interface languages: 繁體中文, 简体中文, English, Tiếng Việt, हिन्दी

## Where data is stored

- Windows: `%AppData%\排課系統`
- macOS: `~/Library/Application Support/排課系統`
- Linux: `~/.config/排課系統`
- Docker: volume `paike-data`

## Building from source

On macOS you need Go 1.27, Node.js, the Xcode command line tools and mingw-w64. There are no other third-party dependencies:

```sh
go test ./...
sh build.sh dist
```

- `web/`: interface and scheduling core, with no framework
- `server.go`: local service that reads and writes timetables; `window_*.go` and `window_darwin.m`: the window on each system
- `lang/`: translations, where each line matches the same line of `zh.txt`; run `python3 tools/langpack.py` after editing

## Author

[Yu-Cheng Chang](https://github.com/Yucheng0208)

## License

Copyright © 2026 Yu-Cheng Chang

Licensed under the [GNU GPL 3.0](LICENSE) or any later version. You may use, modify and distribute it. If you distribute a modified version, you must release its source code under the same terms. This program comes with no warranty.
