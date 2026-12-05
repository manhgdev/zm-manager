# Changelog — ZM Manager

Tài liệu này ghi lại lịch sử các thay đổi, tính năng mới và bản sửa lỗi của **MongoDB Manager**, **ZM VPS Manager**, **Desktop (macOS / Windows)** và **Mobile (iOS / Android)**.

## Giao diện Web, Đa nền tảng & Responsive

- **Landing Page & Đa người dùng**: Trang giới thiệu `/landing-page/index.html` hỗ trợ Sáng/Tối, tự động nhận diện ngôn ngữ (`vi`/`en`), tự động scale màn hình 4K (`zm-ui-zoom`) và chuyển tiếp `/login?next=...`. Hỗ trợ 3 vai trò (`admin`, `manager`, `user`), mỗi người dùng có workspace độc lập và kế thừa cấu hình lưu trữ Cloud (MongoDB) khi đăng ký mới; bổ sung nút **Xem thử giao diện (Demo)** và trang **Chính sách bảo mật** `/privacy`.
- **Ứng dụng Desktop (`desktop/`)**: Đóng gói cho macOS (`.app` / `.dmg`) và Windows (`.exe` một file) dùng `pywebview` + FastAPI cục bộ (`ZM_DESKTOP_MODE=1`), hỗ trợ chuyển đổi kết nối tới máy chủ web từ xa, kiểm tra cập nhật qua GitHub Releases, đăng nhập Google OAuth qua trình duyệt hệ thống (`desktop_nonce` + `desktop-poll` + `focus_app()` đưa cửa sổ app lên trước trên cả macOS lẫn Windows) và đồng bộ giao diện `<select>` trên WebKit.
- **Ứng dụng Mobile (`mobile/ios/` & `mobile/android/`)**: Hỗ trợ danh sách hồ sơ máy chủ, khóa sinh trắc học (**Face ID / Mật mã** trên iOS, **Biometric** trên Android), tối ưu cache/pre-warm, xuất `.ipa` (iOS) và `.apk`/`.aab` (Android CH Play), đăng nhập Google OAuth qua `ASWebAuthenticationSession` (iOS) hoặc trình duyệt ngoài (Android) kèm deep link `zmmanager://auth-done` để tự động đóng trình duyệt và quay lại ứng dụng.
- **Responsive Mobile & Tablet**: Thu gọn topbar 1 hàng (`48px`), ẩn tiêu đề lặp, tối ưu lưới thống kê/chẩn đoán (2–3 cột gọn), cho phép xuống dòng hoặc cuộn ngang mượt ở thanh công cụ **SSH Terminal** (kèm bàn phím phụ `#term-keybar` phong cách Termius), **SFTP**, **Software Center**, **Deploy & Web Apps**, và giữ nút hành động trong bảng (`td .actions`, `td .button-row`) trên 1 hàng ngang.
- **Tối ưu hiệu năng & Bảo mật**: Cache tài nguyên tĩnh theo hash `?v=<hash>` (`no-cache` cho JS/CSS, `no-store` cho HTML), GZip, mã hóa Fernet cho `git_token`, `env_content`, `ssh_password`, `db://ssh-keys/<id>`, và cấu hình **Google OAuth 2.0 + Email (SMTP)** gộp chung tại tab **Google & Email** (`#integrations`).

## ZM VPS Manager

- **Deploy & Web Apps (`#deploy`)**: Wizard 3 bước triển khai qua Git Clone/Pull, Upload gói/thư mục (chia chunk 20 MB) hoặc thư mục có sẵn; hỗ trợ 15+ stack/ngôn ngữ (`Node.js/Bun`, `SPA`, `Static`, `Python .venv`, `PHP/Laravel`, `Go`, `Rust`, `Java`, `.NET`, `Ruby`, `Deno`, `Docker`, `Compose`); để trống lệnh cài/build/start và port khi tạo mới (chỉ gợi ý `placeholder` hoặc dùng **Tự nhận diện**); đặt nút **Sửa** – **Xóa** cạnh nhau; dùng `pm2 reload <tên> --update-env` tại chỗ khi tiến trình PM2 đã tồn tại thay cho `pm2 delete` + `pm2 start` để giảm thời gian khởi động lại khi cập nhật; tự quét ứng dụng PM2 (kể cả nhiều tiến trình cùng thư mục như `3000-cron`, `3001-socket`), Docker, Systemd, Nginx đang bật (`sites-enabled` / `conf.d`), bỏ qua `PM2 God Daemon` khi đối chiếu `cwd`/port và bỏ qua bản ghi trùng `(target_dir, port)`.
- **SSH Terminal (`#terminal`) & SFTP (`#sftp`)**: Chia khung nhiều VPS, kéo thả/thay đổi kích thước, Broadcast, lưu template bố cục lên database, chọn theme Termius, giữ trạng thái toàn màn hình qua `sessionStorage`, chẩn đoán lỗi kết nối SSH/SFTP (`diagnose_ssh_error`), và quản lý file 2 khung song song (mở thẳng 1 khung vào thư mục dự án từ Deploy).
- **Nginx, SSL & Firewall**: Quản lý nhiều website độc lập, tự động gia hạn SSL (`Certbot` HTTP-01 / Cloudflare DNS-01), **Copy Nginx & SSL giữa các VPS**, **Reload Nginx** hàng loạt, **Firewall** 2 lớp UFW/`iptables` + Oracle Cloud (tự mở `80, 443/tcp` khi cấu hình Nginx hoặc port app khi bật `open_firewall`), và **Nâng cấp Ubuntu** song song cho nhiều VPS.

## MongoDB Manager

- **Quản trị cụm & Dữ liệu**: Chuyển đường dẫn sang `/mongodb/` song song với `/vps/`, quản lý **Máy chủ** phân trang `25 / 50 / 100`, popup **Gán cụm** hàng loạt, **Chẩn đoán & nâng cấp** 4 thẻ ngang hàng, trình duyệt **Dữ liệu** (`Data Explorer`) và **Backup & restore** có lịch tự động.
