# Hệ thống xếp thời khóa biểu (Course Scheduler)

[繁體中文](README.md) | [简体中文](README.zh-CN.md) | [English](README.en.md) | **Tiếng Việt** | [हिन्दी](README.hi.md)

Công cụ xếp thời khóa biểu cho các khoa đại học. Ứng dụng tự động tránh trùng lịch giữa giảng viên, lớp và phòng học, tính giờ giảng và in thời khóa biểu khổ A4 dọc. Dữ liệu nằm trên máy tính hoặc máy chủ của bạn, không cần cơ sở dữ liệu và không cần chuẩn bị tệp Excel.

## Ảnh màn hình

![Thời khóa biểu](docs/timetable-vi.webp)

| Tổng quan | Giờ giảng (chế độ tối, thanh bên thu gọn) |
|---|---|
| ![Tổng quan](docs/overview-vi.webp) | ![Giờ giảng (chế độ tối, thanh bên thu gọn)](docs/dark-vi.webp) |

Trường, giảng viên và môn học trong ảnh đều là hư cấu.

## Các phiên bản

Tải xuống tại [Releases](https://github.com/Yucheng0208/Course-Scheduler/releases/latest).

| Phiên bản | Tệp | Cách dùng |
|---|---|---|
| Windows 10/11 | `…-Windows-x64.exe` | Chạy trực tiếp, mở cửa sổ riêng bằng Edge có sẵn |
| macOS 13 trở lên | `…-macOS.dmg` | Kéo vào Applications, hỗ trợ chip Intel và Apple |
| Linux | `…-Linux.tar.gz` | Giải nén rồi chạy `sh 安裝.sh`, nên cài sẵn Chrome hoặc Chromium |
| Docker | `…-Docker.tar.gz` | Xem hướng dẫn bên dưới |
| HTML | `Course-Scheduler-….html` | Mở bằng trình duyệt, dữ liệu lưu trong trình duyệt đó |

Ứng dụng chưa được ký số nên Windows và macOS sẽ hiện cảnh báo bảo mật khi mở lần đầu. Với phiên bản HTML, xóa dữ liệu duyệt web cũng sẽ xóa thời khóa biểu, vì vậy hãy thường xuyên xuất bản sao lưu.

### Docker

Giải nén, đổi tên `env.example` thành `.env`, điền mật khẩu rồi chạy:

```sh
docker compose up -d --build
```

Mở http://localhost:8080 và nhập mật khẩu. Nếu chưa đặt mật khẩu, hệ thống sẽ tạo ngẫu nhiên; xem bằng `docker compose logs`. Mặc định chỉ máy này kết nối được. Khi mở cho máy khác, hãy đặt sau reverse proxy có HTTPS.

## Tính năng chính

- Xếp lịch tự động, kéo thả, hoán đổi và khóa tiết học, tự chuyển sang phòng dự phòng khi trùng lịch
- Ghép lớp, đồng giảng dạy, môn tự chọn chung theo khối, lớp cuối tuần, học kỳ đông và hè
- Thời gian có thể hoặc không thể dạy, giờ sinh hoạt lớp và giờ tư vấn, gợi ý giảng viên theo chuyên môn và môn đã dạy
- Quy định giờ giảng và vượt giờ cho giảng viên cơ hữu, thỉnh giảng và hợp đồng dự án, có thể sửa định mức
- Tổng quan, tìm kiếm nhanh (Ctrl/⌘+K), chế độ tối, logo và màu sắc tùy chỉnh
- Tự động sao lưu hằng ngày (bản máy tính và Docker), xuất và nhập Excel
- Ngôn ngữ giao diện: 繁體中文, 简体中文, English, Tiếng Việt, हिन्दी

## Nơi lưu dữ liệu

- Windows: `%AppData%\排課系統`
- macOS: `~/Library/Application Support/排課系統`
- Linux: `~/.config/排課系統`
- Docker: volume `paike-data`

## Tự biên dịch

Trên macOS cần Go 1.27, Node.js, Xcode command line tools và mingw-w64, không cần thư viện bên thứ ba nào khác:

```sh
go test ./...
sh build.sh dist
```

- `web/`: giao diện và lõi xếp lịch, không dùng framework
- `server.go`: dịch vụ cục bộ đọc và ghi thời khóa biểu; `window_*.go`, `window_darwin.m`: cửa sổ trên từng hệ điều hành
- `lang/`: bản dịch, mỗi dòng ứng với cùng dòng trong `zh.txt`; sau khi sửa, chạy `python3 tools/langpack.py`

## Tác giả

[Yu-Cheng Chang](https://github.com/Yucheng0208)

## Giấy phép

Copyright © 2026 Yu-Cheng Chang

Dự án dùng giấy phép [GNU GPL 3.0](LICENSE) hoặc phiên bản mới hơn. Bạn có thể sử dụng, sửa đổi và phân phối. Khi phân phối bản đã sửa đổi, bạn phải công khai mã nguồn theo cùng điều khoản. Chương trình không kèm bất kỳ bảo đảm nào.
