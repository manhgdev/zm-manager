# MongoDB Manager và ZM VPS Manager

Chạy `bash start-web.sh` để mở **MongoDB Manager** tại [trang chính](http://127.0.0.1:8765/) và **ZM VPS Manager** tại [trang VPS](http://127.0.0.1:8765/vps/). Nhấn **ZM VPS Manager ↗** trên thanh trên cùng để chuyển sang VPS. Nhấn **← MongoDB Manager** để quay về màn hình MongoDB trước đó, trên cả máy tính và điện thoại. Hai giao diện dùng chung tài khoản quản trị, hồ sơ máy và lịch sử tác vụ.

Mở trực tiếp một tab VPS hoặc MongoDB khi chưa đăng nhập sẽ tự động đưa bạn đến **trang giới thiệu** `/landing-page/index.html` (mặc định giao diện Sáng kèm nút chuyển Sáng/Tối, nút cuộn lên đầu trang, tự động zoom màn hình lớn đồng bộ `zm-ui-zoom`, tự nhận diện ngôn ngữ trình duyệt Tiếng Việt/English, ảnh thực tế cả MongoDB & ZM VPS và lightbox phóng to), từ đó chuyển sang `/login` (giữ nguyên đích `?next=...`). Sau khi khởi tạo tài khoản `admin` đầu tiên, hệ thống hỗ trợ **đăng ký & đăng nhập đa người dùng** với 3 vai trò phân quyền: **Admin** (`admin` — quản lý toàn bộ tài khoản, bật/tắt tự đăng ký và chuyển workspace), **Quản trị** (`manager` — quản lý các tài khoản `user` cấp dưới), và **User** (`user` — tự đăng ký trên `/login` hoặc được tạo bởi Admin/Quản trị). Mỗi người dùng sở hữu một **không gian lưu trữ và xử lý riêng** (`manager.sqlite3`, `secret.key`, `storage_config.json`, SSH keys độc lập theo từng workspace). Khi dùng backend **MongoDB**, khóa mã hóa (`_zm_meta.cipher_key`) cùng mật khẩu SSH, tài khoản OCI và các file SSH key/PEM đã nhập (`db://ssh-keys/<id>`) đều được mã hóa Fernet và đồng bộ trực tiếp trong MongoDB để mọi máy chủ mới tự giải mã mà không lưu file key cố định trên ổ đĩa. Admin và Quản trị mặc định làm việc trên workspace riêng của mình và có thể mở workspace của user cấp dưới từ popup **Quản lý người dùng**. Nhấn tên tài khoản trên thanh trên cùng để đổi thông tin cá nhân. Nút **Xem thử giao diện** có ở cả hai ứng dụng và giữ lựa chọn khi chuyển qua lại. Trong VPS Manager, chế độ này dùng máy, gói và website mẫu. [Trang giới thiệu Landing Page](previews/vps-manager/landing-page.webp) · [Trang đăng nhập chung](previews/vps-manager/shared-login.webp) · [Quên mật khẩu (User / Admin)](previews/vps-manager/forgot-password-split.webp) · [Quản lý người dùng & phân quyền](previews/mongodb-manager/user-management.webp) · [Chế độ xem thử VPS](previews/vps-manager/account-preview.webp).

- [Tài liệu MongoDB Manager](apps/mongodb_manager/docs/README.md)
- [Tài liệu ZM VPS Manager](apps/vps_manager/docs/README.md)

Trang **Tổng quan VPS** hiển thị tải CPU trung bình trong 1, 5 và 15 phút, RAM đang dùng, dung lượng phân vùng gốc, kernel và thời gian chạy tại lần kiểm tra gần nhất. Bên dưới là website theo hạn chứng chỉ, năm tác vụ gần nhất có thể bấm để xem log và phiên bản phần mềm phát hiện trong bộ cài. Bấm **Làm mới** để đọc lại tài nguyên.

Trong **Tổng quan VPS**, nhập **Hostname mới**, bấm **Đổi hostname** và xác nhận tên cũ → tên mới. Manager dùng `hostnamectl`, đồng bộ `/etc/hosts` và ghi `preserve_hostname: true` vào `/etc/cloud/cloud.cfg.d/zz-zm-manager-hostname.cfg`. Khi xác minh thành công, tên mới xuất hiện ngay trên trang. Lịch sử tác vụ ghi tài khoản quản trị, máy đích, tên cũ, tên mới và kết quả. Địa chỉ kết nối SSH và tên hồ sơ VPS được giữ nguyên. [Ảnh xác nhận đổi hostname](previews/vps-manager/hostname-confirm.webp).

![Tổng quan tài nguyên và hoạt động trên Ubuntu ARM64](previews/vps-manager/server-health.webp)

Trong **Nginx & tên miền**, chọn VPS và bấm trực tiếp các nút sửa, bật, tắt hoặc xóa trên dòng website. Nếu VPS chưa có Nginx, giao diện hiển thị nút **Cài Nginx ngay** hoặc **Mở Software Center →** ngay trên trang. Các nút hiển thị theo trạng thái và cấu hình của site. **Cấp SSL** hỗ trợ Certbot HTTP-01 và Cloudflare DNS-01. [Xem giao diện quản lý tên miền](previews/vps-manager/nginx-direct-actions.webp).

**VPS mới chỉ có SSH key:** chọn **Thêm VPS**, nhập user của image (ví dụ `ubuntu` hoặc `opc`), chọn **SSH key** và đường dẫn private key trên máy chạy Manager. Bấm **Kiểm tra kết nối**, đối chiếu fingerprint với console VPS rồi xác nhận tin cậy. Trong **Tổng quan VPS → Tài khoản & SSH**, đặt mật khẩu Linux cho user đang kết nối. Chỉ đánh dấu tùy chọn SSH bằng mật khẩu khi muốn mở phương thức đăng nhập này. [Ảnh quản lý tài khoản](previews/vps-manager/account-ssh.webp).

**Software Center** gồm 4 tab thống nhất ngay trên thanh công cụ: **Bộ cài của tôi** (10 bộ cài chọn sẵn và mục **Tất cả** đã ẩn các gói phụ thuộc nội bộ), **Dịch vụ** (liệt kê systemd service/timer đang chạy, trạng thái tự khởi động, RAM/PID và cho phép bật/tắt/khởi động lại), **Gói hệ điều hành** (đọc toàn bộ dpkg/RPM) và **Kho phần mềm** (tìm và xem trước kế hoạch cài gói ngoài bộ cài), kèm nút **Bảo trì gói**. Mỗi bộ hiển thị số mục đạt trên tổng số của VPS đang chọn. Dùng bộ lọc để xem phần còn thiếu hoặc chưa xác minh. **Tiếp tục →** kiểm tra trực tiếp các máy đã chọn, hiển thị phụ thuộc rồi đưa các máy cần cài vào hàng đợi. [Ảnh bộ Docker trên Ubuntu](previews/vps-manager/software-my-kits.webp).

**Docker & Compose** quản lý container qua daemon cục bộ của VPS. Tab **Đóng gói & Di chuyển** (mặc định) cho phép quét các app **PM2**, **Docker Compose**, cấu hình **Nginx + SSL** và dữ liệu **MongoDB** (`mongodump --gzip`) trên VPS đang chạy để đóng gói thành 1 file `.tar.gz`, tải về hoặc tải lên 1 lần để tự động cài phần mềm thiếu, khôi phục dữ liệu MongoDB, dựng lại ứng dụng và nạp Nginx/SSL trên bất kỳ VPS mới nào. Tab **Container** hiển thị tên, image, cổng, trạng thái, 200 dòng log gần nhất và nút Start/Stop/Restart. Tab **Compose** nhận đường dẫn tuyệt đối đến file YAML trên VPS, kiểm tra cấu hình và cho xem project, service, image trước khi xác nhận triển khai. [Hướng dẫn chi tiết Docker & Di chuyển VPS](apps/vps_manager/docs/README.md#docker--compose) · [Ảnh container thực tế](previews/vps-manager/docker-containers.webp).

**Deploy & Web Apps** cho phép tải mã nguồn qua **Git Clone / Pull** (public hoặc private qua SSH alias/Personal Access Token), **Upload file nén** (`.zip`, `.tar.gz`, `.tgz`, `.tar` chia chunk 20 MB vượt giới hạn Cloudflare), **chọn cả thư mục từ máy tính** về **bất kỳ thư mục nào** trên VPS (hoặc chạy từ thư mục có sẵn — tự phát hiện repo `.git` / GitHub `origin`, branch, commit nằm sẵn trong thư mục để hiển thị hoặc chuyển sang `git pull`), đồng thời **tự quét & nhận quản lý các ứng dụng đang chạy bằng tay trên VPS** (PM2, Docker Container, Docker Compose, Systemd service, tiến trình mở cổng trực tiếp và site Nginx). Hệ thống hỗ trợ **tự nhận diện dự án** (`Next.js`, `Nuxt`, `NestJS`, `Express`, `React/Vite/Vue/Angular SPA`, `Web Dev Server`, `Docker Compose`, `Dockerfile`, `Rust Actix/Axum/Rocket/Trunk`, `Java/Spring Boot`, `C#/.NET`, `Ruby/Rails/Jekyll`, `Deno`, `FastAPI/Django/Flask`, `PHP/Laravel`, `Go`, `Hugo`, `MkDocs`, `Web tĩnh`), cài đặt qua `npm`, `bun`, `yarn`, `pnpm`, `cargo`, `maven`, `gradle`, `dotnet`, `bundler`, `deno`, `pip`, `composer`, `go` và khởi chạy linh hoạt qua **PM2**, **Systemd service**, **Docker / Compose** hoặc **Nginx tĩnh/SPA/PHP**, kèm chỉnh sửa `.env` mã hóa, tự cài công cụ thiếu và tự gắn tên miền Nginx. [Hướng dẫn Deploy & Web Apps](apps/vps_manager/docs/README.md#deploy--web-apps) · [Giao diện Deploy & Web Apps](previews/vps-manager/deploy-apps.webp) · [Popup Deploy Project](previews/vps-manager/deploy-modal.webp).

**Firewall** quản lý hai lớp trong một bảng: Ubuntu UFW (tự động đồng bộ `iptables` / `firewalld` nếu chưa cài UFW) và Oracle Cloud (Security List/NSG). Khi cài **Nginx**, tạo/nhập website Nginx hoặc **Deploy Project / Stack** có bật mở port hoặc gắn tên miền, hệ thống tự động mở các port tương ứng (`80`, `443` hoặc port ứng dụng) trên cả firewall máy chủ lẫn **Oracle Cloud** (nếu đã liên kết tài khoản OCI). Bảng hiển thị port LISTEN (tiến trình), truy cập nội bộ, kết nối bên ngoài từ máy chạy Manager (TCP), trạng thái UFW và Oracle, đồng thời cảnh báo port UFW đã mở nhưng Oracle Cloud còn chặn. **Mở port** hỗ trợ port đơn hoặc dải (`8000-8100`), TCP/UDP, Source CIDR và chọn UFW, Oracle Cloud hoặc cả hai; rule đã được bao phủ thì bỏ qua, rule hiện có không bị ghi đè, port SSH không thể đóng. VPS thường chỉ dùng lớp UFW. Oracle Cloud được nhận diện qua Instance Metadata; vào **Cấu hình Oracle Cloud** để thêm tài khoản (API Key hoặc Instance Principal), kiểm tra kết nối, chọn region và liên kết với VPS. Dùng OCI Python SDK (`oci`), không cần OCI CLI. Private key được mã hóa trong kho dữ liệu, không trả lại giao diện và không ghi log. Policy IAM tối thiểu cho compartment của VPS: `read instance-family`, `read virtual-network-family`, `manage security-lists`, `manage network-security-groups`. Instance Principal chỉ dùng khi chính Manager chạy trên VM Oracle thuộc Dynamic Group. Tiến trình và kết quả từng lớp nằm trong **Lịch sử tác vụ**. Ảnh preview sẽ bổ sung trong `previews/vps-manager/`.

**Git & SSH Key** hiển thị phiên bản Git, OpenSSH Client, danh tính Git và các public key của tài khoản Linux trên VPS đang chọn. Tạo key ED25519 hoặc RSA 4096-bit, mở **Public key → Sao chép**, thêm vào tài khoản Git, rồi bấm **Kiểm tra kết nối**. Dùng **+ Alias** để chọn key riêng theo tài khoản, ví dụ `git clone git@github-work:nhom/project.git`. [Ảnh quản lý Git & SSH Key](previews/vps-manager/git-ssh-keys.webp) · [Hướng dẫn sử dụng](apps/vps_manager/docs/README.md#git--ssh-key).

**SSH Terminal** mở phiên SSH tương tác nhiều tab ngay trên trình duyệt bằng `xterm.js` + WebSocket PTY, hỗ trợ truecolor, ký tự box-drawing (`btop`, `htop`), con trỏ khối rõ nét và giải mã UTF-8 theo luồng để không lỗi ký tự khi truyền qua chunk. Hỗ trợ **chia khung nhiều VPS (Split-pane)** qua **+ Mở nhiều VPS** hoặc **+ Chia vào tab này**, kéo thả tiêu đề khung để chia/đổi vị trí, kéo thanh chia để đổi kích thước, phóng to từng khung và bật **Broadcast** để gõ lệnh đồng thời lên nhiều VPS. [Ảnh SSH Terminal chạy btop](previews/vps-manager/ssh-terminal-btop.webp) · [Ảnh SSH Terminal nhiều VPS + Broadcast](previews/vps-manager/ssh-terminal-multi.webp).

**SFTP** cung cấp trình quản lý và truyền file 2 khung song song (phong cách Termius) nhiều tab ngay trên trình duyệt: mỗi khung kết nối độc lập tới bất kỳ VPS nào trong workspace để **chép/di chuyển file trực tiếp giữa 2 VPS**, kéo-thả hoặc tải lên/tải xuống từ máy tính cá nhân (hỗ trợ nén `.tar.gz` khi tải thư mục hoặc nhiều mục), tạo file/thư mục, đổi tên, phân quyền `chmod` (ma trận rwx + mã octal), sửa file text trực tiếp và theo dõi tiến trình ở **Hàng đợi truyền file**. Có nút **SFTP** trên từng khung **SSH Terminal** để mở nhanh. [Ảnh SFTP 2 khung song song](previews/vps-manager/sftp-dual-pane.webp).

Sidebar VPS chia theo workspace, quản trị và hoạt động. Trên desktop, nút « thu gọn sidebar thành dải biểu tượng và lưu lựa chọn cho lần mở sau.

Trong **Software Center → Bộ cài của tôi → Tiếp tục** hoặc **Nginx & tên miền → + Thêm tên miền**, đánh dấu các **Máy chủ đích** để cài cùng bộ gói hoặc tạo cùng một website trên nhiều VPS. **Lịch sử tác vụ → Tác vụ nhiều máy** hiển thị kết quả riêng và mở log theo máy. [Ảnh chọn máy đích](previews/vps-manager/multi-targets.webp).

Ngay trên dòng website HTTPS đang bật, chọn **Gia hạn SSL** để chạy Certbot cho các chứng chỉ đang được site sử dụng (hỗ trợ cả `ssl_certificate` qua `include`, symlink/archive và đối chiếu trực tiếp từ `/etc/letsencrypt/renewal/*.conf`; nếu site được chép từ VPS khác và chưa có hồ sơ `/etc/letsencrypt/renewal`, nút **Cấp SSL** vẫn hiển thị để cấp lại hồ sơ Certbot mới trên VPS đích), hoặc **Thử gia hạn** (`--dry-run`) cho cả site do Manager quản lý lẫn site import từ ngoài. Thanh công cụ **Nginx & tên miền** hiển thị dải trạng thái **Tự gia hạn SSL** (hỗ trợ `certbot.timer`, `certbot-renew.timer`, `snap.certbot.renew.timer` với `RandomizedDelaySec` hoặc cron `/etc/cron.d/zm-certbot-renew` tự giãn cách ngẫu nhiên giờ/phút giữa các VPS để tránh đụng độ cùng thời điểm), nút **Token Cloudflare** để đẩy/cập nhật API token DNS-01 (`/etc/letsencrypt/zm-credentials/*.ini`, quyền `0600`) đồng loạt cho tất cả hoặc các VPS đã chọn (lưu mã hóa theo workspace), cho phép **Bật tự gia hạn SSL** hoặc **Thử gia hạn SSL** toàn bộ chứng chỉ (các nút trên thanh **Tự gia hạn SSL** trong [app.js](apps/vps_manager/frontend/app.js) đều có icon SVG đồng bộ), đồng thời tự động bật gia hạn định kỳ ngay sau khi **Cấp SSL** thành công. Khi dùng **Copy giữa các VPS**, có thể bật tùy chọn **Tự tạo hồ sơ tự gia hạn Certbot (Cloudflare DNS-01)** để tự động đẩy token đã lưu, cấp hồ sơ `renewal` và bật tự gia hạn trên VPS đích chỉ trong 1 lần bấm. Popup hiển thị tên hồ sơ Certbot trước khi chạy. [Ảnh nút gia hạn](previews/vps-manager/nginx-renew.webp).

Mỗi file cấu hình chiếm một dòng trong danh sách website. Các tuyến HTTP chuyển hướng và HTTPS reverse proxy cùng file hiển thị chung một bộ nút thao tác. [Ảnh website có hai tuyến](previews/vps-manager/nginx-file-routes.webp). Trên desktop, tên miền và file cấu hình, định tuyến và nhóm thao tác nằm ở ba cột thẳng hàng. Trên điện thoại, các nút nằm ngay dưới thông tin site. Giao diện đặt trạng thái cạnh tên miền, phân biệt HTTP/HTTPS bằng nhãn màu và dùng nút pastel theo thao tác. **Chi tiết website** mở cấu hình Nginx hiện có trên máy, diff trước khi áp dụng, bản sao để rollback, trạng thái SSL và nhật ký. [Ảnh nhãn và nút thao tác](previews/vps-manager/nginx-actions.webp) · [Ảnh danh sách website](previews/vps-manager/nginx-inventory.webp) · [Hướng dẫn Nginx](apps/vps_manager/docs/README.md#website-đã-có-trên-vps).

[Giao diện VPS trên điện thoại](previews/vps-manager/mobile.webp)

Quản trị MongoDB Community trên VPS Ubuntu từ một giao diện web tiếng Việt hoặc tiếng Anh. Mỗi workspace tương ứng với một cụm. Manager kết nối MongoDB để đọc dữ liệu và quản lý replica set. Khi cần cài gói, điều khiển dịch vụ hoặc đọc nhật ký, Manager dùng SSH của VPS được chọn.

[Tra cứu chức năng theo màn hình](#manual) · [Chạy Manager](#quickstart) · [Kết nối cụm có sẵn](#connect) · [Dựng cụm mới](#bootstrap) · [Thêm Secondary](#secondary) · [Backup và restore](#backup)

<a id="quickstart"></a>

## Chạy Manager và đăng nhập

Trên máy cá nhân hoặc VPS quản trị có Git, Python 3.10 trở lên, pip và venv, chạy:

```bash
git clone https://github.com/manhgdev/setup_mongodb_replica.git
cd setup_mongodb_replica
bash start-web.sh
```

Mở [127.0.0.1:8765](http://127.0.0.1:8765) trên máy đang chạy Manager. Lần đầu, tạo tài khoản quản trị và lưu mã khôi phục. Manager tự đăng nhập. Chọn **Xem thử giao diện** để khám phá cụm minh họa trong ảnh dưới đây.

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

Bấm avatar để sửa tài khoản web. Nếu mất mật khẩu, chọn **Quên mật khẩu?** và nhập mã khôi phục. Popup cũng có hướng dẫn đặt lại từ terminal trên máy quản trị khi mất mã.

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

Bảng định danh user bằng cả **username và database xác thực**. Bấm **Đổi mật khẩu** ở đúng dòng. Nếu đó là tài khoản kết nối hiện tại, Manager cập nhật mật khẩu hồ sơ sau khi MongoDB chấp nhận thay đổi. **Lưu mật khẩu** dành cho tài khoản đã có: nhập mật khẩu biết trước để Manager xác thực và lưu mã hóa. Biểu tượng mắt hiển thị giá trị đã lưu. **Xóa** thu hồi user trong database xác thực đã chọn.

![Danh sách user, database xác thực, role và thao tác mật khẩu](previews/mongodb-manager/guide-users.webp)

<a id="data"></a>

### Dữ liệu

1. Chọn database rồi mở **Collections**. Tìm collection bằng tên trong panel trái. Kéo đường phân cách để chỉnh chiều rộng, hoặc thu gọn panel khi cần thêm chỗ xem document.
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

Cập nhật mục hướng dẫn liên quan trong cùng thay đổi mã nguồn. Khi giao diện thay đổi, chụp ảnh bằng workspace minh họa, lưu trong [previews/](previews/) và dùng liên kết tương đối để GitHub hiển thị ảnh.

Trong **Thêm tên miền**, dùng **Domain bổ sung** cho các tên cùng phục vụ một website. Bấm **+ Thêm website khác** để tạo nhiều file cấu hình độc lập trên các VPS đã chọn. Mỗi website có kiểu, backend, cổng hoặc thư mục riêng. Chọn **Node.js** cho ứng dụng chạy qua cổng (Express, Next.js, Nuxt SSR), **Vue / React / Angular · SPA** cho thư mục build có `index.html`, **Web tĩnh** cho HTML thông thường. Các kiểu PHP-FPM, redirect, WebSocket, SSE và gRPC cũng có trong form. Trên từng VPS, Manager kiểm tra tên trùng, chạy `nginx -t` rồi reload một lần cho cả nhóm. [Ảnh thêm nhiều website](previews/vps-manager/nginx-create-multiple.webp) · [Ảnh editor cấu hình](previews/vps-manager/domain-editor.webp).

Tổng quan VPS và Software Center dùng chung bản thông tin gần nhất của từng máy, lưu trong kho dữ liệu mã hóa của Manager. Sau 5 phút, khi mở màn hình, Manager hiển thị bản đã lưu rồi đọc lại qua SSH. Nút **Làm mới** kiểm tra ngay. Trước khi xác nhận cài phần mềm, popup kiểm tra trực tiếp các máy đã chọn.

Khi thêm hoặc kiểm tra kết nối máy chủ bằng file SSH key đã nhập (`db://ssh-keys/<id>`), bộ nạp khóa ưu tiên workspace đang hoạt động và bỏ qua các store không chứa khóa thay vì báo lỗi `Không tìm thấy hồ sơ hoặc tác vụ.`.

Khi phiên đăng nhập hết hạn hoặc bị đăng xuất (`HTTP 401`, WebSocket `4401`, hoặc quay lại tab sau khi hết phiên), cả MongoDB Manager và VPS Manager đều tự chuyển về `/login` thay vì tiếp tục ở lại giao diện và báo lỗi ở các thao tác tiếp theo.

Thanh lệnh nhanh trên **SSH Terminal** có thêm nút `bench.sh` chạy `curl -Lso- bench.sh | bash`, và thanh công cụ `.term-controls` hỗ trợ cuộn ngang (ẩn thanh cuộn giống `.term-tabs`) để không bị cắt mất nút khi cửa sổ hẹp. Khi kết nối lại hoặc đóng khung terminal, socket cũ được ngắt sạch để không báo lỗi `WebSocket bị đóng trước khi kết nối (mã 1005)` đè lên phiên mới.

Giao diện web (`/`, `/vps/`, `/login`) được tối ưu SEO và tốc độ mở trang: bổ sung thẻ meta SEO (`description`, `canonical`, Open Graph, Twitter Card, `robots`, dữ liệu có cấu trúc JSON-LD `SoftwareApplication`), các endpoint `/robots.txt`, `/sitemap.xml`, `/manifest.webmanifest`, `/vps/manifest.webmanifest` và `/favicon.ico`; bật `GZipMiddleware` cho cả `ZM VPS Manager`; tự động sinh mã phiên bản `?v=<hash>` theo nội dung file tĩnh qua [web_assets.py](shared/manager_core/web_assets.py) kết hợp cache bất biến (`max-age=31536000, immutable`), hỗ trợ `ETag`/`304` cho HTML, nạp lười `xterm.js` (chỉ tải khi mở tab **SSH Terminal**) và `deploy.js` (chỉ tải khi mở tab **Triển khai Web / App**) cùng gọi song song các API khởi động trên `/vps/`.

Các tác vụ thay đổi hệ thống/cài đặt phần mềm trên cùng một VPS được khóa theo `machine_keys` để không chạy song song nhiều job cài gói trùng nhau trên cùng máy và không tạo nhiều banner thông báo trùng lặp. Nếu người dùng F5 tải lại trang trong khi tác vụ đang chạy, giao diện tự khôi phục banner theo dõi tiến trình và thời gian đã chạy từ server; bấm vào banner đang chạy sẽ mở popup nhật ký chi tiết và cập nhật trực tiếp theo thời gian thực.

Các tài nguyên tĩnh (`.js`, `.css`) dùng `Cache-Control: no-cache, must-revalidate` (và HTML dùng `no-store`) để trình duyệt luôn nhận bản cập nhật giao diện mới nhất ngay khi reload mà không bị kẹt cache cũ.

Nhóm kit **SSL & Certbot** trong Software Center giữ gọn `certbot`, `python3-certbot-dns-cloudflare`, `openssl` và `ca-certificates`. Khi bấm **Xác nhận** trong popup (như **Copy Nginx & SSL giữa các VPS**), lỗi cũ được xóa ngay, nút hiển thị spinner xử lý và đóng popup để theo dõi tiến trình trực tiếp qua banner.

Đã bổ sung tab **SFTP** (`#sftp`) theo mô hình Termius nhiều tab, 2 khung song song (hỗ trợ chuyển đổi **Chế độ 1 khung / 2 khung**, **Đảo khung**, kéo thả/đổi kích thước khung tự do, phóng to từng khung và chế độ toàn màn hình), duyệt thư mục, ẩn/hiện file ẩn, tìm kiếm/sắp xếp, kéo-thả upload với tiến trình, tải xuống file lẻ hoặc `.tar.gz`, truyền file giữa các khung VPS hoặc **Local (máy hiện tại)**, `chmod` trực quan, sửa file text trong popup (chiều cao `66vh`, chiều ngang tự co giãn `660px`–`1180px` theo độ dài dòng nội dung) và nút mở nhanh **SFTP** từ từng khung **SSH Terminal**. [Ảnh SFTP 2 khung](previews/vps-manager/sftp-dual-pane.webp).

Khi mở port trong **Firewall**, ngoài UFW và Oracle Cloud, Manager tự động xử lý rule `REJECT --reject-with icmp-host-prohibited` mặc định trên `iptables` (hoặc chèn rule `ACCEPT` trước `REJECT` nếu UFW đang tắt/chưa cài, kể cả khi chỉ chọn lớp Oracle Cloud, và đồng bộ `firewalld`/`netfilter-persistent`) để port thông ngay từ bên ngoài; các nhãn trạng thái UFW/Oracle hiển thị màu sắc phân biệt (`Mở`, `Giới hạn IP`/`UFW tắt`, `Đóng`/`Chặn`).

Khi **Copy Nginx & SSL giữa các VPS**, `nginx-import` tự kiểm tra Nginx trên VPS đích và tự tạo thư mục `sites-available`, `sites-enabled` hoặc `conf.d` nếu chưa có trước khi ghi file; danh sách **VPS đích** hiển thị nút **Cài Nginx** cho máy chưa cài Nginx (khóa ô tick và tự bỏ qua khi bấm **Chọn tất cả**), bấm biểu tượng mắt (`👁`) để mở popup riêng xem toàn bộ nội dung file `.conf` cỡ lớn kèm nút copy mà không mất các mục đang chọn, đồng thời trạng thái đang mở popup (và VPS nguồn đang chọn) được lưu trong `sessionStorage` để tự mở lại nếu bấm F5; `modal(...)` luôn reset trạng thái `disabled` của nút **Xác nhận** khi mở popup mới. Mọi popup trên toàn bộ VPS Manager (`modal(...)`, bao gồm **Copy giữa các VPS**, **Reload Nginx**, **Thêm tên miền**, **Token Cloudflare**, **Sửa file SFTP**, v.v.) đều lưu trạng thái mở và dữ liệu form đang nhập trong `sessionStorage` để tự khôi phục khi F5, chỉ xóa khi người dùng bấm đóng hoặc xác nhận.

Nút **Reload Nginx** cũng hỗ trợ chọn một hoặc nhiều VPS (hoặc **Chọn tất cả**, chỉ hiện tick/bỏ tick, không hiện dấu `-` trung gian và dùng `.batch-machines-head` tách khỏi `<fieldset>/<legend>` và thu gọn kích thước khu chọn máy chủ đích); chỉ khi tick vào VPS hoặc bấm **Chọn tất cả** giao diện mới kiểm tra ngầm các máy chưa rõ trạng thái rồi tự động disable và bỏ qua các VPS chưa cài Nginx để tránh quét hàng loạt nặng khi vừa mở popup.

Trang `/login` đặt timeout 12 giây khi kiểm tra `/api/auth/status` để không bị kẹt vô hạn ở dòng `Đang kiểm tra phiên đăng nhập…` nếu máy chủ hoặc kết nối qua proxy phản hồi chậm.

Đã tối ưu cấu hình mẫu Nginx ([nginx-manager.conf.example](deploy/nginx-manager.conf.example)) hỗ trợ WebSocket (`Upgrade`/`Connection`, `proxy_read_timeout 3600s`) cho **SSH Terminal**, `client_max_body_size 0` + `proxy_request_buffering off` cho upload **SFTP** lớn và `gzip_proxied any` cho Cloudflare; đồng thời tối ưu mẫu **WebSocket**, **Node.js** và preset **Load Balancer** khi tạo tên miền mới (bắt đầu từ `listen 80;` trước khi cấp SSL bằng Certbot). Trình duyệt cũng tự động **chia nhỏ file thành từng chunk 20 MB** khi tải lên qua **SFTP** và **Docker bundle** để vượt giới hạn 100 MB/request khi bật proxy Cloudflare (đám mây cam). Ngoài ra, [start-web.sh](start-web.sh) bổ sung `--timeout-graceful-shutdown 5` và [pm2.start.json](pm2.start.json) đặt `"kill_timeout": 8000` để `pm2 reload`/`pm2 restart` không bị treo 3 phút khi đang có phiên WebSocket **SSH Terminal** mở; khi chưa cấu hình `MONGO_MANAGER_PUBLIC_URL`, [auth.py](shared/manager_core/auth.py) và [http.py](shared/manager_core/http.py) cho phép truy cập từ bất kỳ domain nào trỏ về máy chủ (chỉ kiểm tra khớp `Origin` host) thay vì chặn `403` chỉ cho `localhost`.

Trong **Triển khai Web / App**, khi nhiều tiến trình PM2 chạy chung một thư mục dự án (ví dụ `3000-cron` và `4003` trong `/home/api_express`), [deploy_worker.py](apps/vps_manager/backend/deploy_worker.py) ưu tiên khớp đúng tên tiến trình PM2 (`service_name`, bỏ qua các fallback sang tiến trình khác cùng thư mục hoặc `.env`/port của tiến trình anh em) và đọc đúng biến `PORT` dạng số thuần từ `pm2 jlist` để không nhận nhầm cổng hay nhãn `PM2 (...)` giữa các ứng dụng.

Ngoài ra, thanh tiêu đề trang trên cả **ZM VPS Manager** ([index.html](apps/vps_manager/frontend/index.html), [app.js](apps/vps_manager/frontend/app.js), [website.js](apps/vps_manager/frontend/website.js), [style.css](apps/vps_manager/frontend/style.css)) và **MongoDB Manager** ([app.js](apps/mongodb_manager/frontend/app.js), [data-explorer.js](apps/mongodb_manager/frontend/data-explorer.js), [styles.css](apps/mongodb_manager/frontend/styles.css)) bổ sung nút mũi tên khung vuông **Quay lại** (`#page-back`, `34×34px` đặt ngay bên trái tiêu đề `<h1>`): **tự động ẩn hoàn toàn** khi chưa có trang trước đó hoặc đang ở các trang tab đầu chọn từ menu sidebar, và **chỉ hiện** khi đi sâu vào tác vụ/trang con từ một trang khác (trên VPS Manager như `Deploy & Web Apps` → **SFTP**, `Nginx & tên miền` → chi tiết site `#domains?site=...`, `Tổng quan VPS` → shortcut mục con hoặc chuyển từ bảng `Máy chủ`; trên MongoDB Manager như `Tổng quan` → `Quản lý thành viên →`, `Chẩn đoán & nâng cấp` → `#upgrade`, `Cài đặt` → `Quản lý người dùng` `#accounts`, hoặc `Dữ liệu` → mở `Collections` của một database trong Data Explorer), giữ thẳng hàng mép trái tiêu đề khi ở tab đầu và khôi phục lịch sử qua `sessionStorage` (`vps-nav-stack`, `mongo-nav-stack`). [Ảnh nút quay lại trên Phiên bản & nâng cấp](previews/mongodb-manager/page-back-upgrade.webp).

Trên `/vps/`, `overviewPage` dùng chung một bộ đếm `_vpsMetricsTimer` (10 giây, tự dừng sau 2 lỗi liên tiếp) để tránh rò rỉ `setInterval` gọi `/metrics` qua SSH trùng lặp, và không tự chạy `?refresh=true` quét toàn bộ gói khi mở tab **Tổng quan VPS** (chỉ quét nền khi mở **Software Center** hoặc bấm **Làm mới**).

Các điểm chọn và hiển thị máy chủ trên **ZM VPS Manager** (bộ chọn máy chủ ở sidebar `#host-picker-btn`/`#host-picker-menu`, bộ chọn VPS trên thanh công cụ **SSH Terminal** và popup **+ Mở nhiều VPS**, bộ chọn VPS trên thanh tiêu đề từng khung **SFTP**, bộ chọn **VPS nguồn**/**VPS đích** trong **Copy Nginx & SSL giữa các VPS**, bảng danh sách **Máy chủ**, popup **Chọn máy chủ SFTP**, popup **Mở tab SSH mới** ở **SSH Terminal** và danh sách tick chọn nhiều máy chủ trong các popup thao tác hàng loạt) dùng chung helper `hostOsMeta`/`hostOsBadge`/`enhanceHostSelect` trong [language.js](apps/vps_manager/frontend/language.js) kết hợp thông tin `os`, `user`, `mode` từ `/api/vps/machines` để hiển thị icon nhận diện hệ điều hành (Ubuntu, Red Hat / Oracle RHEL, Debian, Windows, Local/macOS, Linux) đồng bộ và mở popup chọn máy chủ có tìm kiếm nhanh. Trên màn hình desktop rộng (4K), khung tổng thể `#shell` (cả sidebar, topbar, nội dung chính và footer) của cả **MongoDB Manager** và **ZM VPS Manager** được giới hạn `max-width: 1920px` và căn giữa đồng nhất, với thanh cuộn riêng độc lập cho panel trái (`#sidebar`) và panel phải (`.shell`) (riêng **SSH Terminal** và **SFTP** giữ toàn chiều ngang); đồng thời thanh trên cùng bổ sung bộ chọn **Zoom** (Zoom `Tự động` tự scale `125%` từ `2200px`, `175%` từ `2400px` (như màn `2496×1664`), `200%` từ `3000px` và `300%` từ `3840px` (các màn 4K `3840×2160` và `4480×2520`), cùng các mức `90%`–`350%`, lưu `zm-ui-zoom` trong `localStorage`, hiển thị khi chiều rộng màn hình `>= 1200px`). Ngoài ra, [start-web.sh](start-web.sh) bật `--reload` theo dõi thay đổi mã nguồn trong `apps/`, `shared/`, `gateway/` (`.py`, `.html`, `.js`, `.css`) để tự động nạp lại server khi sửa code. Trang **Chẩn đoán & nâng cấp** (`#diagnostics`) của **MongoDB Manager** bổ sung thẻ **Phiên bản & nâng cấp** đồng bộ dạng 4 thẻ ngang hàng với **Kết nối các node**, **Môi trường VPS** và **Nhật ký MongoDB** để mở nhanh trang kiểm tra tương thích và nâng cấp (`#upgrade`); đồng thời popup xem log/kết quả tác vụ (`openJob`) bổ sung nút **Sao chép** ngay cạnh nút **Đóng**; và popup xác nhận xóa máy chủ (`confirmProfileDeletion`) bổ sung nút **Mở Replica Set →** khi VPS còn nằm trong replica set để chuyển thẳng sang tab **Replica Set** và làm nổi bật đúng node đó. Menu điều hướng bên trái của **ZM VPS Manager** ([index.html](apps/vps_manager/frontend/index.html)) được phân thành 4 nhóm gọn gàng (**Workspace**, **Dịch vụ & Triển khai**, **Truy cập & Bảo mật**, **Hệ thống**) với icon riêng cho **Software Center** và khoảng cách dòng tinh gọn. Ngoài ra, popup **Tài khoản & SSH** ([workspace.js](apps/vps_manager/frontend/workspace.js), [account_worker.py](apps/vps_manager/backend/account_worker.py)) hỗ trợ đặt mật khẩu và bật đăng nhập SSH bằng mật khẩu trực tiếp cho cả tài khoản `root` (không còn giới hạn chỉ user thường dùng SSH key), và popup **Nâng cấp Ubuntu** (`openVpsUpgradeModal`) hỗ trợ chọn một hoặc nhiều VPS (có `machineChoices` với icon OS) để kiểm tra lộ trình và chạy nâng cấp Ubuntu song song kèm theo dõi tiến trình từng máy; khi mở danh sách **Máy chủ** (`#servers`) lần đầu hoặc bấm nút/liên kết chuyển từ **Tổng quan VPS** (`#servers?machine=...`), bảng tự nhảy tới trang chứa VPS đang chọn, làm nổi bật dòng (`selected-node`) kèm nhãn **Đang chọn** và cuộn tới đúng vị trí đó; khi bấm trực tiếp tab **Máy chủ** ở thanh điều hướng hoặc tải lại trang sau khi đã cuộn lên/xuống hay đổi trang, vị trí cuộn (`vps-servers-scroll`) và trang (`vps-servers-page`) được khôi phục lại đúng đoạn đang xem.

Đã bổ sung mục **Deploy & Web Apps** (`#deploy`, [deploy.js](apps/vps_manager/frontend/deploy.js), [deploy_worker.py](apps/vps_manager/backend/deploy_worker.py), [deploy_transfer.py](apps/vps_manager/backend/deploy_transfer.py), [deploy_service.py](apps/vps_manager/backend/deploy_service.py)) trong **ZM VPS Manager** cùng bộ cài **Rust (`rustup` + `cargo`)**, **Deno**, **Java (`openjdk`, `maven`, `gradle`)**, **C# / .NET (`dotnet-sdk`)**, **Ruby (`ruby-full`, `bundler`)**, **pnpm**, **PHP-FPM** và **Composer** (kèm nhóm **Rust & Ngôn ngữ khác**) trong **Software Center**:
- Hỗ trợ wizard triển khai tối giản theo 3 bước **1 Tên & Nguồn code → 2 Cách chạy & Lệnh → 3 Domain & Deploy** (chỉ hiện trường cốt lõi theo ngữ cảnh, gom tùy chọn nâng cao vào mục thu gọn, tự lấy **Tên dự án** và gợi ý thư mục đích từ URL Git — ví dụ `git@github.com:manhgdev/api_express.git` → `api_express` — hoặc tên gói/thư mục tải lên mà không bắt buộc nhập tay, có thẻ tóm tắt trước khi Deploy; ngoài ra khi VPS đã có ứng dụng triển khai, danh sách dự án kèm **STT** `#1`, `#2`… được đẩy lên đầu và khối **Triển khai nhanh theo loại web** tự động chuyển xuống cuối) vào bất kỳ thư mục đích hợp lệ nào trên VPS (tự tách thành thư mục con `/home/<tên-dự-án>` khi chọn thư mục gốc `/home`, `/var/www`, `/opt`, `/srv` qua **Duyệt…** hoặc nhập trực tiếp cho Git/Upload, vẫn cho phép dùng `/home` kèm lớp bảo vệ chống xóa nhầm hoặc `chown` đệ quy vào thư mục người dùng khác, đồng thời popup **Duyệt…** tự lùi về thư mục cha gần nhất khi đường dẫn đích chưa tồn tại và giữ lại `.env` / thư mục chỉ định qua `preserve_paths` khi cập nhật): **Git Clone / Pull** (SSH alias hoặc HTTPS + `GIT_ASKPASS` tạm thời không lưu token vào `.git/config`), **Upload gói `.zip`/`.tar.gz`/`.tgz`/`.tar`** (tải chunk 20 MB qua `/api/vps/deploy/uploads`, hoặc **chọn cả thư mục từ máy** tự đóng gói `.tar` bỏ qua `node_modules`/`.git`; `inspect_archive()` trong [deploy_transfer.py](apps/vps_manager/backend/deploy_transfer.py) đọc các manifest an toàn `<= 256 KiB` và `.env.example` ngay khi tải xong để điền sẵn framework, lệnh cài/build/chạy, khóa `.env` và chọn port trống) và **Thư mục có sẵn trên VPS**.
- Tự động quét nhận diện framework và gợi ý lệnh cài/build/chạy cho nhiều loại web và ngôn ngữ: **Node.js / Bun (API / SSR)** (`npm`/`bun`/`yarn`/`pnpm`), **Frontend SPA** (React, Vite, Vue, Angular, Svelte, Rust Trunk WASM), **Web tĩnh** (`HTML/CSS/JS`, `Hugo`, `MkDocs`, `Jekyll`), **Web Dev Server** (Hot Reload / Vite/Next dev), **Docker Compose**, **Dockerfile**, **Rust** (`cargo` — Actix-web, Axum, Rocket, Poem, Leptos), **Java / Spring Boot** (`Maven` / `Gradle`), **C# / .NET** (`ASP.NET Core`), **Ruby** (`Bundler` / Rails / Puma), **Deno** (`Fresh` / Hono / Oak), **Python** (`.venv` + `pip` cho FastAPI/Django/Flask), **PHP / Laravel** (`composer` + `PHP-FPM`), **Go** và **Custom**.
- Chạy nền bền bỉ qua **PM2** (các lệnh trực tiếp dạng `pm2 start <file.json|ecosystem>` như `pm2 start pm2.api.json` được **chạy thẳng trực tiếp bằng `pm2 start ...`** tại thư mục dự án, không bọc qua `.zm-run.py`/`pm2-runtime`, tự ánh xạ trạng thái/log/control theo tên cấu hình hoặc `pm_cwd`/`pm_id`; các lệnh khác như `bun run start`, `npm run start`, Python/Go vẫn chạy qua `.zm-run.py` tự chuyển thư mục gốc `app_dir`, nạp `.env` theo chuẩn dotenv/Bun — loại bỏ chú thích `#...` cuối dòng không bọc nháy để không làm hỏng URL kết nối database như `MONGODB_URI`, hỗ trợ nháy đơn/nháy kép giữ `#` bên trong + `pm2 save` và tự làm mới `.zm-run.py` khi `Start`/`Restart`), **Systemd service** (`zm-app-*.service` + `journalctl`), **Docker Container**, **Docker Compose** hoặc phục vụ tĩnh qua **Nginx**; tự quét các **port đang sử dụng** trên VPS (`used_ports` qua `ss`/`lsof` + các app đã lưu) để gợi ý port trống tránh trùng lặp (`3000` → `3001`) và cảnh báo ngay cạnh ô port kèm nút chọn nhanh; cập nhật Git qua `FETCH_HEAD` (hỗ trợ đổi branch/tag trên shallow clone và HTTP Git, giữ tối đa 6 dòng cuối thông báo lỗi đa dòng khi lệnh Git/build thất bại thay vì chỉ dòng cuối, đồng thời nút **Deploy / Cập nhật** dùng đúng cờ `clean_git` cho `git reset --hard` thay vì gán nhầm `clean_target` và tự tách cấu hình `/home` chưa clone sang `/home/<tên-dự-án>`), sửa form `+ Thêm VPS` chế độ `local` ([servers.js](apps/vps_manager/frontend/servers.js)) điền hợp lệ `user`/`ssh_auth` mặc định, tự tạo `.venv` khi lệnh build/chạy dùng `.venv/`, truyền biến môi trường `export` xuyên suốt chuỗi lệnh `&&`, ưu tiên tên binary `[[bin]]` trong `Cargo.toml`, kèm **tự cài công cụ thiếu**, **tự gắn tên miền Nginx**, **mở port Firewall** (tự động chuyển sang `iptables` qua `fw-host` khi VPS như Oracle Cloud chưa cài `ufw` thay vì văng lỗi `[Errno 2] 'ufw'`), xem log (tự cuộn xuống cuối, kèm nút **Làm mới** và **Xóa log** trực tiếp qua `DELETE /api/vps/apps/{id}/logs`), điều khiển `Start`/`Stop`/`Restart` (kèm icon SVG đồng bộ trên từng nút thao tác của danh sách ứng dụng và các nút **Quét app chạy tay**, **Nhận tất cả**, **Nhận vào danh sách**, **Cấu hình & Nhận**) và bấm **SFTP** trên từng ứng dụng ([sftp.js](apps/vps_manager/frontend/sftp.js), [deploy.js](apps/vps_manager/frontend/deploy.js)) sẽ mở **chế độ 1 khung** (`singlePane`) nạp thẳng vào đúng thư mục dự án trên VPS. Các trường nhạy cảm `git_token` và `env_content` được bổ sung vào `SECRET_FIELDS` trong [store.py](shared/manager_core/store.py) để mã hóa Fernet trên cả SQLite và MongoDB.

![Giao diện Deploy & Web Apps](previews/vps-manager/deploy-apps.webp)

![Popup Deploy Project mới dạng wizard 3 bước](previews/vps-manager/deploy-modal.webp)

Mục **Máy chủ** ở cả MongoDB Manager (nút **Gán cụm** cạnh **Lấy tên từ VPS**, nút **Copy IP VPS** có icon và ô tìm kiếm máy chủ) và VPS Manager (nút **Copy IP VPS** có icon và **+ Thêm từ Seed list** nền trắng đồng bộ, nút **Gán cụm** đặt cạnh ô tìm kiếm trong **Danh sách máy chủ**, hiển thị đồng bộ tên cụm MongoDB trên từng máy) mở popup chọn máy chủ (có tìm kiếm, lọc theo trạng thái/cụm, đổi cụm trực tiếp từng dòng hoặc tick nhiều máy để **gán hàng loạt**, giới hạn hiển thị 100 mục/lượt và chỉ lưu các máy có thay đổi) mà không làm đổi bố cục bảng hay form máy chủ. Bảng danh sách máy chủ ở cả hai bên đều phân trang `25 / 50 / 100` dòng mỗi trang để tải nhanh khi có hàng nghìn VPS. Popup **Token Cloudflare cho các VPS** mặc định chỉ chọn VPS hiện tại (có sẵn ô **Chọn tất cả** khi cần áp dụng hàng loạt). Trang **Tổng quan VPS** hiển thị kèm địa chỉ IP của VPS ngay cạnh hostname và có popup **Nâng cấp máy chủ** dùng trực tiếp quy trình **Nâng cấp Ubuntu** hoàn chỉnh của MongoDB Manager (`/api/machines/<id>/active-upgrade`, `/api/releases`, `/api/plans`, `/api/jobs`, `/api/jobs/<id>/resume`): kiểm tra lộ trình Ubuntu, kiến trúc, trạng thái APT/dịch vụ trước khi nâng, xác nhận sao lưu và theo dõi tiến trình `%` + reboot qua SSH theo thời gian thực (cùng nút tương ứng ở **Software Center**) hỗ trợ chọn một hoặc nhiều VPS để chạy `upgrade-packages`, `dist-upgrade` (`full-upgrade`) hoặc nâng cấp phiên bản Ubuntu LTS (`ubuntu-release` / `do-release-upgrade`).

Khi cập nhật/đổi tên miền Nginx hoặc điều khiển `Start`/`Restart` cho chính **ZM Manager** từ màn hình **Deploy & Web Apps** (nhận diện thư mục cài đặt có `gateway/app.py` và `apps/vps_manager`), [deploy_worker.py](apps/vps_manager/backend/deploy_worker.py) hoãn bước khởi động lại runtime (`deferred_runtime` / `deferred_control`) để tác vụ ghi trạng thái `succeeded` hoàn tất trước rồi [app.py](apps/vps_manager/backend/app.py) mới gọi `deploy-detach` chạy `deploy-runtime`/`deploy-control` trong phiên nền độc lập (`start_new_session=True`, trễ 3 giây) kết hợp [app.js](apps/vps_manager/frontend/app.js) chờ server khởi động lại thay vì tự ngắt tiến trình giữa tác vụ và báo lỗi `Ứng dụng đã dừng giữa tác vụ. Kiểm tra máy đích trước khi chạy lại.`. Đồng thời, các route gốc `/` ([app.py](apps/mongodb_manager/backend/app.py)) và `/vps/` ([app.py](apps/vps_manager/backend/app.py)) hỗ trợ cả `GET` lẫn `HEAD` (`200 OK` thay vì `405 Method Not Allowed`), `auto_open_ports` trong [firewall_service.py](apps/vps_manager/backend/firewall_service.py) dùng `info.get("ssh_ports") or hint` khi `fw-info` không trả trường `ssh_ports`, và `deploy-run` tự động cấp SSL (`site` `operation="certificate"` hoặc `external-certificate` cho site trong `sites-available` mà không yêu cầu truyền `source`, tái sử dụng chứng chỉ Let's Encrypt khớp domain/wildcard sẵn có trên VPS qua `_find_matching_cert` nếu có, hoặc cấp mới bằng Cloudflare token đã lưu / HTTP-01) khi site mới tạo/chưa có HTTPS để tránh truy cập `https://` bị rơi sang `default_server` của ứng dụng khác trên cổng 443.

Đã bổ sung bộ đóng gói ứng dụng desktop đa nền tảng (macOS & Windows) trong thư mục [desktop/](desktop/): [app.py](desktop/app.py) chạy FastAPI + Uvicorn nội bộ trên `127.0.0.1` (ưu tiên cổng `8765` hoặc tự chọn cổng trống), đặt `ZM_DESKTOP_MODE=1` (không tự đăng xuất theo thời gian/idle và giữ cookie phiên bền vững qua [auth.py](shared/manager_core/auth.py), [http.py](shared/manager_core/http.py)), hỗ trợ chuyển đổi trực tiếp tới máy chủ web đã triển khai (ví dụ `https://vm.zivofly.com`) qua menu **Máy chủ** hoặc nút **Đã có tài khoản? Kết nối máy chủ Web** và nút **Bỏ qua, dùng ngay trên máy này** trên màn hình [account.js](shared/manager_core/frontend/account.js), nhấn **Đăng nhập bằng Google** trên app desktop sẽ tự động mở trình duyệt hệ thống (Chrome/Safari) với `desktop_nonce` và `/api/auth/google/desktop-poll` / `/api/auth/google/desktop-ticket` để tránh lỗi `403 disallowed_useragent` của `WKWebView` rồi tự động đồng bộ phiên và kích hoạt đưa cửa sổ app lên trước qua `focus_app()` (dùng `/usr/bin/open` và `NSRunningApplication` trên macOS, dùng `SetForegroundWindow` / `AttachThreadInput` trên Windows, thử tự đóng tab trình duyệt sau khi hoàn tất, và tự động fallback về đăng nhập trong app nếu không mở được trình duyệt ngoài; tắt cache `immutable`, cho phép `'unsafe-eval'` trong CSP cho cầu nối `pywebview` và gắn `_DESKTOP_BOOT_TAG` khi `ZM_DESKTOP_MODE=1` trong [http.py](shared/manager_core/http.py) & [web_assets.py](shared/manager_core/web_assets.py)), đồng thời bổ sung **Đăng nhập & Liên kết tài khoản Google (OAuth 2.0)** (`/api/auth/google/login`, `/api/auth/google/login?link=1`, `/api/auth/google/callback`, `/api/auth/google/unlink` trong [auth.py](shared/manager_core/auth.py) và [http.py](shared/manager_core/http.py), cấu hình qua biến môi trường `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`/`GOOGLE_ALLOWED_EMAILS` hoặc mục **Google OAuth** trong trang **Quản lý người dùng** [users.js](shared/manager_core/frontend/users.js)) và **Đặt lại mật khẩu qua Email SMTP** (`/api/auth/forgot-email`, `/api/auth/reset-email` khi tài khoản đã có email liên kết), lưu dữ liệu ghi được vào `~/Library/Application Support/ZM Manager` (macOS) / `%APPDATA%\ZM Manager` (Windows) qua `MONGO_MANAGER_DATA` và mở cửa sổ native bằng `pywebview` (kèm `user_agent` chuẩn Safari trên macOS để đăng nhập Google OAuth không bị chặn `disallowed_useragent`); [zm-manager.spec](desktop/zm-manager.spec) đóng gói cùng PyInstaller (kèm icon [icon.icns](desktop/icon.icns) cho macOS và [icon.ico](desktop/icon.ico) cho Windows) thành `dist/ZM Manager.app` + `dist/ZM-Manager-macOS.dmg` qua [build-macos.sh](desktop/build-macos.sh) trên macOS và `dist/ZM Manager/ZM Manager.exe` qua [build-windows.ps1](desktop/build-windows.ps1) khi build trên Windows. Đồng thời, toàn bộ các thẻ `<select>` trên cả **MongoDB Manager** ([styles.css](apps/mongodb_manager/frontend/styles.css), [language.js](apps/mongodb_manager/frontend/language.js)), **ZM VPS Manager** ([manager.css](apps/vps_manager/frontend/manager.css), [style.css](apps/vps_manager/frontend/style.css), [language.js](apps/vps_manager/frontend/language.js)) và trang giới thiệu ([landing.css](shared/manager_core/landing/landing.css), [landing.js](shared/manager_core/landing/landing.js)) được chuẩn hóa `-webkit-appearance: none !important; appearance: none !important;` (cả trên `<select>` lẫn `input[type=search]`, đồng thời [app.py](desktop/app.py) tự tiêm CSS chuẩn hóa khi nạp trang trên WebKit desktop kể cả khi kết nối tới máy chủ web từ xa) kèm icon mũi tên SVG đồng nhất và `padding-right` cố định để hiển thị chuẩn trên macOS WebKit/Safari thay vì giao diện `NSPopUpButton` mặc định.

Biểu tượng web (`/favicon.ico`, `/favicon.svg`, `/vps/favicon.svg`) trong [web_assets.py](shared/manager_core/web_assets.py) và [http.py](shared/manager_core/http.py) cũng được sửa lỗi mã hóa màu `%23` (vốn khiến `/favicon.ico` hiển thị thành ô vuông đen đặc) và thiết kế lại bằng SVG `64×64` sắc nét (nền bo góc gradient xanh ngọc với biểu tượng lá hai tông cho **MongoDB Manager** / `/login` / landing page và dấu nhắc terminal `>_` cho **ZM VPS Manager**), đồng thời liên kết thống nhất từ [login.html](shared/manager_core/frontend/login.html), [landing/index.html](shared/manager_core/landing/index.html), [mongodb_manager/frontend/index.html](apps/mongodb_manager/frontend/index.html), [vps_manager/frontend/index.html](apps/vps_manager/frontend/index.html) và các `manifest.webmanifest`.

Thẻ đăng nhập trên [account.js](shared/manager_core/frontend/account.js) và [styles.css](apps/mongodb_manager/frontend/styles.css) cũng được đổi thương hiệu sang **ZM Manager** (thay cho *MongoDB Manager*) và thu gọn khoảng cách dọc, tăng `padding-top: 12px` cho liên kết *Xem trang giới thiệu* trên [account.js](shared/manager_core/frontend/account.js) và đặt `href="/"`; toàn bộ tiêu đề `<h1>` trên giao diện các trang đã được chuyển sang `<h2>` (kích thước `.page-heading h2` đặt `26px` trên desktop / `25px` trên mobile, `.metric-value` giới hạn tối đa `26px` và `.login-card h1/.login-card h2` đặt `24px`); thanh điều hướng trên trang giới thiệu ([landing/index.html](shared/manager_core/landing/index.html), [landing/landing.css](shared/manager_core/landing/landing.css)) hạ ngưỡng ẩn menu xuống `840px`, mở rộng `.navbar .container` lên `1360px`, chống xuống dòng `.user-pill` / `.ui-zoom-picker`, chỉ hiện `.ui-zoom-picker` từ màn hình lớn `>= 1600px` (tự động `350%` ở màn hình `>= 4400px` như 4480×2520, `300%` ở `>= 3840px` trên cả [landing.js](shared/manager_core/landing/landing.js), [mongodb_manager/frontend/language.js](apps/mongodb_manager/frontend/language.js) và [vps_manager/frontend/language.js](apps/vps_manager/frontend/language.js)) và ẩn dần `.user-pill` (`<= 1360px`) / `.btn-ghost` (`<= 1220px`) khi đã đăng nhập để tránh đè chữ ở `1200px–1440px`, đưa nút mở menu (`☰`) ra góc trái thay vị trí logo trên màn hình nhỏ và giữ nguyên nút **Bắt đầu ngay** hiển thị trên thanh trên cùng; đồng thời bổ sung khối trạng thái `.sidebar-bottom` (*Máy quản trị cục bộ*, *Linux VPS · Nginx · Docker* và popup **Hướng dẫn kết nối VPS**) ở cuối thanh bên **ZM VPS Manager** ([vps_manager/frontend/index.html](apps/vps_manager/frontend/index.html), [vps_manager/frontend/app.js](apps/vps_manager/frontend/app.js)) và bỏ nút `#mobile-mongo` thừa trong sidebar do đã có nút chuyển sang **MongoDB Manager** trên header; đồng thời thu gọn thanh topbar trên giao diện mobile (`<= 680px`) của cả [style.css](apps/vps_manager/frontend/style.css) và [styles.css](apps/mongodb_manager/frontend/styles.css) (giảm padding `6px 12px`, chiều cao hàng nút `.top-actions` `26px`, giữ nút menu `36×36` (`23px`), tiêu đề breadcrumb `16px` và sửa đường dẫn SVG bị cắt đầu của mục **User & Ổ đĩa** trong [vps_manager/frontend/index.html](apps/vps_manager/frontend/index.html)), giữ nguyên nhãn `Tiếng Việt` / `English`.

Giao diện **MongoDB Manager** cũng được chuyển sang đường dẫn `/mongodb/` (cùng `/mongodb/static/...`, song song với `/vps/` của **ZM VPS Manager**), để `/` phục vụ trang cổng/giới thiệu sẵn sàng cho các tích hợp mới trong [mongodb_manager/backend/app.py](apps/mongodb_manager/backend/app.py), [http.py](shared/manager_core/http.py), [account.js](shared/manager_core/frontend/account.js) và thêm endpoint `/api/manager-links` trong [http.py](shared/manager_core/http.py) trả về `{"mongo": "/mongodb/", "vps": "/vps/"}` để bỏ lỗi `404` khi mở **ZM VPS Manager**. Đồng thời, trạng thái `⛶ Toàn màn hình` trên SSH Terminal ([terminal.js](apps/vps_manager/frontend/terminal.js)) và SFTP ([sftp.js](apps/vps_manager/frontend/sftp.js)) được lưu vào `sessionStorage` để giữ nguyên khi F5/tải lại trang; lỗi kết nối SSH/SFTP được chẩn đoán rõ nguyên nhân (VM tắt/ngừng hoạt động, Firewall chặn cổng, từ chối kết nối, sai xác thực, đổi host key) qua `diagnose_ssh_error` trong [ssh_transport.py](shared/manager_core/ssh_transport.py), [terminal.py](apps/vps_manager/backend/terminal.py) và [sftp_service.py](apps/vps_manager/backend/sftp_service.py); các template bố cục SSH Terminal được đồng bộ lên database (`GET`/`POST`/`DELETE /api/vps/terminal-templates` trong [vps_manager/backend/app.py](apps/vps_manager/backend/app.py) và [terminal.js](apps/vps_manager/frontend/terminal.js)) để dùng chung khi đăng nhập từ máy/trình duyệt khác, đồng thời bổ sung nút icon mở danh sách dọc chọn theme Termius (mặc định nền trắng chữ đen *Sáng*, gồm *Sáng*, *Tối*, *Termius*, *Solarized*, *Dracula*) trên thanh công cụ SSH Terminal ([terminal.js](apps/vps_manager/frontend/terminal.js), [style.css](apps/vps_manager/frontend/style.css)), đồng thời căn ngang `.field.checkbox` trong các popup hộp thoại, đồng bộ nền trắng/chữ đen cho `.term-tpl-select` ở theme sáng và đồng bộ nút thu gọn/mở rộng thanh bên (`«`/`»` trên desktop, `☰` trên mobile) ở topbar cả **ZM VPS Manager** lẫn **MongoDB Manager** ([mongodb_manager/frontend/app.js](apps/mongodb_manager/frontend/app.js)); các workspace tài khoản mới đăng ký tự động kế thừa cấu hình lưu trữ **Cloud (MongoDB)** từ workspace gốc (dùng chung database `zm_manager` và cô lập từng workspace theo `_ws` trong [store.py](shared/manager_core/store.py) và [workspaces.py](shared/manager_core/workspaces.py)); với tài khoản User thường, hộp thoại lưu trữ ([session.js](shared/manager_core/frontend/session.js), [storage_api.py](shared/manager_core/storage_api.py)) thêm 3 chế độ chọn (*Dữ liệu chung hệ thống (Cloud)*, *Tự dùng dữ liệu riêng (MongoDB Cloud)*, *Cục bộ (SQLite)*) và chỉ hiển thị *MongoDB URI* / *Tên Database riêng* khi người dùng chọn tự dùng dữ liệu riêng khi hệ thống đang bật Cloud; đồng thời sửa lỗi `currentExplorerPosition()` trong [data-explorer.js](apps/mongodb_manager/frontend/data-explorer.js) khi workspace chưa có cụm MongoDB nào.

Ngoài ra, cấu hình **Google OAuth 2.0** và **Email (SMTP)** đã được gộp chung vào một tab **Google & Email** (`#integrations`, chỉ hiển thị với tài khoản `admin`) nằm dưới mục **Hệ thống** trên cả **ZM VPS Manager** ([vps_manager/frontend/index.html](apps/vps_manager/frontend/index.html), [vps_manager/frontend/app.js](apps/vps_manager/frontend/app.js)) và **MongoDB Manager** ([mongodb_manager/frontend/app.js](apps/mongodb_manager/frontend/app.js)), dùng chung giao diện từ `zmIntegrationsPage` trong [users.js](shared/manager_core/frontend/users.js) (gọn hơn, không lặp nút trong trang **Cài đặt**).

Đồng thời bổ sung workflow GitHub Pages [.github/workflows/pages.yml](.github/workflows/pages.yml) để tự động build và xuất bản trang giới thiệu tĩnh (`shared/manager_core/landing/` + `previews/` + trích xuất `favicon.svg` thuần text từ [web_assets.py](shared/manager_core/web_assets.py) không cần cài thêm thư viện Python, chuyển sang đường dẫn tương đối `./`) lên GitHub Pages khi push nhánh `main`; trên môi trường `.github.io`, [landing.js](shared/manager_core/landing/landing.js) bỏ qua gọi `/api/auth/status` và trỏ các nút đăng nhập về `https://vm.zivofly.com/login`. Ngoài ra, bổ sung workflow phát hành ứng dụng [.github/workflows/release-desktop.yml](.github/workflows/release-desktop.yml) **chỉ chạy khi gắn tag phiên bản `v*.*.*`** (hoặc chạy thủ công `workflow_dispatch`, không chạy khi `git push` thông thường) để tự động truyền `ZM_APP_VERSION` và build trọn bộ `ZM-Manager-<version>-macOS.dmg` ([build-macos.sh](desktop/build-macos.sh), đóng gói kèm shortcut kéo-thả vào `Applications` và bố cục cửa sổ icon view trên máy cục bộ, bỏ qua `osascript` trên CI headless để tránh treo), `ZM-Manager-<version>-Windows.exe` 1 file độc lập ([build-windows.ps1](desktop/build-windows.ps1), PyInstaller `--onefile` trong [zm-manager.spec](desktop/zm-manager.spec)) và `ZM-Manager-<version>-Android.apk` (ứng dụng WebView Android tại [mobile/android/](mobile/android/) kết nối mặc định `https://vm.zivofly.com`, bổ sung mirror Maven Central của Google trong [settings.gradle.kts](mobile/android/settings.gradle.kts) để tránh lỗi `429 Too Many Requests` khi build trên GitHub Actions) rồi đăng lên **GitHub Releases**; đồng thời [desktop/app.py](desktop/app.py) nhúng `desktop/version.json` và bổ sung mục **Máy chủ → Kiểm tra cập nhật…** cho cả macOS & Windows; cả app desktop ([app.py](desktop/app.py)) lẫn Android ([MainActivity.kt](mobile/android/app/src/main/java/com/zm/manager/MainActivity.kt)) đều gắn nhận diện `ZMManagerApp/1.0` / `X-ZM-App` và Android bổ sung cầu nối `openExternal()` để mở trình duyệt ngoài khi **Đăng nhập / Liên kết Google** (dùng `desktop_nonce` + `/api/auth/google/desktop-poll`), còn trên iOS ([WebViewController.swift](mobile/ios/ZMManager/WebViewController.swift), [account.js](shared/manager_core/frontend/account.js), [http.py](shared/manager_core/http.py)) dùng `ASWebAuthenticationSession` với `callbackURLScheme: "zmmanager"` (`callback_scheme=zmmanager` chuyển hướng `zmmanager://auth-done`), cầu nối `zmCloseAuthSession` và tự hủy `authSession` khi `WKWebView` chuyển khỏi `/login` để tự đóng tab trình duyệt và quay lại ứng dụng ngay sau khi đăng nhập Google thành công, đồng thời trên Android ([AndroidManifest.xml](mobile/android/app/src/main/AndroidManifest.xml), [MainActivity.kt](mobile/android/app/src/main/java/com/zm/manager/MainActivity.kt)) dùng `launchMode="singleTask"` kèm `<intent-filter>` scheme `zmmanager` và tự gắn `callback_scheme=zmmanager` trong `openExternal()` để trình duyệt ngoài tự mở quay lại app sau khi đăng nhập Google xong; đồng thời [auth.py](shared/manager_core/auth.py), [http.py](shared/manager_core/http.py) và [account.js](shared/manager_core/frontend/account.js) lưu cờ phiên bền vững (`persistent=True`, không tự đăng xuất theo idle 30 phút hay 8 giờ) kể cả khi kết nối tới máy chủ web từ xa như `https://vm.zivofly.com`.

Toàn bộ ảnh xem trước trong [previews/](previews/) đã được nén tối ưu sang định dạng `.webp` (giảm từ `5.41 MB` xuống `1.62 MB` cho 78 ảnh tiếng Việt, giữ độ nét giao diện) và bổ sung bộ 28 ảnh chụp giao diện tiếng Anh (`*-en.webp`, tổng `808.2 KB`) trong [previews/mongodb-manager/](previews/mongodb-manager/) và [previews/vps-manager/](previews/vps-manager/); [landing.js](shared/manager_core/landing/landing.js) tự động chuyển đổi ảnh Hero, Spotlight, Gallery và Lightbox theo ngôn ngữ `vi`/`en` trên trang giới thiệu. [Ảnh tổng quan tiếng Anh](previews/mongodb-manager/guide-overview-en.webp) · [Ảnh VPS tiếng Anh](previews/vps-manager/server-health-en.webp).

**SSH Terminal** ([terminal.js](apps/vps_manager/frontend/terminal.js), [style.css](apps/vps_manager/frontend/style.css)) đã được bổ sung thanh **bàn phím phụ theo phong cách Termius** (`#term-keybar`) dành cho điện thoại và iPad khi không có bàn phím cứng: tự động hiển thị trên thiết bị cảm ứng hoặc màn hình `<= 1024px` (và có nút `⌨` `#term-keybar-toggle` trên thanh công cụ để bật/tắt thủ công, lưu tùy chọn vào `localStorage`), cung cấp `esc`, `tab`, phím bổ trợ dính `ctrl` và `alt` (chạm 1 lần để áp dụng cho phím kế tiếp trên bàn phím ảo hoặc bàn phím phụ, chạm đúp để khóa `ctrl🔒`/`alt🔒` dùng liên tiếp nhiều tổ hợp, chạm lại để tắt), nút `^C` nhanh, cụm phím mũi tên `← ↓ ↑ →` hỗ trợ nhấn giữ để lặp liên tục, các ký tự hay dùng (`/`, `|`, `~`, `-`, `_`), nút dán `📋` (dùng Clipboard API hoặc tự mở popup nhập của ứng dụng làm fallback), nút `⌨` bật/ẩn bàn phím ảo mà không làm mất focus khi chạm phím, cùng ngăn `fn` mở rộng (`Home`, `End`, `PgUp`, `PgDn`, `Del`, `⇧Tab`, `^D`, `^Z`, `^L`, `^A`, `^E`, `^R`, `^W`, `&`, `$`, `*`, `\`, `;`, `:`, `F1`–`F12`), thiết kế phẳng mảnh cao ~28px để tiết kiệm diện tích, đồng thời theo dõi `visualViewport` để tự co chiều cao toàn màn hình (khóa cuộn trang nền qua `body:has(.term-shell.is-fullscreen)` và `overscroll-behavior: none` để tránh hiện tượng nảy lò xo / lệch thanh phím trên iOS Safari) hoặc neo thanh phím ngay phía trên bàn phím ảo khi bàn phím xuất hiện, và bỏ lề thừa quanh khung terminal trên màn hình nhỏ (`<= 900px` / `<= 680px`), ẩn các tay nắm kéo/co góc trên màn hình nhỏ và luôn giữ khung đơn (`1` pane) chiếm trọn `100% × 100%` để tránh chạm nhầm làm co nhỏ terminal. [Ảnh bàn phím phụ Terminal trên Mobile/iPad](previews/vps-manager/ssh-terminal-mobile-keybar.webp).

Trên màn hình đăng nhập ([account.js](shared/manager_core/frontend/account.js), [auth.py](shared/manager_core/auth.py), [http.py](shared/manager_core/http.py)), bổ sung ô chọn **Giữ đăng nhập 7 ngày (không tự đăng xuất)** (`remember`) cho cả đăng nhập thường, đăng ký/khởi tạo và đăng nhập Google OAuth: khi được chọn, phiên đăng nhập và cookie có thời hạn 7 ngày (`REMEMBER_SESSION_AGE = 604800s`) và bỏ qua giới hạn tự đăng xuất sau 30 phút không hoạt động (`no_idle=True`), còn mặc định vẫn giữ ngưỡng 30 phút như trước.

Đồng thời bổ sung trang **Chính sách bảo mật** công khai tách riêng bản tiếng Việt (`?lang=vi`) và tiếng Anh (`?lang=en`, tự đồng bộ theo `mongo-manager-language` kèm nút chuyển `VI`/`EN`) tại `/privacy` ([privacy.html](shared/manager_core/landing/privacy.html), [http.py](shared/manager_core/http.py)), gắn liên kết dưới footer của [VPS Manager](apps/vps_manager/frontend/index.html), [MongoDB Manager](apps/mongodb_manager/frontend/index.html), [trang giới thiệu](shared/manager_core/landing/index.html) và màn hình đăng nhập (kèm icon SVG đồng bộ cho **Đăng ký tài khoản mới**, **Quên mật khẩu?**, **Đã có tài khoản? Đăng nhập**, **Quay lại đăng nhập**, **Trang giới thiệu** và **Chính sách bảo mật** trong [account.js](shared/manager_core/frontend/account.js) / [login.html](shared/manager_core/frontend/login.html), căn giữa và giữ `.text-button` trên 1 hàng gọn trong [styles.css](apps/mongodb_manager/frontend/styles.css)), cùng nút **Xem thử giao diện (Demo)** ngay trên màn hình đăng nhập ([account.js](shared/manager_core/frontend/account.js), cho phép vào chế độ Demo trên `/vps/` và `/mongodb/` mà không cần tạo tài khoản) phục vụ quá trình xét duyệt App Store & Google Play.

Đã thiết kế lại cả hai ứng dụng di động [mobile/ios/](mobile/ios/) và [mobile/android/](mobile/android/) đạt chuẩn phát hành **App Store** và **CH Play**, đồng thời tối ưu tốc độ mở trang: trên **iOS** loại bỏ hoàn toàn can thiệp private `WKContentView` và `NSAllowsArbitraryLoads`, chuyển sang `NSAllowsLocalNetworking`, đặt `ITSAppUsesNonExemptEncryption = false` trong [Info.plist](mobile/ios/ZMManager/Info.plist), dùng `ASWebAuthenticationSession` cho Google OAuth, `URLCache` (`50 MB` RAM / `200 MB` disk), pre-warm kết nối `HEAD`, hiển thị màn hình chờ mượt + thanh tiến trình `2pt`, hỗ trợ danh sách hồ sơ máy chủ và khóa **Face ID / Mật mã** (`LocalAuthentication`); trên **Android** nâng `compileSdk`/`targetSdk = 35`, bật R8 `isMinifyEnabled`/`isShrinkResources` kèm [proguard-rules.pro](mobile/android/app/proguard-rules.pro), cấu hình `network_security_config.xml` (ưu tiên HTTPS, chỉ cho phép HTTP cục bộ), đặt `allowBackup="false"` trong [AndroidManifest.xml](mobile/android/app/src/main/AndroidManifest.xml), hỗ trợ ký Keystore qua biến môi trường (`ZM_KEYSTORE_*`) và xuất thêm `.aab` (`bundleRelease` cho CH Play) trong [.github/workflows/release-desktop.yml](.github/workflows/release-desktop.yml), bổ sung icon `ic_launcher.png`, pre-warm kết nối, thanh tiến trình `2dp` + khóa sinh trắc học (`androidx.biometric`). Đồng thời cân chỉnh lại CSS mobile (`<= 680px` và thiết bị cảm ứng `pointer: coarse` tới `1024px`, gồm cả iPhone Pro Max xoay ngang và iPad) trong [styles.css](apps/mongodb_manager/frontend/styles.css), [style.css](apps/vps_manager/frontend/style.css), [language.js](apps/mongodb_manager/frontend/language.js) và [language.js](apps/vps_manager/frontend/language.js): tăng cỡ nút menu/tiêu đề `.breadcrumb` (`18px`), thu gọn `.page-heading h2` (`20px`) và `.metric-value` (`18px`) để thẻ trạng thái *Đã kết nối* cân đối hơn, rút gọn chọn ngôn ngữ thành `VI` / `EN`, rút gọn nút chuyển ứng dụng thành `VPS ↗` / `← Mongo` và thu gọn nút *Xem thử giao diện* / *Đăng xuất* thành icon trên **1 hàng duy nhất (`48px`)** và thu gọn kích thước toàn bộ các nút bấm trên mọi tab (`.page-heading .actions .button`, `.panel-head .actions .button`, `.vps-section-actions .button`, `.sc-toolbar-actions .button`, `.docker-panel header .actions .button`, `.deploy-app-actions .button`, `.fw-actions .button`, `.sftp-top-actions .button`, `.button-row .button`, `.term-controls .button`) xuống `24px–26px` trên mobile, ẩn tiêu đề `.page-heading h2` lặp lại trên mobile (vì đã có tên trang trên thanh topbar, giữ lại dòng mô tả nhỏ `.page-heading p` `11px`), đồng thời cho phép `.sftp-top-actions` và `.deploy-lang-tabs` cuộn ngang gọn trên 1 hàng thay vì tràn/xuống nhiều dòng, giữ `.deploy-summary-grid` 3 thẻ thống kê trên **1 hàng ngang gọn** (`repeat(3,minmax(0,1fr))`, `10.5px` / `17px`), thu gọn bộ lọc `.deploy-filters`, `.vps-facts` (3 cột), `.vps-shortcuts` & `.deploy-preset-strip` (2 cột), `.stack-grid` (2 cột từ `>= 681px`), cho phép xuống dòng gọn trên `.sc-modes`, `.term-controls`, `.term-snippets` & `.sftp-top-actions` (không cắt mất nút trên mobile/tablet), căn giữa dọc chữ trong `.language-picker` (`line-height: 28px`), thu gọn `.panel-head`/`.panel-body` (`10px 12px`) trên cả [style.css](apps/vps_manager/frontend/style.css) và [styles.css](apps/mongodb_manager/frontend/styles.css) (`.metrics` và `.cards.diag-cards` 2 cột gọn, `.card` `12px`, `.table-wrap` `max-width: 100%` chống cắt bảng ở tablet, giữ `td .actions`/`td .button-row` trên 1 hàng ngang `flex-wrap: nowrap` để các nút hành động bảng máy chủ không bị xếp dọc nhiều dòng), rút gọn các cảnh báo `fwWarnings` trong [firewall.js](apps/vps_manager/frontend/firewall.js), và đặt hai nút **Sửa** – **Xóa** cạnh nhau trong [deploy.js](apps/vps_manager/frontend/deploy.js).

Ngoài ra, `detect_from_files` trong [deploy_worker.py](apps/vps_manager/backend/deploy_worker.py) đã hỗ trợ `requirements-web.txt`, dùng `.venv/bin/python -m pip` (tránh lỗi `bad interpreter` khi thư mục `.venv` từng đổi tên) và nhận diện dự án `zm-manager` (`gateway/app.py` + `apps/vps_manager`) là `python` / `FastAPI (ZM Manager)` chạy cổng `8765` (`nginx_kind="proxy"`) thay vì rơi về `Web tĩnh`, `deploy_status` (`cwd_to_port`) và `deploy_discover` (`_DISCOVER_SKIP_PROCS`) bỏ qua tiến trình daemon `PM2` (`PM2 God`) để tránh gán nhầm cổng/domain của ứng dụng khác theo `cwd` khởi chạy PM2, `_scan_nginx_vhosts` chỉ đọc cấu hình Nginx đang bật (`sites-enabled` và `conf.d`) thay vì đọc cả site đã tắt trong `sites-available`, đồng thời `deploy_discover_apps` trong [app.py](apps/vps_manager/backend/app.py) truyền kèm `start_cmd`/`port` của các app đang quản lý và `deploy_discover` dùng `matched_pm2_names` kèm đối chiếu cặp `(target_dir, port)` của cùng một ứng dụng (`existing_dir_ports`) để phát hiện đầy đủ các tiến trình PM2 chạy cùng thư mục (như `3000-cron`, `3001-socket`) trong khi không quét trùng tiến trình của app đã quản lý (như `mongodb-manager` trùng với `zm-manager`); trên giao diện [deploy.js](apps/vps_manager/frontend/deploy.js), khi tạo mới dự án trong wizard **Deploy Project mới**, các ô **Lệnh cài dependencies**, **Lệnh Build**, **Lệnh khởi chạy** và **Port ứng dụng** được để trống (chỉ hiển thị gợi ý `placeholder`) thay vì điền sẵn giá trị mặc định.
