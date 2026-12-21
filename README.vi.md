# MongoDB Manager và ZM VPS Manager

[![English](https://img.shields.io/badge/English-Switch%20to%20English-555555?style=for-the-badge)](README.md) [![Tiếng Việt](https://img.shields.io/badge/Ti%E1%BA%BFng%20Vi%E1%BB%87t-%C4%90ang%20xem-da251d?style=for-the-badge)](README.vi.md) [![License: AGPL v3](https://img.shields.io/badge/License-AGPLv3-blue.svg?style=for-the-badge)](LICENSE)

Chạy `bash start-web.sh` để mở **MongoDB Manager** tại [trang chính](http://127.0.0.1:8765/) và **ZM VPS Manager** tại [trang VPS](http://127.0.0.1:8765/vps/). Nhấn **ZM VPS Manager ↗** trên thanh trên cùng để chuyển sang VPS. Nhấn **← MongoDB Manager** để quay về màn hình MongoDB trước đó, trên cả máy tính và điện thoại. Hai giao diện dùng chung tài khoản quản trị, hồ sơ máy và lịch sử tác vụ.

Mở trực tiếp một tab VPS hoặc MongoDB khi chưa đăng nhập sẽ tự động đưa bạn đến **trang giới thiệu** `/landing-page/index.html` (mặc định giao diện Sáng kèm nút chuyển Sáng/Tối, nút cuộn lên đầu trang, tự động zoom màn hình lớn đồng bộ `zm-ui-zoom`, tự nhận diện ngôn ngữ trình duyệt Tiếng Việt/English, ảnh thực tế cả MongoDB & ZM VPS và lightbox phóng to), từ đó chuyển sang `/login` (giữ nguyên đích `?next=...`). Sau khi khởi tạo tài khoản `admin` đầu tiên, hệ thống hỗ trợ **đăng ký & đăng nhập đa người dùng** với 3 vai trò phân quyền: **Admin** (`admin` — quản lý toàn bộ tài khoản, bật/tắt tự đăng ký và chuyển workspace), **Quản trị** (`manager` — quản lý các tài khoản `user` cấp dưới), và **User** (`user` — tự đăng ký trên `/login` hoặc được tạo bởi Admin/Quản trị). Mỗi người dùng sở hữu một **không gian lưu trữ và xử lý riêng** (`manager.sqlite3`, `secret.key`, `storage_config.json`, SSH keys độc lập theo từng workspace). Khi dùng backend **MongoDB**, khóa mã hóa (`_zm_meta.cipher_key`) cùng mật khẩu SSH, tài khoản OCI và các file SSH key/PEM đã nhập (`db://ssh-keys/<id>`) đều được mã hóa Fernet và đồng bộ trực tiếp trong MongoDB để mọi máy chủ mới tự giải mã mà không lưu file key cố định trên ổ đĩa. Admin và Quản trị mặc định làm việc trên workspace riêng của mình và có thể mở workspace của user cấp dưới từ popup **Quản lý người dùng**. Nhấn tên tài khoản trên thanh trên cùng để đổi thông tin cá nhân. Nút **Xem thử giao diện** có ở cả hai ứng dụng và giữ lựa chọn khi chuyển qua lại; toàn bộ danh mục gói (`vps/catalog`), danh mục phát hành (`releases`), cấu hình lưu trữ (`storage/config`) và thao tác nâng cấp/tải lên đều được mô phỏng cục bộ để không phát sinh lỗi `HTTP 401` khi chưa đăng nhập. Trong VPS Manager, chế độ này dùng máy, gói và website mẫu. [Trang giới thiệu Landing Page](previews/vps-manager/landing-page.webp) · [Trang đăng nhập chung](previews/vps-manager/shared-login.webp) · [Quên mật khẩu (User / Admin)](previews/vps-manager/forgot-password-split.webp) · [Quản lý người dùng & phân quyền](previews/mongodb-manager/user-management.webp) · [Chế độ xem thử VPS](previews/vps-manager/account-preview.webp).

- [Tài liệu MongoDB Manager](apps/mongodb_manager/docs/README.md)
- [Tài liệu ZM VPS Manager](apps/vps_manager/docs/README.md)

Trang **Tổng quan VPS** hiển thị tải CPU trung bình trong 1, 5 và 15 phút, RAM đang dùng, dung lượng phân vùng gốc, kernel và thời gian chạy tại lần kiểm tra gần nhất; khung **Lưu lượng mạng · vnStat** tự động cài đặt & bật dịch vụ `vnStat` ngay trên trang khi VPS chưa có, lọc bỏ các card mạng ảo Docker/container (`br-*`, `docker0`, `veth*`, `lo`) để chỉ hiển thị card mạng chính của máy chủ và tự làm mới bản lưu rỗng sau khi vừa khởi tạo. Bên dưới là website theo hạn chứng chỉ, năm tác vụ gần nhất có thể bấm để xem log và phiên bản phần mềm phát hiện trong bộ cài. Bấm **Làm mới** để đọc lại tài nguyên.

Trong **Tổng quan VPS**, nhập **Hostname mới**, bấm **Đổi hostname** và xác nhận tên cũ → tên mới. Manager dùng `hostnamectl`, đồng bộ `/etc/hosts` và ghi `preserve_hostname: true` vào `/etc/cloud/cloud.cfg.d/zz-zm-manager-hostname.cfg`. Khi xác minh thành công, tên mới xuất hiện ngay trên trang. Lịch sử tác vụ ghi tài khoản quản trị, máy đích, tên cũ, tên mới và kết quả. Địa chỉ kết nối SSH và tên hồ sơ VPS được giữ nguyên. [Ảnh xác nhận đổi hostname](previews/vps-manager/hostname-confirm.webp).

![Tổng quan tài nguyên và hoạt động trên Ubuntu ARM64](previews/vps-manager/server-health.webp)

Trong **Nginx & tên miền**, chọn VPS và bấm trực tiếp các nút sửa, nhấp đúp đổi tên file cấu hình và đồng bộ `server_name` bên trong file (tự cập nhật symlink `sites-enabled`, giữ lịch sử thay đổi và tự rollback nếu `nginx -t` lỗi), mở thẳng **SFTP** tại thư mục chứa file cấu hình với đúng file được chọn sẵn, bật, tắt hoặc xóa trên dòng website. Nếu VPS chưa có Nginx, giao diện hiển thị nút **Cài Nginx ngay** hoặc **Mở Software Center →** ngay trên trang. Các nút hiển thị theo trạng thái và cấu hình của site. **Cấp SSL** hỗ trợ Certbot HTTP-01 và Cloudflare DNS-01. [Xem giao diện quản lý tên miền](previews/vps-manager/nginx-direct-actions.webp).

**VPS mới chỉ có SSH key:** chọn **Thêm VPS**, nhập user của image (ví dụ `ubuntu` hoặc `opc`), chọn **SSH key** và đường dẫn private key trên máy chạy Manager. Bấm **Kiểm tra kết nối**, đối chiếu fingerprint với console VPS rồi xác nhận tin cậy. Trong **Tổng quan VPS → Tài khoản & SSH**, đặt mật khẩu Linux cho user đang kết nối. Chỉ đánh dấu tùy chọn SSH bằng mật khẩu khi muốn mở phương thức đăng nhập này. [Ảnh quản lý tài khoản](previews/vps-manager/account-ssh.webp).

**Software Center** gồm 4 tab thống nhất ngay trên thanh công cụ: **Bộ cài của tôi** (10 bộ cài chọn sẵn và mục **Tất cả** đã ẩn các gói phụ thuộc nội bộ), **Dịch vụ** (liệt kê systemd service/timer đang chạy, trạng thái tự khởi động, RAM/PID và cho phép bật/tắt/khởi động lại), **Gói hệ điều hành** (đọc toàn bộ dpkg/RPM) và **Kho phần mềm** (tìm và xem trước kế hoạch cài gói ngoài bộ cài), kèm nút **Bảo trì gói**. Mỗi bộ hiển thị số mục đạt trên tổng số của VPS đang chọn. Dùng bộ lọc để xem phần còn thiếu hoặc chưa xác minh. **Tiếp tục →** kiểm tra trực tiếp các máy đã chọn, hiển thị phụ thuộc rồi đưa các máy cần cài vào hàng đợi. [Ảnh bộ Docker trên Ubuntu](previews/vps-manager/software-my-kits.webp).

**Docker & Compose** quản lý container qua daemon cục bộ của VPS (khi có container đang chạy, tab **Container** tự động đưa lên đầu làm tab mặc định). Tab **Đóng gói & Di chuyển** cho phép quét các app **PM2**, **Docker Compose**, cấu hình **Nginx + SSL** và dữ liệu **MongoDB** (`mongodump --gzip`) trên VPS đang chạy để đóng gói thành 1 file `.tar.gz`, tải về hoặc tải lên 1 lần để tự động cài phần mềm thiếu, khôi phục dữ liệu MongoDB, dựng lại ứng dụng và nạp Nginx/SSL trên bất kỳ VPS mới nào. Tab **Container** hiển thị bảng phân trang (`10 / 25 / 50 / 100`) với tiêu đề và chữ cỡ lớn dễ đọc trên cả desktop lẫn màn hình nhỏ gồm tên, image (cỡ chữ gọn cho hash dài), trạng thái, cổng (tự xuống dòng theo từng port ngăn cách bởi dấu `,`), 200 dòng log gần nhất và các nút có icon Start/Stop/Restart/Log/Sửa (đổi tên)/Xóa theo tông màu thao tác (kèm nút **SFTP** mở thẳng thư mục Compose nếu container thuộc Docker Compose). Tab **Compose** nhận đường dẫn tuyệt đối đến file YAML trên VPS (kèm nút **SFTP** mở thư mục trên VPS), kiểm tra cấu hình và cho xem project, service, image trước khi xác nhận triển khai. [Hướng dẫn chi tiết Docker & Di chuyển VPS](apps/vps_manager/docs/README.md#docker--compose) · [Ảnh container thực tế](previews/vps-manager/docker-containers.webp).

**Deploy & Web Apps** gồm 2 tab (**Ứng dụng** và **Databases**):
- **Databases**: Tạo & quản lý **PostgreSQL**, **MySQL**, **MariaDB**, **Redis**, **MongoDB** trong container Docker cô lập trên network nội bộ `zm-net` (mặc định chỉ bind `127.0.0.1`, dữ liệu bền vững tại `/var/lib/zm-databases/<tên>/data`, hỗ trợ Start/Stop/Restart/Backup/Log/SFTP/Xóa và copy URI cho cả Host lẫn Docker).
- **Ứng dụng**: Cho phép tải mã nguồn qua **Git Clone / Pull** (public hoặc private qua SSH alias/Personal Access Token), **Upload file nén** (`.zip`, `.tar.gz`, `.tgz`, `.tar` chia chunk 20 MB vượt giới hạn Cloudflare), **chọn cả thư mục từ máy tính** về **bất kỳ thư mục nào** trên VPS (hoặc chạy từ thư mục có sẵn — tự phát hiện repo `.git` / GitHub `origin`, branch, commit nằm sẵn trong thư mục để hiển thị hoặc chuyển sang `git pull`), đồng thời **tự quét & nhận quản lý các ứng dụng trên VPS** (dạng bảng cố định cột gọn nhẹ có STT gồm PM2, Docker Container, Docker Compose kèm tên container và port thực tế, Systemd service, tiến trình mở cổng trực tiếp và site Nginx — hỗ trợ tiến trình mở nhiều cổng cùng lúc như HTTP + SMTP `:25`, ưu tiên cổng web đang được Nginx reverse-proxy thay vì ghi đè sang cổng mail/DB, tiêu đề dính khi cuộn, tên app và đường dẫn thư mục dài rút gọn một dòng kèm tooltip khi rê chuột, giữ đủ nút thao tác cùng nút **Thu nhỏ / Mở rộng** và khung cuộn gọn để không kéo dài trang khi có nhiều app). Hỗ trợ liên kết **Managed Database** (tự điền `DATABASE_URL` / `REDIS_URL` vào `.env` theo đúng runtime), **Persistent Volumes** (`/var/lib/zm-volumes/<app>/...` cho SQLite/uploads) và lệnh **Migrate** (`prisma migrate deploy`, `alembic upgrade head`, `artisan migrate --force`). Hệ thống hỗ trợ **tự nhận diện dự án** (`Next.js`, `Nuxt`, `NestJS`, `Express`, `React/Vite/Vue/Angular SPA`, `Web Dev Server`, `Docker Compose`, `Dockerfile`, `Rust Actix/Axum/Rocket/Trunk`, `Java/Spring Boot`, `C#/.NET`, `Ruby/Rails/Jekyll`, `Deno`, `FastAPI/Django/Flask`, `PHP/Laravel`, `Go`, `Hugo`, `MkDocs`, `Web tĩnh`), cài đặt qua `npm`, `bun`, `yarn`, `pnpm`, `cargo`, `maven`, `gradle`, `dotnet`, `bundler`, `deno`, `pip`, `composer`, `go` và khởi chạy linh hoạt qua **PM2**, **Systemd service**, **Docker / Compose** hoặc **Nginx tĩnh/SPA/PHP**, kèm chỉnh sửa `.env` mã hóa, tự cài công cụ thiếu và tự gắn **tên miền/subdomain** (`bot.example.com`) hoặc **subpath** (`example.com/mxh_checker_bot` — tự tạo mới hoặc chèn route `location` vào domain sẵn có kèm tự động cấp/tái sử dụng SSL HTTPS). [Hướng dẫn Deploy & Web Apps](apps/vps_manager/docs/README.md#deploy--web-apps) · [Giao diện Deploy & Web Apps](previews/vps-manager/deploy-apps.webp) · [Popup Deploy Project](previews/vps-manager/deploy-modal.webp).

**Firewall** quản lý hai lớp trong một bảng: Ubuntu UFW (tự động đồng bộ `iptables` / `firewalld` nếu chưa cài UFW) và Oracle Cloud (Security List/NSG). Khi cài **Nginx**, tạo/nhập website Nginx hoặc **Deploy Project / Stack** có bật mở port hoặc gắn tên miền, hệ thống tự động mở các port tương ứng (`80`, `443` hoặc port ứng dụng) trên cả firewall máy chủ lẫn **Oracle Cloud** (nếu đã liên kết tài khoản OCI). Bảng hiển thị port LISTEN (tiến trình), truy cập nội bộ, kết nối bên ngoài từ máy chạy Manager (TCP), trạng thái UFW và Oracle, đồng thời cảnh báo port UFW đã mở nhưng Oracle Cloud còn chặn. **Mở port** hỗ trợ port đơn hoặc dải (`8000-8100`), TCP/UDP, Source CIDR và chọn UFW (hoặc **Firewall máy chủ (`iptables` / `firewalld`)** khi VPS chưa cài UFW nhưng đang có rule chặn; nếu chưa cài firewall nào thì giao diện báo **Đang mở toàn bộ** kèm nút **Cài & bật UFW (giữ SSH)**), Oracle Cloud hoặc cả hai; rule đã được bao phủ thì bỏ qua, rule hiện có không bị ghi đè, port SSH không thể đóng. VPS thường chỉ dùng lớp UFW. Oracle Cloud được nhận diện qua Instance Metadata; vào **Cấu hình Oracle Cloud** để thêm tài khoản (API Key hoặc Instance Principal), kiểm tra kết nối, chọn region và liên kết với VPS. Dùng OCI Python SDK (`oci`), không cần OCI CLI. Private key được mã hóa trong kho dữ liệu, không trả lại giao diện và không ghi log. Policy IAM tối thiểu cho compartment của VPS: `read instance-family`, `read virtual-network-family`, `manage security-lists`, `manage network-security-groups`. Instance Principal chỉ dùng khi chính Manager chạy trên VM Oracle thuộc Dynamic Group. Tiến trình và kết quả từng lớp nằm trong **Lịch sử tác vụ**. Ảnh preview sẽ bổ sung trong `previews/vps-manager/`.

**Git & SSH Key** hiển thị phiên bản Git, OpenSSH Client, danh tính Git và các public key của tài khoản Linux trên VPS đang chọn. Tạo key ED25519 hoặc RSA 4096-bit, mở **Public key → Sao chép**, thêm vào tài khoản Git, rồi bấm **Kiểm tra kết nối**. Dùng **+ Alias** để chọn key riêng theo tài khoản, ví dụ `git clone git@github-work:nhom/project.git`. [Ảnh quản lý Git & SSH Key](previews/vps-manager/git-ssh-keys.webp) · [Hướng dẫn sử dụng](apps/vps_manager/docs/README.md#git--ssh-key).

**SSH Terminal** mở phiên SSH tương tác nhiều tab ngay trên trình duyệt bằng `xterm.js` + WebSocket PTY, hỗ trợ truecolor, ký tự box-drawing (`btop`, `htop`), con trỏ khối rõ nét và giải mã UTF-8 theo luồng để không lỗi ký tự khi truyền qua chunk. Hỗ trợ **chia khung nhiều VPS (Split-pane)** qua **+ Mở nhiều VPS** hoặc **+ Chia vào tab này**, kéo thả tiêu đề khung để chia/đổi vị trí, kéo thanh chia để đổi kích thước, phóng to từng khung và bật **Broadcast** để gõ lệnh đồng thời lên nhiều VPS. [Ảnh SSH Terminal chạy btop](previews/vps-manager/ssh-terminal-btop.webp) · [Ảnh SSH Terminal nhiều VPS + Broadcast](previews/vps-manager/ssh-terminal-multi.webp).

**SFTP** cung cấp trình quản lý và truyền file 2 khung song song (phong cách Termius) nhiều tab ngay trên trình duyệt: mỗi khung kết nối độc lập tới bất kỳ VPS nào trong workspace để **chép/di chuyển file trực tiếp giữa 2 VPS**, kéo-thả hoặc tải lên/tải xuống từ máy tính cá nhân (hỗ trợ nén `.tar.gz` khi tải thư mục hoặc nhiều mục), tạo file/thư mục, đổi tên, phân quyền `chmod` (ma trận rwx + mã octal), sửa file text trực tiếp và theo dõi tiến trình ở **Hàng đợi truyền file**. Có nút **SFTP** trên từng khung **SSH Terminal** để mở nhanh. [Ảnh SFTP 2 khung song song](previews/vps-manager/sftp-dual-pane.webp).

Sidebar VPS chia theo workspace, quản trị và hoạt động. Trên desktop, nút « thu gọn sidebar thành dải biểu tượng và lưu lựa chọn cho lần mở sau.

Trong **Software Center → Bộ cài của tôi → Tiếp tục** hoặc **Nginx & tên miền → + Thêm tên miền**, đánh dấu các **Máy chủ đích** để cài cùng bộ gói hoặc tạo cùng một website trên nhiều VPS. Tại màn hình **Máy chủ** (`/vps/`), nút **Cấu hình SSH nhiều VPS** (hoặc chọn checkbox nhiều máy rồi bấm **Cấu hình SSH (N)**) cho phép áp dụng chung mật khẩu SSH hoặc SSH key (tùy chọn giữ nguyên hoặc đổi chung user/port) và kiểm tra kết nối hàng loạt cho nhiều VPS cùng lúc. **Lịch sử tác vụ → Tác vụ nhiều máy** hiển thị kết quả riêng và mở log theo máy. [Ảnh chọn máy đích](previews/vps-manager/multi-targets.webp).

Ngay trên dòng website HTTPS đang bật, chọn **Gia hạn SSL** để chạy Certbot cho các chứng chỉ đang được site sử dụng (hỗ trợ cả `ssl_certificate` qua `include`, symlink/archive và đối chiếu trực tiếp từ `/etc/letsencrypt/renewal/*.conf`; nếu site được chép từ VPS khác và chưa có hồ sơ `/etc/letsencrypt/renewal`, nút **Cấp SSL** vẫn hiển thị để cấp lại hồ sơ Certbot mới trên VPS đích), hoặc **Thử gia hạn** (`--dry-run`) cho cả site do Manager quản lý lẫn site import từ ngoài. Thanh công cụ **Nginx & tên miền** hiển thị dải trạng thái **Tự gia hạn SSL** (hỗ trợ `certbot.timer`, `certbot-renew.timer`, `snap.certbot.renew.timer` với `RandomizedDelaySec` hoặc cron `/etc/cron.d/zm-certbot-renew` tự giãn cách ngẫu nhiên giờ/phút giữa các VPS để tránh đụng độ cùng thời điểm), nút **Token Cloudflare** để đẩy/cập nhật API token DNS-01 (`/etc/letsencrypt/zm-credentials/*.ini`, quyền `0600`) đồng loạt cho tất cả hoặc các VPS đã chọn (lưu mã hóa theo workspace), cho phép **Bật tự gia hạn SSL** hoặc **Thử gia hạn SSL** toàn bộ chứng chỉ (các nút trên thanh **Tự gia hạn SSL** trong [app.js](apps/vps_manager/frontend/app.js) đều có icon SVG đồng bộ), đồng thời tự động bật gia hạn định kỳ ngay sau khi **Cấp SSL** thành công. Khi dùng **Copy giữa các VPS**, Manager tự phân tích cấu hình trên VPS nguồn để chép nguyên bản mọi tệp phụ trợ và chứng chỉ mà site thực tế tham chiếu (`include`, `ssl_dhparam`, `auth_basic_user_file`, chứng chỉ SSL custom hoặc toàn bộ `*.pem` của Let's Encrypt, thư mục log/cache con, khôi phục bản cũ nếu `nginx -t` thất bại và hiển thị rõ dòng + nguyên nhân `[emerg]` của Nginx), đồng thời có thể bật tùy chọn **Tự tạo hồ sơ tự gia hạn Certbot (Cloudflare DNS-01)** để tự động đẩy token đã lưu, đối chiếu đúng SAN của chứng chỉ, cấp hồ sơ `renewal` và bật tự gia hạn trên VPS đích chỉ trong 1 lần bấm. Popup hiển thị tên hồ sơ Certbot trước khi chạy. [Ảnh nút gia hạn](previews/vps-manager/nginx-renew.webp).

Mỗi file cấu hình chiếm một dòng trong danh sách website. Các tuyến HTTP chuyển hướng và HTTPS reverse proxy cùng file hiển thị chung một bộ nút thao tác. [Ảnh website có hai tuyến](previews/vps-manager/nginx-file-routes.webp). Trên desktop, tên miền và file cấu hình, định tuyến và nhóm thao tác nằm ở ba cột thẳng hàng. Trên điện thoại, các nút nằm ngay dưới thông tin site. Giao diện đặt trạng thái cạnh tên miền, phân biệt HTTP/HTTPS bằng nhãn màu và dùng nút pastel theo thao tác. **Chi tiết website** mở cấu hình Nginx hiện có trên máy, diff trước khi áp dụng, bản sao để rollback, trạng thái SSL và nhật ký. [Ảnh nhãn và nút thao tác](previews/vps-manager/nginx-actions.webp) · [Ảnh danh sách website](previews/vps-manager/nginx-inventory.webp) · [Hướng dẫn Nginx](apps/vps_manager/docs/README.md#website-đã-có-trên-vps).

[Giao diện VPS trên điện thoại](previews/vps-manager/mobile.webp)

Quản trị MongoDB Community trên VPS Ubuntu từ một giao diện web tiếng Việt hoặc tiếng Anh. Mỗi workspace tương ứng với một cụm. Manager kết nối MongoDB để đọc dữ liệu và quản lý replica set. Khi cần cài gói, điều khiển dịch vụ hoặc đọc nhật ký, Manager dùng SSH của VPS được chọn.

[Tra cứu chức năng theo màn hình](#manual) · [Chạy Manager](#quickstart) · [Kết nối cụm có sẵn](#connect) · [Dựng cụm mới](#bootstrap) · [Thêm Secondary](#secondary) · [Backup và restore](#backup)

<a id="quickstart"></a>

## Chạy Manager và đăng nhập

Trên máy cá nhân hoặc VPS quản trị có Git và Python 3.10 trở lên (trên Linux chạy bằng `root` hoặc `sudo` không mật khẩu, `start-web.sh` sẽ tự cài thêm `python3`, `python3.<minor>-venv`, `pip` nếu thiếu và tự tạo lại `.venv` khi cần), chạy:

```bash
git clone https://github.com/manhgdev/zm-manager.git
cd zm-manager
bash start-web.sh
```

Mở [127.0.0.1:8765](http://127.0.0.1:8765) (mặc định chỉ lắng nghe `127.0.0.1:8765` để bảo mật; có thể đổi qua `ZM_HOST` / `ZM_PORT` hoặc đứng sau Nginx/Caddy HTTPS). Lần đầu, tạo tài khoản quản trị (mật khẩu tối thiểu 6 ký tự; `/api/auth/setup` chỉ cho phép từ localhost hoặc kèm `ZM_SETUP_TOKEN` / header `X-Setup-Token`) và lưu mã khôi phục. Tự đăng ký mặc định tắt (`allow_registration = false`) và chặn các tên giả mạo admin (`admin`, `root`, `administrator`…); chế độ máy `local`, truy cập tệp máy chủ qua SFTP `__local__`, SSH key/agent của host, OCI `instance_principal`, đường dẫn `tls_ca` cục bộ và địa chỉ nội bộ/localhost (SSH lẫn MongoDB Profile/Storage) chỉ dành riêng cho `admin` (user thường dùng SSH key phải import `db://ssh-keys/...` cô lập tuyệt đối theo từng workspace, không fallback sang khóa/agent của host ở cả Terminal và SFTP); luồng Google OAuth desktop yêu cầu `nonce` + `poll_secret` do server cấp; các endpoint đăng nhập / khôi phục / OTP email đều giới hạn tốc độ chống brute-force và hủy OTP sau 5 lần sai; các secret OAuth/SMTP và URI MongoDB không trả plaintext qua API; WebSocket Terminal kiểm tra `Origin`; và khi dùng chung MongoDB nhiều máy có thể giữ đồng bộ khóa tự động mặc định hoặc đặt biến môi trường `ZM_ENCRYPTION_KEY` nếu muốn tách khóa khỏi DB. Chọn **Xem thử giao diện** để khám phá cụm minh họa trong ảnh dưới đây.

![Tổng quan một workspace minh họa với primary và các secondary](previews/mongodb-manager/guide-overview.webp)

Trên điện thoại, bấm **☰** cạnh tên màn hình để mở menu. Các nút ngôn ngữ, xem thử và tài khoản nằm ở hàng bên dưới.

![Thanh điều hướng trên điện thoại](previews/mongodb-manager/mobile-overview.webp)

<details>
<summary>Chạy nền bằng PM2, truy cập từ xa và khôi phục tài khoản</summary>

Nếu đang chạy bằng terminal, chờ các tác vụ kết thúc rồi nhấn `Ctrl+C`. Từ thư mục dự án, dùng:

```bash
pm2 start pm2.start.json
pm2 status mongodb-manager
pm2 logs mongodb-manager
```

Sau khi cập nhật backend, chờ tác vụ đang chạy hoàn tất rồi dùng `pm2 restart mongodb-manager`. Để triển khai bằng systemd hoặc mở qua tên miền HTTPS, xem [hướng dẫn triển khai](README_WEB.md) và [cấu hình mẫu](deploy/).

Bấm avatar để sửa tài khoản web. Nếu mất mật khẩu, chọn **Quên mật khẩu?** và nhập mã khôi phục. Popup cũng có hướng dẫn đặt lại từ terminal trên máy quản trị khi mất mã. Sau khi đổi mật khẩu cụm MongoDB đang dùng làm bộ nhớ lưu trữ của Manager, chạy `.venv/bin/python -m web.manage set-mongo-password` để cập nhật lại URI đã mã hóa trong `storage_config.json`.

</details>

## Từ VPS đến replica set

<details>
<summary>Đăng nhập, thiết lập ban đầu và quản trị tài khoản</summary>

![Đăng nhập MongoDB Manager](previews/mongodb-manager/login-preview.webp)

![Hướng dẫn thiết lập ban đầu](previews/mongodb-manager/onboarding-preview.webp)

![Quản lý tài khoản quản trị web](previews/mongodb-manager/manager-admin.webp)

</details>

<a id="connect"></a>

### Đã có cụm đang chạy

1. Mở **Các cụm MongoDB → Thêm cụm**. Nhập endpoint của một primary hoặc secondary, tài khoản MongoDB và database xác thực.
2. Bấm **Kiểm tra & lưu cụm**. Mở **Tổng quan** và đối chiếu tên replica set, địa chỉ các member và primary hiện tại.
3. Để quản trị dịch vụ trên một member, bấm node trên sơ đồ rồi cấu hình SSH cho VPS đó. Hồ sơ SSH gắn với máy nên vẫn sử dụng được sau khi cụm bầu primary mới.

<a id="bootstrap"></a>

### Có một VPS trắng và muốn dựng cụm

1. Trong **Máy chủ**, thêm IP public, cổng SSH và tài khoản VPS. Mật khẩu SSH là phương thức mặc định, có thể chọn key/agent. Tác vụ cài đặt cần root hoặc quyền sudo phù hợp.
2. Chọn **VPS mới → Cụm mới**. Chọn nhánh MongoDB, cổng, tên replica set và tài khoản quản trị database sẽ được tạo.
3. Xem kế hoạch rồi thực hiện. Manager cài gói, tạo keyfile, cấu hình dịch vụ và khởi tạo replica set. Khi **Tổng quan** hiện một member **PRIMARY**, cụm đã sẵn sàng để thêm Secondary.

<a id="secondary"></a>

### Muốn thêm một VPS làm Secondary

Mở đúng workspace. Nếu đã lưu hồ sơ máy, bấm **Thêm làm Secondary** trên dòng VPS đó. Nếu chưa có hồ sơ, mở **Replica Set → Thêm Secondary**. Chọn cách xử lý theo trạng thái thực tế của cổng MongoDB trên VPS đích:

| VPS đích | Chọn trong Manager |
| --- | --- |
| Chưa cài MongoDB hoặc có cổng trống | **Chuẩn bị qua SSH**. Manager kiểm tra phiên bản, lấy keyfile từ primary hiện tại và chuẩn bị instance trên VPS đích. Cả hai máy cần có hồ sơ SSH. |
| Đã chạy đúng replica set và keyfile | **Thêm qua MongoDB**. Nhập endpoint của node đã chuẩn bị và dùng tài khoản quản lý cụm. |
| Standalone trống đang giữ cổng cần dùng | Trong luồng SSH, chọn **Dừng standalone trống để dùng lại cổng**. Manager kiểm tra PID, listener loopback, database và nhánh phiên bản trước khi dừng service cũ. Instance mới có thư mục dữ liệu riêng. |

Kiểm tra **Votes** và **Ưu tiên bầu primary** trước khi xác nhận. Secondary mới mặc định là **1 / 1**. Theo dõi tác vụ đến khi node đạt **SECONDARY**. Nếu tác vụ báo member đã được thêm và đang đồng bộ, mở **Replica Set** để theo dõi tiến độ.

<a id="manual"></a>

## Sổ tay theo màn hình

| Trang trong thanh bên | Công việc chính |
| --- | --- |
| [Tổng quan](#overview), [Các cụm MongoDB](#clusters) | Chọn workspace, theo dõi topology, thêm hoặc chỉnh hồ sơ cụm |
| [Máy chủ](#machines), [Replica Set](#replica) | Quản trị VPS qua SSH, thêm/gỡ member, cấu hình bầu chọn và write concern |
| [User & phân quyền](#users), [Dữ liệu](#data) | Tạo tài khoản database, duyệt collection và chỉnh document |
| [Backup & restore](#backup) | Sao lưu một phần hoặc toàn cụm, duyệt archive, lập lịch và chọn đích restore |
| [Cấu hình](#settings), [Chẩn đoán](#diagnostics) | Sửa kết nối, cấu hình SSH, kiểm tra MongoDB và dịch vụ hệ điều hành |
| [Phiên bản & nâng cấp](#upgrade), [Lịch sử tác vụ](#jobs) | Kiểm tra điều kiện, chọn phạm vi nâng cấp và đọc tiến độ theo VPS |

<a id="overview"></a>

### Tổng quan

Chọn workspace ở thanh bên. Sơ đồ ở đầu README thể hiện các vai trò mà MongoDB đang báo. Bấm một node để mở đúng dòng VPS ở **Máy chủ**. Nhấp đúp tên để sửa nhãn hiển thị. Tên riêng giúp nhận diện cùng một VPS khi replica set đổi primary.

Các thẻ trạng thái, member, độ trễ và backup dẫn đến phần quản trị tương ứng. **Hoạt động gần đây** giúp mở lại tác vụ vừa chạy để xem kết quả. Khi cần xác minh sau khi thêm node, kiểm tra cả vai trò **SECONDARY** và trạng thái sức khỏe trong bảng member.

<a id="clusters"></a>

<details>
<summary>Giao diện tổng quan và trạng thái cụm</summary>

![Tổng quan MongoDB Manager](previews/mongodb-manager/web-preview.webp)

![Trạng thái cụm API Express](previews/mongodb-manager/api-express-live.webp)

</details>

### Các cụm MongoDB

Mỗi hồ sơ lưu tên hiển thị, seed list, tên replica set, database xác thực và tùy chọn TLS. Seed có thể là địa chỉ của primary hoặc secondary. Có thể để trống tên replica set để Manager nhận diện khi kết nối. Khi bật TLS, nhập đường dẫn CA trên **máy chạy Manager** nếu cần CA riêng.

- **Kiểm tra kết nối** dùng thông tin đang nhập để thử đọc cụm. **Kiểm tra & lưu cụm** lưu hồ sơ và các liên kết VPS đã khai báo. Manager thử lấy hostname cho những máy dùng tên tự động.
- **Chỉnh kết nối** dùng khi đổi endpoint, tài khoản hoặc thiết lập TLS. **Xóa hồ sơ** bỏ kết nối đã lưu trong Manager. Để thay đổi membership thật, dùng **Gỡ** trên member của replica set.
- **SSH cho tất cả các cụm** cho phép đánh dấu những VPS thực sự dùng chung tài khoản. Việc lưu cập nhật thông tin đăng nhập của Manager. Mật khẩu Linux trên VPS chỉ thay đổi khi quản trị viên thay đổi trên chính VPS.

![Trang Các cụm MongoDB trong workspace minh họa](previews/mongodb-manager/guide-clusters.webp)

<a id="machines"></a>

### Máy chủ

Thêm VPS bằng **IP public** hoặc DNS public, **cổng MongoDB** (thường là 27017), **user SSH** và **port SSH** (thường là 22). Nếu SSH dùng hostname khác endpoint MongoDB, mở **Địa chỉ SSH riêng**. Kiểm tra **Tên service** khi một VPS có nhiều instance. Ô này phải trỏ tới systemd unit quản lý đúng tiến trình.

| Thao tác | Kết quả và điều cần kiểm tra |
| --- | --- |
| Lấy tên từ VPS | Đọc hostname qua SSH cho các máy thuộc workspace. Có thể nhập tên riêng trong **Sửa**. |
| Kiểm tra | Chạy kiểm tra môi trường trên đúng VPS của dòng đã bấm. Kết quả cho biết công cụ MongoDB và dịch vụ hiện có. |
| Đọc nhật ký | Mở journal của service trong hồ sơ. Dùng khi cài đặt, khởi động hoặc chuẩn bị node gặp lỗi. |
| Dịch vụ | Chọn khởi động, dừng, khởi động lại, bật hoặc tắt tự chạy khi boot. Dừng service sẽ ngắt các kết nối tới instance đó. |
| Thêm làm Secondary / Arbiter | Mở biểu mẫu với VPS đã chọn. Dòng máy chưa thuộc cụm nằm sau các member hiện có. |
| Gỡ | Kiểm tra quorum, xác minh tiến trình, dừng service, tắt tự khởi động và gỡ membership. Giữ hồ sơ SSH và dữ liệu để có thể thêm lại. Với primary, bàn giao vai trò trước. |
| Xóa | Xóa hồ sơ VPS khỏi Manager sau khi kiểm tra lại trạng thái dịch vụ. Dùng khi muốn bỏ máy khỏi danh sách quản trị. |

SSH hỗ trợ mật khẩu và key/agent. Với mật khẩu, Manager lưu host key ở lần kết nối đầu. Nếu khóa thay đổi, đối chiếu fingerprint từ console VPS rồi cập nhật qua **Xác minh khóa SSH**. Khi chạy Manager dưới systemd, SSH dùng home và known_hosts của tài khoản chạy dịch vụ.

![Máy chủ và các thao tác riêng cho từng VPS](previews/mongodb-manager/guide-machines.webp)

<a id="replica"></a>

### Replica Set

**PRIMARY** nhận ghi. **SECONDARY** đồng bộ dữ liệu và có thể ứng cử nếu đủ điều kiện. **ARBITER** bỏ phiếu và không lưu bản sao dữ liệu ứng dụng. Bảng **Thành viên** hiển thị endpoint và cấu hình bầu chọn để đối chiếu trước khi sửa.

- **Votes, ưu tiên, Hidden.** Votes nhận 0 hoặc 1. Ưu tiên 0 loại node khỏi danh sách ứng cử primary. Node hidden hoặc có Votes = 0 cần ưu tiên 0. Secondary mặc định Votes = 1, ưu tiên = 1. Arbiter dùng Votes = 1, ưu tiên = 0.
- **Đổi primary / Step down Primary.** Để MongoDB tự bầu hoặc chọn một secondary khỏe có quyền bỏ phiếu và ưu tiên dương. Manager kiểm tra đồng bộ và quorum trước khi bàn giao. Xem lại endpoint **PRIMARY** sau khi tác vụ kết thúc. Trong lúc bầu, ghi có thể gián đoạn ngắn.
- **Chuyển sang SECONDARY / ARBITER.** Kiểm tra endpoint và vai trò đích trong popup. Luồng chuyển vai trò dừng service trên VPS đã chọn rồi thêm lại với thư mục dữ liệu mới. Khi chuyển thành Secondary cần chờ đồng bộ ban đầu. Kiểm tra dung lượng trống trước khi chạy.
- **Write Concern.** Chọn mức xác nhận ghi mặc định của cụm. Với `w=1`, primary xác nhận ghi. Với `majority`, việc xác nhận phụ thuộc số member dữ liệu có quyền bỏ phiếu. Trong cụm một primary, một secondary và một arbiter, cả hai node dữ liệu cần sẵn sàng để xác nhận ghi majority.

![Bảng member, cấu hình bầu chọn và các thao tác Replica Set](previews/mongodb-manager/guide-replica.webp)

<a id="users"></a>

### User & phân quyền

**Tạo user** yêu cầu username, mật khẩu, database xác thực và role. Với tài khoản ứng dụng, chọn database ứng dụng cùng `read`, `readWrite` hoặc `dbAdmin` theo nhu cầu. Biểu mẫu dùng database `admin` cho các role `backup`, `clusterMonitor` và `root`.

Bảng định danh user bằng cả **username và database xác thực**. Bấm **Đổi mật khẩu** ở đúng dòng (bước xác nhận hiển thị trực tiếp mật khẩu mới vừa nhập để đối chiếu trước khi thực hiện). Nếu đó là tài khoản kết nối hiện tại, Manager cập nhật mật khẩu hồ sơ sau khi MongoDB chấp nhận thay đổi. **Lưu mật khẩu** dành cho tài khoản đã có chưa lưu mật khẩu trên dữ liệu thật: nhập mật khẩu biết trước để Manager xác thực và lưu mã hóa. Ô mật khẩu đã lưu (gồm cả dữ liệu mẫu ở chế độ xem thử) chỉ hiển thị đọc, đi kèm nút mắt xem/ẩn và nút sao chép nhanh. **Xóa** thu hồi user trong database xác thực đã chọn.

![Danh sách user, database xác thực, role và thao tác mật khẩu](previews/mongodb-manager/guide-users.webp)

<a id="data"></a>

### Dữ liệu

1. Chọn database rồi mở **Collections** (danh sách database, collection và trang đầu document được tải sẵn và cache cục bộ theo cơ chế stale-while-revalidate để chuyển tab tức thì). Tìm collection bằng tên trong panel trái. Kéo đường phân cách để chỉnh chiều rộng, hoặc thu gọn panel khi cần thêm chỗ xem document.
2. Chọn **Bảng gọn** để so sánh các dòng hoặc **Chi tiết** để mở cấu trúc lồng nhau. Chọn 5, 10 hoặc 25 document mỗi trang. Có thể cuộn trong khung và dùng nút phân trang. Mở **Indexes** để xem tên và khóa index của collection.
3. Để lọc, nhập đường dẫn trường và giá trị. Ví dụ `metadata.sequence` với `42` tìm giá trị số, còn `"42"` tìm chuỗi. Với ObjectId, dùng Extended JSON, ví dụ `{"$oid":"507f1f77bcf86cd799439011"}`.
4. Mở một document, bấm trực tiếp giá trị cần sửa rồi **Lưu**. Dùng **Sửa JSON** khi cần sửa nhiều trường cùng lúc. Khi thêm document có thể bỏ `_id` để MongoDB tự sinh. Khi cập nhật, giữ nguyên `_id`.
5. **Backup collection** điền sẵn database và collection đang xem. **Xóa** trong popup document tác động một document. **Xóa database** ở danh sách database tác động toàn bộ database ứng dụng đã chọn.

![Trình duyệt dữ liệu mở đến collection với bộ lọc và danh sách document](previews/mongodb-manager/guide-data.webp)

<a id="backup"></a>

## Backup và restore

**Máy lưu backup** là nơi chạy Database Tools và giữ archive tại `/var/backups/mongodb-manager`. **Đích restore** là MongoDB nhận dữ liệu. Hai nơi này có thể nằm trên hai VPS khác nhau.

1. **Tạo bản sao.** Trong workspace nguồn, mở **Backup & restore**, chọn máy lưu và phạm vi. Có thể chọn toàn replica set kèm oplog, tất cả database ứng dụng, các database cụ thể hoặc từng collection. Các database chọn riêng được dump tuần tự.
2. **Kiểm tra bản sao.** Trong **Các bản backup**, đối chiếu ID, thời điểm, nguồn và phạm vi. Bấm **Xem dữ liệu** để duyệt collection trong archive.
3. **Khôi phục.** Bấm **Restore** trên dòng bản sao, chọn cụm đích hoặc một endpoint standalone có thể ghi. Khi chọn thay thế collection, kiểm tra kỹ database và đích nhận trước khi thực hiện.
4. **Lặp lại theo lịch.** Mở **Lịch backup**, chọn phạm vi và giờ chạy. Ví dụ cron `0 2 * * *` chạy lúc 02:00 hằng ngày theo giờ Việt Nam khi Manager đang hoạt động. **Đồng bộ ngay** tạo backup mới rồi restore một lần vào cụm độc lập.

### Đọc và kiểm chứng bản backup

Trên mỗi dòng, dùng **ID backup**, thời gian, phạm vi và tên máy lưu để nhận diện đúng bản. Hai VPS có thể cùng có thư mục `/var/backups/mongodb-manager` nhưng chứa các archive khác nhau. Nếu danh sách trống hoặc thiếu manifest, kiểm tra lại máy lưu trước khi chạy lại restore.

- **Xem dữ liệu** mở danh sách collection trong archive. Với backup một phần, nhóm **Từ bản backup khác** cho biết collection đang được đọc từ bản sao khác của cùng nguồn. Đối chiếu thời điểm trước khi dùng dữ liệu để kiểm chứng.
- **Backup lại** tạo một bản mới. **Xóa** trên dòng backup xóa bản lưu trên máy chứa archive. Cột lịch sử restore cho biết những lần Manager đã khôi phục thành công và đích nhận.
- **Restore** kiểm tra checksum trước khi ghi. Nếu gặp khóa trùng, kiểm tra đích đã có dữ liệu chưa. Với backup theo collection, Manager có thể đối chiếu BSON, cấu hình và index để nhận ra bản đã khôi phục trùng khớp. Chỉ bật thay thế collection nếu muốn bỏ nội dung hiện có ở đích.
- **Lịch backup** thuộc từng workspace. Sau khi bật, kiểm tra giờ chạy kế tiếp trên giao diện. **Tạm dừng lịch** ngừng các lượt tiếp theo. Đóng tab vẫn chạy lịch khi tiến trình Manager còn hoạt động. Lịch sử từng lượt nằm trong **Lịch sử tác vụ**.

![Trang Backup và restore với lựa chọn máy lưu và danh sách archive](previews/mongodb-manager/guide-backup.webp)

<a id="settings"></a>

## Cấu hình workspace

Mở **Cấu hình** để đối chiếu tên cụm, seed list, replica set, username, auth database và TLS. **Chuỗi kết nối** hiển thị thông tin kết nối của workspace. **Chỉnh kết nối** mở hồ sơ hiện tại. Phần **SSH cho cụm hiện tại** áp dụng thông tin SSH cho những máy được đánh dấu. Khi thêm VPS mới sau đó, cấu hình SSH cho VPS mới riêng.

Tài khoản trong **Sửa tài khoản quản trị** dùng để đăng nhập web. Khi đổi tên hoặc mật khẩu, nhập mật khẩu Manager hiện tại, lưu và đăng nhập lại. Lưu mã khôi phục mới. Toàn bộ hệ thống (Landing Page, `/login`, MongoDB Manager và ZM VPS Manager) tự động nhận diện ngôn ngữ máy/trình duyệt (hiển thị Tiếng Việt nếu máy dùng `vi`/`vi-VN`, còn lại hiển thị English) và cho phép chuyển thủ công bất cứ lúc nào.

![Cấu hình workspace với hồ sơ MongoDB và SSH cho cụm](previews/mongodb-manager/guide-settings.webp)

<a id="diagnostics"></a>

<details>
<summary>Kết nối SSH của các cụm và từng VPS</summary>

![Hồ sơ SSH trong cụm](previews/mongodb-manager/cluster-ssh-preview.webp)

![Danh sách SSH của các cụm](previews/mongodb-manager/ssh-all-clusters.webp)

![Cấu hình xác thực SSH bằng mật khẩu](previews/mongodb-manager/ssh-password-preview.webp)

</details>

## Chẩn đoán theo triệu chứng

| Hiện tượng | Kiểm tra trong Manager |
| --- | --- |
| MongoDB chạy nhưng Manager không kết nối được | **Chẩn đoán → Kiểm tra kết nối**. Đọc kết quả theo từng endpoint. Đối chiếu IP public, cổng, TLS và database xác thực. |
| Arbiter báo giới hạn quyền đọc phiên bản | Kiểm tra vai trò qua `hello` và xem nguồn phiên bản trong bảng VPS. Phiên bản lấy từ binary trên VPS có thể vẫn đọc được qua SSH. |
| `mongod` khởi động thất bại | **Máy chủ → Dịch vụ → Chẩn đoán dịch vụ**. Xem trạng thái systemd, PID, listener và journal. Nếu MongoDB ghi file log riêng, đọc thêm đường dẫn `systemLog.path`. |
| Cổng bị chiếm khi thêm Secondary | Đối chiếu tên tiến trình, PID và địa chỉ bind. Nếu là standalone trống trên loopback, xem lựa chọn ở mục [Thêm Secondary](#secondary). |
| Keyfile sai quyền | Với instance Manager đã dừng, chọn **Sửa quyền keyfile và khởi động instance Manager**. Manager xác minh unit, cấu hình và owner trước khi đặt mode 0400 và khởi động. |
| Thiếu dung lượng hoặc có dấu hiệu lỗi WiredTiger | Kiểm tra nơi chứa dbPath và log. Giữ bản sao có thể phục hồi trước khi xử lý lưu trữ. Trang dịch vụ đưa kết quả chẩn đoán cho quản trị viên. |

![Ba phép kiểm tra kết nối MongoDB, môi trường VPS và nhật ký dịch vụ](previews/mongodb-manager/guide-diagnostics.webp)

<a id="upgrade"></a>

## Kiểm tra phiên bản và nâng cấp

Vào **Phiên bản & nâng cấp**, chọn VPS và bấm **Kiểm tra lại**. Kết quả SSH và MongoDB xuất hiện theo từng phần. Đọc cột **Chi tiết** để biết phiên bản đến từ endpoint, binary trên máy hay nhánh dự định cài. Bảng cũng hiển thị mức sử dụng CPU, RAM và ổ gốc của VPS.

Ba nút **Nâng cấp Ubuntu**, **Nâng cấp MongoDB** và **Nâng cả hai** mở kế hoạch cho máy đã chọn. Trước khi nâng node chứa dữ liệu, kiểm tra quorum và chuẩn bị bản backup đã thử restore. Theo dõi bước cài gói, reboot và kiểm tra sau nâng cấp trong **Lịch sử tác vụ**.

<details>
<summary>Xem ảnh chọn VPS và ba thao tác nâng cấp</summary>

![Kiểm tra Ubuntu và MongoDB trên một VPS trong chế độ minh họa](previews/mongodb-manager/guide-upgrade.webp)

</details>

<details>
<summary>Chọn thao tác và kiểm tra phiên bản trên VPS</summary>

![Nút nâng riêng Ubuntu và MongoDB](previews/mongodb-manager/upgrade-actions.webp)

![Nâng cả hai trên máy đã chọn](previews/mongodb-manager/upgrade-both.webp)

![Danh mục phiên bản](previews/mongodb-manager/release-catalog.webp)

![Kiểm tra tương thích Ubuntu và MongoDB](previews/mongodb-manager/ubuntu-compatibility.webp)

![Trạng thái khi dịch vụ MongoDB đã dừng](previews/mongodb-manager/compatibility-stopped.webp)

</details>

### Đọc kế hoạch trước khi nâng

**Kiểm tra điều kiện** đọc phiên bản MongoDB, FCV và sức khỏe cụm. Khi chọn **Nâng cấp Ubuntu**, xem bản hiện tại, bản đích, các chặng LTS, kiến trúc và gói MongoDB có trong kho. Khi chọn **Nâng cấp MongoDB**, kiểm tra nhánh đích, phiên bản gói, service, vai trò node và điều kiện FCV. **Nâng cả hai** dùng cho kế hoạch thay đổi cả hệ điều hành lẫn MongoDB trên VPS đang chọn. Bấm xem kế hoạch trước khi xác nhận chạy.

Trong lúc nâng Ubuntu, theo dõi gói đang xử lý và giai đoạn chờ VPS reboot. Khi máy quay lại, chạy **Kiểm tra lại** để xác minh Ubuntu, phiên bản binary, trạng thái service và vai trò MongoDB. Với nâng cả cụm, theo dõi từng node trở lại trạng thái khỏe trước khi chuyển sang node tiếp theo.

<details>
<summary>Chọn đích và xem kế hoạch Ubuntu</summary>

![Chọn phiên bản Ubuntu đích](previews/mongodb-manager/upgrade-ubuntu-dialog.webp)

![Lộ trình nâng Ubuntu](previews/mongodb-manager/ubuntu-upgrade.webp)

![Kế hoạch nâng riêng Ubuntu](previews/mongodb-manager/ubuntu-only-plan.webp)

![Kiểm tra trước khi nâng Ubuntu trên máy có dịch vụ MongoDB đã dừng](previews/mongodb-manager/ubuntu-service-inactive.webp)

</details>

<details>
<summary>Chọn nhánh và xem kế hoạch MongoDB</summary>

![Chọn nhánh MongoDB](previews/mongodb-manager/upgrade-mongo-dialog.webp)

![Xem trước kế hoạch nâng MongoDB](previews/mongodb-manager/mongodb-upgrade-plan.webp)

![Phiên bản gói MongoDB khi dịch vụ đã dừng](previews/mongodb-manager/mongodb-inactive-current.webp)

</details>

<a id="jobs"></a>

## Lịch sử tác vụ

Mở **Lịch sử tác vụ → Chi tiết** để xem tên thao tác, VPS hoặc cụm đích, thời điểm, nhật ký các bước và kết quả. Popup cập nhật trong khi tác vụ chạy. Có thể đóng popup rồi mở lại cùng tác vụ.

Nếu một thao tác đang giữ đúng VPS hoặc tài nguyên cụm mà thao tác mới cần, Manager mở nhật ký của tác vụ đang giữ tài nguyên. Công việc độc lập trên VPS khác có thể chạy song song. Sau lỗi, đọc bước cuối đã hoàn tất trước khi thử lại. Ví dụ, nếu membership đã được ghi nhưng hết thời gian chờ đồng bộ, kiểm tra node trên **Replica Set** trước khi thêm lần nữa.

![Lịch sử tác vụ của workspace với trạng thái và nút mở chi tiết](previews/mongodb-manager/guide-jobs.webp)

<details>
<summary>Mở lại tác vụ và theo dõi tiến độ gói</summary>

![Bảng theo dõi tác vụ đang chạy](previews/mongodb-manager/active-upgrade-monitor.webp)

![Thời gian và tiến độ nâng Ubuntu](previews/mongodb-manager/ubuntu-upgrade-progress.webp)

![Hoạt động APT và dpkg trên VPS](previews/mongodb-manager/upgrade-package-activity.webp)

![Tiến độ APT sau khi khôi phục kho gói](previews/mongodb-manager/ubuntu-apt-recovery.webp)

</details>

## Vận hành Manager

- **Chuyển máy quản trị.** Sao lưu toàn bộ `.web-data/`, hoặc thư mục cấu hình qua `MONGO_MANAGER_DATA`, gồm cơ sở dữ liệu và khóa mã hóa. Archive của các cụm được lưu riêng trên máy thực thi backup.
- **Đóng gói.** Chạy `bash package-web.sh` để tạo `dist/mongodb-manager-web.tar.gz`. Các bước cấu hình domain, HTTPS và service có trong [hướng dẫn triển khai](README_WEB.md).
- **Kiểm thử.** Sau khi tạo môi trường Python, chạy `.venv/bin/python -m pytest -q`. Xem [nhật ký kiểm chứng](WEB_VALIDATION.md) để biết phạm vi đã thử trên máy thật hoặc VM.
- **Dùng terminal.** Bộ script Bash bắt đầu tại [menu.sh](menu.sh). Luồng ghép node bằng dòng lệnh được mô tả trong [hướng dẫn join replica set](README_JOIN_REPLICA.md).
- **Hiệu năng & chạy song song.** Job Deploy & Web Apps chỉ khóa đúng app (hoặc container database) của nó nên nhiều app trên cùng VPS chạy song song; job hệ thống (cài gói, firewall, hostname, Docker, Git) vẫn khóa cả VPS. Lịch sử tác vụ lọc ngay trên MongoDB thay vì tải toàn bộ job. Trang Cài đặt cache số bản ghi MongoDB 60 giây và hiện ngay trước khi VPS trả lời SSH. Đặt `ZM_HTTP_THREADS` (mặc định 200) cho số luồng xử lý request và `ZM_JOB_WORKERS` (mặc định 32) cho số job chạy đồng thời.

Trong bảng theo dõi Ubuntu, dòng **SSH** hiển thị lần thử kết nối gần nhất khi VPS tạm ngắt. Khi kết nối lại, bảng cập nhật chặng và tiến độ, còn nhật ký giữ thời điểm ngắt để đối chiếu.

![Theo dõi kết nối SSH khi nâng Ubuntu](previews/mongodb-manager/ubuntu-ssh-status.webp)

Nếu bước nâng MongoDB phát hiện VPS chưa cài mongod, bấm **Xem kế hoạch cài** để kiểm tra bản cài mới trên đúng máy và nhánh đã chọn.

![Bước MongoDB trên máy chưa cài](previews/mongodb-manager/mongo-install-required.webp)

Nút **Nâng cấp MongoDB** và **Nâng cả hai** mở cả tác vụ cài mới đang chạy trên máy đã chọn. Bảng theo dõi ghi thời gian chạy, hoạt động APT/dpkg và tiến độ tải hoặc cài gói. Ước tính cho từng chặng xuất hiện khi APT đã trả đủ mẫu tiến độ.

![Theo dõi cài MongoDB](previews/mongodb-manager/mongo-install-progress.webp)

Nếu popup kế hoạch đã mở trước lúc máy bắt đầu cài MongoDB, bấm **Xem kế hoạch** sẽ mở tác vụ đang chạy ngay cả khi APT chưa tạo dịch vụ mongod.

![Tác vụ đang tải gói trước khi tạo mongod](previews/mongodb-manager/mongo-install-service-pending.webp)

**Nâng cấp MongoDB** đọc phiên bản gói trên VPS khi unit đã bị mask và mongod đã dừng. Nếu proxy trả HTTP 502, giao diện hiển thị trạng thái kết nối tới Manager.

![Kiểm tra MongoDB trên linux1929](previews/mongodb-manager/mongo-linux1929-version.webp)

## Cập nhật tài liệu

Mỗi thay đổi tính năng hoặc giao diện mới được tổng hợp tại [CHANGELOG.md](CHANGELOG.md). Khi cập nhật tài liệu hướng dẫn, lưu ảnh chụp minh họa trong [previews/](previews/) và dùng liên kết tương đối.

### Tài liệu & Thành phần liên quan

- **Ứng dụng Desktop (macOS & Windows)**: [desktop/](desktop/) — đóng gói ứng dụng native qua PyInstaller & `pywebview` (`ZM-Manager-macOS.dmg`, `ZM-Manager-Windows.exe`), hỗ trợ chạy cục bộ hoặc kết nối tới máy chủ web từ xa.
- **Ứng dụng Mobile (iOS & Android)**: [mobile/ios/](mobile/ios/) và [mobile/android/](mobile/android/) — hỗ trợ khóa sinh trắc học (**Face ID** / **Biometric**), nhiều hồ sơ máy chủ và đăng nhập Google OAuth qua trình duyệt hệ thống.
- **Triển khai Production & CI/CD**: [README_WEB.md](README_WEB.md), cấu hình Nginx mẫu [deploy/](deploy/), GitHub Pages ([.github/workflows/pages.yml](.github/workflows/pages.yml)) và workflow phát hành bản cài đặt ([.github/workflows/release-desktop.yml](.github/workflows/release-desktop.yml)).
- **Nhật ký thay đổi chi tiết**: [CHANGELOG.md](CHANGELOG.md).

## Giấy phép

Bản quyền (C) 2026 **manhgdev**

Dự án này được phát hành theo giấy phép **GNU Affero General Public License v3.0 (AGPL-3.0)** — xem chi tiết tại file [LICENSE](LICENSE). Bạn được tự do xem, sử dụng, chỉnh sửa và phân phối mã nguồn theo các điều khoản của AGPL-3.0, với điều kiện mọi phiên bản sửa đổi hoặc triển khai dưới dạng dịch vụ mạng/SaaS đều phải công khai toàn bộ mã nguồn theo cùng giấy phép. Mọi nhu cầu sử dụng mã nguồn đóng hoặc thương mại độc quyền cần có sự cho phép riêng bằng văn bản từ tác giả.
