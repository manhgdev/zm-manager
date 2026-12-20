"""Local-only administrator setup. Password is read from a hidden terminal prompt."""
import argparse
import getpass
import os
import re
import secrets
from pathlib import Path

from shared.manager_core.auth import Auth, password_hash, private_json, public_origin, validate_password
from shared.manager_core.store import Store


def main():
    parser = argparse.ArgumentParser(description='Cấu hình MongoDB Manager trên máy chạy ứng dụng')
    parser.add_argument('--data-dir', default=os.environ.get('MONGO_MANAGER_DATA', str(Path(__file__).resolve().parents[3] / '.web-data')))
    sub = parser.add_subparsers(dest='command', required=True)
    init_cmd = sub.add_parser('init-admin', help='Khởi tạo tài khoản quản trị với mật khẩu ngẫu nhiên mạnh khi chưa có admin')
    init_cmd.add_argument('--username', default='admin', help='Tên đăng nhập quản trị ban đầu (mặc định: admin)')
    admin = sub.add_parser('create-admin')
    admin.add_argument('--username', required=True)
    admin.add_argument('--replace', action='store_true', help='Đặt lại tài khoản và vô hiệu hóa các phiên cũ sau khi restart')
    domain = sub.add_parser('configure-domain')
    domain.add_argument('--url', required=True, help='https://mongo.example.com; dùng local để trở về localhost')
    sub.add_parser('set-mongo-password', help='Cập nhật mật khẩu MongoDB mới vào storage_config.json sau khi đổi mật khẩu DB')
    args = parser.parse_args()
    directory = Path(args.data_dir).expanduser().resolve()
    if args.command == 'init-admin':
        if not re.fullmatch(r'[A-Za-z0-9_.-]{1,80}', args.username):
            parser.error('Username chỉ gồm chữ, số, dấu chấm, gạch ngang hoặc gạch dưới.')
        store = Store(directory, app_name='mongo')
        auth = Auth(store)
        if auth.enabled:
            print('Tài khoản quản trị đã tồn tại; bỏ qua init-admin.')
            return
        generated = secrets.token_urlsafe(18)
        _, code = auth.create_user(args.username, generated, role='admin', created_by='cli-init', workspace_id='default')
        print(f'Đã khởi tạo Admin "{args.username}" với mật khẩu ngẫu nhiên: {generated}')
        print(f'Mã khôi phục (chỉ hiển thị một lần): {code}')
        print('Hãy đăng nhập và đổi mật khẩu ngay lập tức.')
        return
    if args.command == 'create-admin':
        if not re.fullmatch(r'[A-Za-z0-9_.-]{1,80}', args.username):
            parser.error('Username chỉ gồm chữ, số, dấu chấm, gạch ngang hoặc gạch dưới.')
        path = directory / 'admin.json'
        store = Store(directory, app_name='mongo')
        users = store.all('users')
        existing = next((u for u in users if u.get('workspace_id') == 'default' and u.get('role') == 'admin'), None)
        if (path.exists() or existing) and not args.replace:
            parser.error('Tài khoản đã tồn tại. Dùng --replace khi chủ động đặt lại.')
        password = getpass.getpass('Mật khẩu quản trị (>= 12 ký tự): ')
        try:
            validate_password(password, role='admin', username=args.username)
        except ValueError as exc:
            parser.error(str(exc))
        if getpass.getpass('Nhập lại mật khẩu: ') != password:
            parser.error('Hai lần nhập chưa khớp.')
        if any(u['username'].lower() == args.username.lower() and u != existing for u in users):
            parser.error('Tên đăng nhập đã được sử dụng.')
        if existing:
            # Explicit local reset, never inferred from a changed admin.json file.
            updated = store.update_fields('users', existing['id'], {
                'username': args.username, 'username_key': args.username.lower(),
                'password_hash': password_hash(password), 'recovery_hash': '',
                'email_reset_hash': '', 'email_reset_expires': 0, 'active': True,
            })
            if not updated:
                parser.error('Không cập nhật được tài khoản quản trị.')
            Auth(store)._sync_admin_json(updated)
        elif users:
            Auth(store).create_user(args.username, password, role='admin', workspace_id='default')
        else:
            private_json(path, {'username': args.username, 'password_hash': password_hash(password)})
            Auth(store)
        print('Đã tạo tài khoản quản trị. Khởi động lại ứng dụng để áp dụng.')
    elif args.command == 'set-mongo-password':
        from urllib.parse import quote, urlsplit, urlunsplit
        from shared.manager_core.store import test_mongo_storage

        store = Store(directory, app_name='mongo')
        cfg = store._effective_cfg(store._read_config())
        old_uri = store._decrypt_uri(cfg)
        if not old_uri:
            parser.error('Chưa cấu hình MongoDB trong storage_config.json.')
        parts = urlsplit(old_uri)
        user = parts.username or ''
        new_pw = getpass.getpass(f'Mật khẩu MongoDB mới cho user "{user}": ')
        if not new_pw:
            parser.error('Mật khẩu không được để trống.')
        hostpart = parts.netloc.rsplit('@', 1)[-1]
        new_netloc = f"{quote(user, safe='')}:{quote(new_pw, safe='')}@{hostpart}"
        new_uri = urlunsplit((parts.scheme, new_netloc, parts.path, parts.query, parts.fragment))
        db_name = cfg.get('database') or 'zm_manager'
        test_mongo_storage(new_uri, db_name)
        store.save_storage_config('mongodb', new_uri, db_name, scope='both')
        print(f'Đã xác thực và lưu mật khẩu MongoDB mới cho database "{db_name}". Khởi động lại Manager để áp dụng.')
    else:
        origin = '' if args.url == 'local' else public_origin(args.url)
        if origin and not (directory / 'admin.json').exists():
            parser.error('Tạo tài khoản quản trị trước khi cấu hình domain.')
        private_json(directory / 'deployment.json', {'public_url': origin})
        print('Đã lưu chế độ ' + (origin or 'localhost') + '. Khởi động lại ứng dụng để áp dụng.')


if __name__ == '__main__':
    main()
