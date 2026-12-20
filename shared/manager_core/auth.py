"""Multi-user authentication, RBAC (admin, manager, user), scrypt password hash, opaque server-side sessions."""
import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit
from uuid import uuid4

SESSION_AGE = 8 * 3600
IDLE_AGE = 30 * 60
REMEMBER_SESSION_AGE = 7 * 24 * 3600
DESKTOP_SESSION_AGE = 10 * 365 * 24 * 3600
ROLES = ("admin", "manager", "user")
ROLE_LEVEL = {"user": 1, "manager": 2, "admin": 3}
USERNAME_RE = re.compile(r"^[A-Za-z0-9_.-]{1,80}$")
MIN_USER_PASSWORD_LEN = 8
MIN_ADMIN_PASSWORD_LEN = 12
MIN_RECOVERY_PIN_LEN = 8
MAX_EMAIL_RESET_ATTEMPTS = 5
RATE_WINDOW_SECONDS = 900
RESERVED_SELF_REGISTER_USERNAMES = frozenset({
    "admin", "administrator", "root", "system", "superuser", "sysadmin", "operator", "owner",
})
COMMON_WEAK_PASSWORDS = frozenset({
    "123456", "12345678", "123456789", "1234567890", "password", "password1",
    "password123", "admin", "admin123", "admin1234", "admin123456", "qwerty",
    "qwerty123", "qwertyuiop", "letmein", "welcome", "11111111", "00000000",
    "abc12345", "iloveyou", "changeme", "root1234", "mongodb123", "zmmanager",
})


class RateLimitError(PermissionError):
    """Raised when an authentication or recovery endpoint exceeds its rate limit."""


def validate_password(password: str, *, role: str = "user", username: str = "") -> None:
    min_len = MIN_ADMIN_PASSWORD_LEN if role == "admin" else MIN_USER_PASSWORD_LEN
    if not isinstance(password, str) or len(password) < min_len or len(password) > 1000:
        if role == "admin":
            raise ValueError(f"Mật khẩu Admin cần từ {MIN_ADMIN_PASSWORD_LEN} đến 1000 ký tự.")
        raise ValueError(f"Mật khẩu cần từ {MIN_USER_PASSWORD_LEN} đến 1000 ký tự.")
    stripped = password.strip()
    if not stripped or len(set(password)) <= 1:
        raise ValueError("Mật khẩu quá đơn giản. Hãy chọn mật khẩu khó đoán hơn.")
    low = stripped.lower()
    if low in COMMON_WEAK_PASSWORDS:
        raise ValueError("Mật khẩu nằm trong danh sách mật khẩu yếu phổ biến. Hãy chọn mật khẩu khác.")
    if username and low == username.strip().lower():
        raise ValueError("Mật khẩu không được trùng với tên đăng nhập.")


def is_desktop_mode() -> bool:
    return os.environ.get("ZM_DESKTOP_MODE") == "1"


def cookie_max_age(persistent: bool = False, remember: bool = False) -> int:
    if is_desktop_mode() or persistent:
        return DESKTOP_SESSION_AGE
    return REMEMBER_SESSION_AGE if remember else SESSION_AGE


def _session_expired(session: dict, now: float) -> bool:
    if is_desktop_mode() or session.get('persistent'):
        return False
    if session['expires'] <= now:
        return True
    if session.get('no_idle'):
        return False
    return session['seen'] + IDLE_AGE <= now


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def password_hash(password):
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=32768, r=8, p=1, maxmem=64 * 1024**2)
    return 'scrypt$' + base64.b64encode(salt).decode() + '$' + base64.b64encode(digest).decode()


def password_matches(password, encoded):
    try:
        kind, salt, expected = encoded.split('$')
        if kind != 'scrypt':
            return False
        actual = hashlib.scrypt(password.encode(), salt=base64.b64decode(salt), n=32768, r=8, p=1, maxmem=64 * 1024**2)
        return hmac.compare_digest(actual, base64.b64decode(expected))
    except (ValueError, TypeError):
        return False


def private_json(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    os.chmod(path.parent, 0o700)
    temporary = path.with_name(path.name + '.' + secrets.token_hex(8))
    try:
        fd = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, 'w') as stream:
            json.dump(value, stream)
        os.replace(temporary, path)
    finally:
        temporary.unlink(missing_ok=True)


def public_origin(value):
    if not value:
        return ''
    parsed = urlsplit(value)
    if parsed.scheme != 'https' or not parsed.hostname or parsed.username or parsed.password or parsed.path not in ('', '/') or parsed.query or parsed.fragment:
        raise ValueError('Public URL phải là https://ten-mien, không kèm path hay thông tin đăng nhập.')
    if parsed.hostname in {'localhost', '127.0.0.1', '::1'}:
        raise ValueError('Public URL cần tên miền HTTPS của VPS.')
    return 'https://' + parsed.netloc.lower()


def public_user(user: dict) -> dict:
    return {
        "id": user["id"],
        "username": user["username"],
        "role": user.get("role", "user"),
        "active": bool(user.get("active", True)),
        "workspace_id": user.get("workspace_id", "default"),
        "created_at": user.get("created_at", ""),
        "created_by": user.get("created_by", ""),
        "email": user.get("email", ""),
        "google_linked": bool(user.get("google_sub")),
    }


class Auth:
    def __init__(self, store):
        self.store = store
        self.lock = threading.Lock()
        self.failures = {}
        self._sync_legacy_admin()

        deployment = store.directory / 'deployment.json'
        settings = json.loads(deployment.read_text()) if deployment.exists() else {}
        self.origin = public_origin(os.environ.get('MONGO_MANAGER_PUBLIC_URL', settings.get('public_url', '')))
        if self.origin and not self.enabled:
            raise RuntimeError('Cần tạo tài khoản quản trị bằng python -m web.manage create-admin trước khi bật domain.')
        self.cookie = '__Host-mongo_manager' if self.origin else 'mongo_manager_session'

        self.settings_path = store.directory / 'system_settings.json'
        self._prune_sessions()

    def _sync_legacy_admin(self):
        path = self.store.directory / 'admin.json'
        # A local bootstrap file can be older than a shared or migrated database.
        if not path.exists() or self.store.all('users'):
            return
        raw = path.read_bytes()
        legacy = json.loads(raw)
        self.store.save('users', {
            'username': legacy['username'],
            'username_key': legacy['username'].strip().lower(),
            'password_hash': legacy['password_hash'],
            'recovery_hash': legacy.get('recovery_hash', ''),
            'role': 'admin',
            'active': True,
            'workspace_id': 'default',
            'created_at': _now_iso(),
            'created_by': 'system',
            'legacy_digest': hashlib.sha256(raw).hexdigest(),
        }, uuid4().hex)

    def _prune_sessions(self):
        now = time.time()
        users_by_id = {u['id']: u for u in self.store.all('users')}
        for session in self.store.all('sessions'):
            user = users_by_id.get(session.get('user_id'))
            if (
                _session_expired(session, now)
                or user is None
                or not user.get('active', True)
                or session.get('version') != self.user_version(user)
            ):
                self.store.delete('sessions', session['id'])

    @property
    def admin(self):
        return next((u for u in self.store.all('users') if u.get('role') == 'admin' and u.get('active', True)), None)

    @property
    def enabled(self):
        return any(u.get('role') == 'admin' and u.get('active', True) for u in self.store.all('users'))

    def _prune_failures(self, now: float):
        cutoff = now - RATE_WINDOW_SECONDS
        pruned = {}
        for k, times in self.failures.items():
            recent = [t for t in times if t > cutoff]
            if recent:
                pruned[k] = recent
        if len(pruned) > 5000:
            items = sorted(pruned.items(), key=lambda kv: kv[1][-1])
            pruned = dict(items[-4000:])
        self.failures = pruned

    def _is_rate_limited(self, scope: str, client_ip: str, identifier: str, now: float, *, limit: int = 5, ip_limit: int = 50) -> bool:
        self._prune_failures(now)
        key = (scope, client_ip, identifier)
        recent = self.failures.get(key, [])
        ip_total = sum(len(v) for k, v in self.failures.items() if k[0] == scope and k[1] == client_ip)
        return len(recent) >= limit or ip_total >= ip_limit

    def _record_failure(self, scope: str, client_ip: str, identifier: str, now: float):
        key = (scope, client_ip, identifier)
        self.failures[key] = self.failures.get(key, []) + [now]

    def _clear_failures(self, scope: str, client_ip: str, identifier: str):
        self.failures.pop((scope, client_ip, identifier), None)

    @property
    def allow_registration(self) -> bool:
        if not self.settings_path.exists():
            return False
        try:
            data = json.loads(self.settings_path.read_text())
            return bool(data.get('allow_registration', False))
        except Exception:
            return False

    def set_allow_registration(self, allow: bool):
        private_json(self.settings_path, {'allow_registration': bool(allow)})

    def google_config(self) -> dict:
        env_id = os.environ.get('GOOGLE_CLIENT_ID', '').strip()
        env_secret = os.environ.get('GOOGLE_CLIENT_SECRET', '').strip()
        env_allowed = os.environ.get('GOOGLE_ALLOWED_EMAILS', '').strip()
        if env_id and env_secret:
            return {
                'enabled': True,
                'client_id': env_id,
                'client_secret': env_secret,
                'allowed_emails': env_allowed,
                'from_env': True,
            }
        try:
            rec = self.store.get('oauth', 'google')
        except KeyError:
            rec = {}
        cid = str(rec.get('client_id') or '').strip()
        csec = str(rec.get('secret') or '').strip()
        allowed = str(rec.get('allowed_emails') or '').strip()
        return {
            'enabled': bool(cid and csec),
            'client_id': cid,
            'client_secret': csec,
            'allowed_emails': allowed,
            'from_env': False,
        }

    def set_google_config(self, client_id: str, client_secret: str | None = None, allowed_emails: str = '') -> dict:
        cid = (client_id or '').strip()
        try:
            existing = self.store.get('oauth', 'google')
        except KeyError:
            existing = {}
        secret = (client_secret or '').strip() if client_secret is not None else ''
        if not secret and cid:
            secret = str(existing.get('secret') or '').strip()
        if not cid:
            secret = ''
        rec = {
            'id': 'google',
            'client_id': cid,
            'secret': secret,
            'allowed_emails': (allowed_emails or '').strip(),
        }
        self.store.save('oauth', rec, 'google')
        return self.google_config()

    def login_with_google(self, sub: str, email: str, name: str = '', persistent: bool = False, remember: bool = False) -> tuple[str, dict]:
        clean_email = (email or '').strip().lower()
        clean_sub = (sub or '').strip()
        if not clean_email or not clean_sub:
            raise ValueError('Thiếu thông tin email hoặc định danh Google.')
        cfg = self.google_config()
        allowed_raw = cfg.get('allowed_emails', '')
        allowed_items = [item.strip().lower() for item in re.split(r'[,\s;]+', allowed_raw) if item.strip()]
        if allowed_items:
            domain = '@' + clean_email.split('@', 1)[1] if '@' in clean_email else ''
            if clean_email not in allowed_items and domain not in allowed_items:
                raise PermissionError('Email Google này không nằm trong danh sách được phép đăng nhập.')
        with self.lock:
            now = time.time()
            users = self.store.all('users')
            user = next((u for u in users if u.get('google_sub') and u.get('google_sub') == clean_sub), None)
            if user is None:
                user = next(
                    (
                        u for u in users
                        if (u.get('email') and u.get('email', '').lower() == clean_email)
                        or u.get('username', '').lower() == clean_email
                    ),
                    None,
                )
                if user is not None and user.get('google_sub') and user.get('google_sub') != clean_sub:
                    raise PermissionError('Tài khoản này đã được liên kết với một định danh Google khác.')
            if user is not None:
                if not user.get('active', True):
                    raise PermissionError('Tài khoản đã bị vô hiệu hóa.')
                changed = False
                if not user.get('google_sub'):
                    user['google_sub'] = clean_sub
                    changed = True
                if user.get('email') != clean_email:
                    user['email'] = clean_email
                    changed = True
                if changed:
                    self.store.save('users', user, user['id'])
            else:
                if not self.enabled:
                    raise PermissionError('Hệ thống chưa có tài khoản quản trị. Hãy tạo Admin trước khi đăng nhập Google.')
                if not self.allow_registration and not allowed_items:
                    raise PermissionError('Tài khoản Google này chưa được cấp quyền truy cập.')
                role = 'user'
                workspace_id = f'u_{uuid4().hex[:12]}'
                username = clean_email[:80]
                if any(u.get('username', '').lower() == username.lower() for u in users):
                    username = f"{clean_email.split('@', 1)[0][:60]}-{uuid4().hex[:6]}"
                user = {
                    'id': str(uuid4()),
                    'username': username,
                    'email': clean_email,
                    'google_sub': clean_sub,
                    'display_name': (name or '').strip()[:80],
                    'role': role,
                    'workspace_id': workspace_id,
                    'created_at': _now_iso(),
                    'created_by': 'google-oauth',
                    'password_hash': password_hash(secrets.token_urlsafe(32)),
                    'recovery_hash': '',
                    'active': True,
                }
                self.store.save('users', user, user['id'])
            return self._issue_session(user, now, persistent=persistent, remember=remember)

    def link_google_account(self, user_id: str, sub: str, email: str) -> dict:
        clean_sub = (sub or '').strip()
        clean_email = (email or '').strip().lower()
        if not clean_sub or not clean_email:
            raise ValueError('Thiếu thông tin email hoặc định danh Google.')
        with self.lock:
            users = self.store.all('users')
            target = next((u for u in users if u.get('id') == user_id), None)
            if target is None:
                raise KeyError('Không tìm thấy tài khoản để liên kết.')
            conflict = next(
                (
                    u for u in users
                    if u.get('id') != user_id
                    and (u.get('google_sub') == clean_sub or (u.get('email') or '').lower() == clean_email)
                ),
                None,
            )
            if conflict is not None:
                if conflict.get('created_by') == 'google-oauth' and conflict.get('role') == 'user':
                    for s in self.store.all('sessions'):
                        if s.get('user_id') == conflict.get('id'):
                            self.store.delete('sessions', s['id'])
                    self.store.delete('users', conflict['id'])
                else:
                    raise ValueError(f"Tài khoản Google {clean_email} đã được liên kết với '{conflict.get('username')}'.")
            target['google_sub'] = clean_sub
            target['email'] = clean_email
            self.store.save('users', target, target['id'])
            return public_user(target)

    def unlink_google_account(self, user_id: str) -> dict:
        with self.lock:
            target = self.get_user(user_id)
            if target is None:
                raise KeyError('Không tìm thấy tài khoản.')
            target['google_sub'] = ''
            target['email'] = ''
            self.store.save('users', target, target['id'])
            return public_user(target)

    def smtp_config(self) -> dict:
        env_host = os.environ.get('SMTP_HOST', '').strip()
        env_user = os.environ.get('SMTP_USER', '').strip()
        env_pass = os.environ.get('SMTP_PASSWORD', '').strip()
        env_port = int(os.environ.get('SMTP_PORT', '587') or '587')
        env_from = os.environ.get('SMTP_FROM', '').strip()
        if env_host and env_user and env_pass:
            return {
                'enabled': True,
                'host': env_host,
                'port': env_port,
                'user': env_user,
                'password': env_pass,
                'from_email': env_from or env_user,
                'from_env': True,
            }
        try:
            rec = self.store.get('oauth', 'smtp')
        except KeyError:
            rec = {}
        host = str(rec.get('host') or '').strip()
        port = int(rec.get('port') or 587)
        user = str(rec.get('user') or '').strip()
        pwd = str(rec.get('secret') or '').strip()
        from_email = str(rec.get('from_email') or '').strip() or user
        return {
            'enabled': bool(host and user and pwd),
            'host': host,
            'port': port,
            'user': user,
            'password': pwd,
            'from_email': from_email,
            'from_env': False,
        }

    def set_smtp_config(self, host: str, port: int, user: str, password: str | None = None, from_email: str = '') -> dict:
        clean_host = (host or '').strip()
        clean_user = (user or '').strip()
        clean_port = max(1, min(65535, int(port or 587)))
        try:
            existing = self.store.get('oauth', 'smtp')
        except KeyError:
            existing = {}
        secret = (password or '').strip() if password is not None else ''
        if not secret and clean_host and clean_user:
            secret = str(existing.get('secret') or '').strip()
        if not clean_host or not clean_user:
            secret = ''
        self.store.save('oauth', {
            'id': 'smtp',
            'host': clean_host,
            'port': clean_port,
            'user': clean_user,
            'secret': secret,
            'from_email': (from_email or '').strip() or clean_user,
        }, 'smtp')
        return self.smtp_config()

    def request_email_reset(self, identifier: str, client_ip: str = 'unknown') -> tuple[str, dict] | None:
        ident = (identifier or '').strip().lower()
        if not ident:
            return None
        with self.lock:
            now = time.time()
            if self._is_rate_limited('forgot_email', client_ip, ident, now, limit=5, ip_limit=20):
                raise RateLimitError('Bạn đã gửi quá nhiều yêu cầu đặt lại mật khẩu. Thử lại sau 15 phút.')
            self._record_failure('forgot_email', client_ip, ident, now)
            user = next(
                (
                    u for u in self.store.all('users')
                    if u.get('active', True)
                    and (u.get('username', '').lower() == ident or u.get('email', '').lower() == ident)
                ),
                None,
            )
            if user is None or '@' not in (user.get('email') or ''):
                return None
            if float(user.get('email_reset_sent') or 0) + 30 > now:
                raise ValueError('Vui lòng đợi 30 giây trước khi yêu cầu gửi lại mã.')
            code = f"{secrets.randbelow(1_000_000):06d}"
            user['email_reset_hash'] = hashlib.sha256(f"{user['id']}:{code}".encode()).hexdigest()
            user['email_reset_expires'] = now + 15 * 60
            user['email_reset_sent'] = now
            user['email_reset_attempts'] = 0
            self.store.save('users', user, user['id'])
            return code, dict(user)

    def confirm_email_reset(self, identifier: str, code: str, new_password: str, client_ip: str = 'unknown', persistent: bool = False) -> tuple[str, dict]:
        ident = (identifier or '').strip().lower()
        clean_code = (code or '').strip()
        with self.lock:
            now = time.time()
            if self._is_rate_limited('reset_email', client_ip, ident, now, limit=5, ip_limit=25):
                raise RateLimitError('Thử mã xác nhận sai quá nhiều lần. Thử lại sau 15 phút.')
            user = next(
                (
                    u for u in self.store.all('users')
                    if u.get('active', True)
                    and (u.get('username', '').lower() == ident or u.get('email', '').lower() == ident)
                ),
                None,
            )
            if user is None or not user.get('email_reset_hash'):
                self._record_failure('reset_email', client_ip, ident, now)
                raise PermissionError('Mã xác nhận không đúng hoặc đã hết hạn.')
            if float(user.get('email_reset_expires') or 0) <= now:
                user['email_reset_hash'] = ''
                user['email_reset_expires'] = 0
                user['email_reset_attempts'] = 0
                self.store.save('users', user, user['id'])
                self._record_failure('reset_email', client_ip, ident, now)
                raise PermissionError('Mã xác nhận đã hết hạn. Vui lòng gửi lại mã mới.')
            expected = user['email_reset_hash']
            actual = hashlib.sha256(f"{user['id']}:{clean_code}".encode()).hexdigest()
            if not hmac.compare_digest(expected, actual):
                attempts = int(user.get('email_reset_attempts') or 0) + 1
                if attempts >= MAX_EMAIL_RESET_ATTEMPTS:
                    user['email_reset_hash'] = ''
                    user['email_reset_expires'] = 0
                    user['email_reset_attempts'] = 0
                else:
                    user['email_reset_attempts'] = attempts
                self.store.save('users', user, user['id'])
                self._record_failure('reset_email', client_ip, ident, now)
                if attempts >= MAX_EMAIL_RESET_ATTEMPTS:
                    raise PermissionError('Mã xác nhận đã bị hủy do nhập sai nhiều lần. Vui lòng gửi lại mã mới.')
                raise PermissionError('Mã xác nhận không đúng.')
            validate_password(new_password, role=user.get('role', 'user'), username=user.get('username', ''))
            user['password_hash'] = password_hash(new_password)
            user['email_reset_hash'] = ''
            user['email_reset_expires'] = 0
            user['email_reset_attempts'] = 0
            self.store.save('users', user, user['id'])
            if user.get('workspace_id') == 'default' and user.get('role') == 'admin':
                self._sync_admin_json(user)
            self._clear_failures('reset_email', client_ip, ident)
            self._prune_sessions()
            return self._issue_session(user, now, persistent=persistent)

    def user_version(self, user: dict) -> str:
        payload = {
            'p': user.get('password_hash', ''),
            'r': user.get('role', 'user'),
            'a': bool(user.get('active', True)),
            'w': user.get('workspace_id', 'default'),
        }
        return hashlib.sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest()

    def users(self) -> list[dict]:
        return self.store.all('users')

    def get_user(self, user_id: str) -> dict | None:
        try:
            return self.store.get('users', user_id)
        except KeyError:
            return None

    def find_by_username(self, username: str) -> dict | None:
        key = (username or '').strip().lower()
        if not key:
            return None
        for u in self.store.all('users'):
            if u.get('username_key', u.get('username', '').lower()) == key:
                return u
        return None

    def allowed_request(self, request):
        if self.origin:
            return request.url.scheme in {'https', 'wss'} and request.headers.get('host', '').lower() == urlsplit(self.origin).netloc
        return True

    def session(self, request):
        token = request.cookies.get(self.cookie, '')
        if not token or len(token) > 200:
            return None
        return self.session_from_token(token)

    def session_from_token(self, token: str):
        if not token or len(token) > 200:
            return None
        record_id = hashlib.sha256(token.encode()).hexdigest()
        try:
            value = self.store.get('sessions', record_id)
        except KeyError:
            return None
        now = time.time()
        user = self.get_user(value.get('user_id', ''))
        if (
            _session_expired(value, now)
            or user is None
            or not user.get('active', True)
            or value.get('version') != self.user_version(user)
        ):
            self.store.delete('sessions', record_id)
            return None
        if now - value['seen'] > 60:
            value['seen'] = now
            self.store.save('sessions', value, record_id)
        return value

    def _issue_session(self, user: dict, now: float, persistent: bool = False, remember: bool = False) -> tuple[str, dict]:
        user_sessions = []
        for old in self.store.all('sessions'):
            if _session_expired(old, now):
                self.store.delete('sessions', old['id'])
            elif old.get('user_id') == user['id']:
                user_sessions.append(old)
        user_sessions.sort(key=lambda s: s['seen'])
        for old in user_sessions[:-9]:
            self.store.delete('sessions', old['id'])
        keep_forever = bool(is_desktop_mode() or persistent)
        keep_7d = bool(remember and not keep_forever)
        token = secrets.token_urlsafe(48)
        session = {
            'user_id': user['id'],
            'username': user['username'],
            'role': user.get('role', 'user'),
            'workspace_id': user.get('workspace_id', 'default'),
            'csrf': secrets.token_urlsafe(32),
            'expires': now + cookie_max_age(keep_forever, keep_7d),
            'seen': now,
            'persistent': keep_forever,
            'no_idle': bool(keep_forever or keep_7d),
            'version': self.user_version(user),
        }
        self.store.save('sessions', session, hashlib.sha256(token.encode()).hexdigest())
        return token, session

    def login(self, username, password, client_ip, persistent: bool = False, remember: bool = False):
        with self.lock:
            now = time.time()
            uname_key = (username or '').strip().lower()
            if self._is_rate_limited('login', client_ip, uname_key, now, limit=5, ip_limit=50):
                return None, True
            user = self.find_by_username(username)
            valid = (
                self.enabled
                and user is not None
                and user.get('active', True)
                and password_matches(password, user['password_hash'])
                and hmac.compare_digest(username.encode(), user['username'].encode())
            )
            if not valid:
                self._record_failure('login', client_ip, uname_key, now)
                return None, False
            self._clear_failures('login', client_ip, uname_key)
            return self._issue_session(user, now, persistent=persistent, remember=remember), False

    def create_user(self, username: str, password: str, role: str = 'user', created_by: str = 'system', workspace_id: str | None = None, recovery_pin: str = '', email: str = '') -> tuple[dict, str]:
        if not USERNAME_RE.fullmatch(username):
            raise ValueError('Username chỉ gồm chữ, số, dấu chấm, gạch ngang hoặc gạch dưới (1-80 ký tự).')
        if created_by == 'self' and username.strip().lower() in RESERVED_SELF_REGISTER_USERNAMES:
            raise ValueError('Tên đăng nhập này được hệ thống bảo lưu. Hãy chọn tên khác.')
        if role not in ROLES:
            raise ValueError('Vai trò không hợp lệ.')
        validate_password(password, role=role, username=username)
        pin = (recovery_pin or '').strip()
        if pin and len(pin) < MIN_RECOVERY_PIN_LEN:
            raise ValueError(f'Mã PIN khôi phục cần ít nhất {MIN_RECOVERY_PIN_LEN} ký tự.')
        with self.lock:
            if self.find_by_username(username) is not None:
                raise FileExistsError('Tên đăng nhập đã tồn tại.')
            code = secrets.token_urlsafe(32)
            uid = uuid4().hex
            ws_id = workspace_id or ('default' if (role == 'admin' and not self.users()) else uuid4().hex)
            user = {
                'username': username,
                'username_key': username.strip().lower(),
                'email': (email or '').strip().lower(),
                'password_hash': password_hash(password),
                'recovery_hash': hashlib.sha256(code.encode()).hexdigest(),
                'pin_hash': password_hash(pin) if pin else '',
                'role': role,
                'active': True,
                'workspace_id': ws_id,
                'created_at': _now_iso(),
                'created_by': created_by,
            }
            saved = self.store.save('users', user, uid)
            if ws_id == 'default' and role == 'admin':
                self._sync_admin_json(saved)
            return saved, code

    def _sync_admin_json(self, user: dict):
        path = self.store.directory / 'admin.json'
        payload = {
            'username': user['username'],
            'password_hash': user['password_hash'],
            'recovery_hash': user.get('recovery_hash', ''),
        }
        private_json(path, payload)
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        self.store.update_fields('users', user['id'], {'legacy_digest': digest})

    def update_own_account(self, user_id: str, username: str, password: str, current_password: str) -> tuple[dict, str]:
        with self.lock:
            user = self.get_user(user_id)
            if not user or not password_matches(current_password, user['password_hash']):
                raise PermissionError('Mật khẩu hiện tại chưa đúng.')
            if not USERNAME_RE.fullmatch(username):
                raise ValueError('Username chỉ gồm chữ, số, dấu chấm, gạch ngang hoặc gạch dưới (1-80 ký tự).')
            validate_password(password, role=user.get('role', 'user'), username=username)
            existing = self.find_by_username(username)
            if existing is not None and existing['id'] != user_id:
                raise FileExistsError('Tên đăng nhập đã được sử dụng.')
            code = secrets.token_urlsafe(32)
            changes = {
                'username': username,
                'username_key': username.strip().lower(),
                'password_hash': password_hash(password),
                'recovery_hash': hashlib.sha256(code.encode()).hexdigest(),
            }
            updated = self.store.update_fields('users', user_id, changes)
            if updated and updated.get('workspace_id') == 'default' and updated.get('role') == 'admin':
                self._sync_admin_json(updated)
            self._revoke_user_sessions(user_id)
            return updated, code

    def recover_password(self, username: str, recovery_code: str, new_password: str, client_ip: str = 'unknown') -> tuple[dict, str]:
        with self.lock:
            now = time.time()
            uname_key = (username or '').strip().lower()
            if self._is_rate_limited('recover', client_ip, uname_key, now, limit=5, ip_limit=25):
                raise RateLimitError('Thử khôi phục mật khẩu sai quá nhiều lần. Thử lại sau 15 phút.')
            user = self.find_by_username(username)
            secret = recovery_code.strip()
            digest = hashlib.sha256(secret.encode()).hexdigest()
            code_ok = bool(user and hmac.compare_digest(digest, user.get('recovery_hash', '')))
            pin_ok = bool(user and user.get('pin_hash') and password_matches(secret, user['pin_hash']))
            if not user or not user.get('active', True) or (not code_ok and not pin_ok) or username != user.get('username'):
                self._record_failure('recover', client_ip, uname_key, now)
                raise PermissionError('Tên đăng nhập, mã khôi phục hoặc mã PIN chưa đúng.')
            validate_password(new_password, role=user.get('role', 'user'), username=user.get('username', ''))
            code = secrets.token_urlsafe(32)
            updated = self.store.update_fields('users', user['id'], {
                'password_hash': password_hash(new_password),
                'recovery_hash': hashlib.sha256(code.encode()).hexdigest(),
            })
            if updated and updated.get('workspace_id') == 'default' and updated.get('role') == 'admin':
                self._sync_admin_json(updated)
            self._clear_failures('recover', client_ip, uname_key)
            self._revoke_user_sessions(user['id'])
            return updated, code

    def _revoke_user_sessions(self, user_id: str):
        for s in self.store.all('sessions'):
            if s.get('user_id') == user_id:
                self.store.delete('sessions', s['id'])

    def can_manage_target(self, actor_role: str, target_role: str) -> bool:
        if actor_role == 'admin':
            return True
        if actor_role == 'manager':
            return target_role == 'user'
        return False

    def can_access_workspace(self, actor_session: dict, target_user: dict) -> bool:
        if target_user['id'] == actor_session['user_id']:
            return True
        return self.can_manage_target(actor_session.get('role', 'user'), target_user.get('role', 'user'))

    def update_user_by_manager(self, actor_session: dict, target_id: str, role: str | None = None, active: bool | None = None, password: str | None = None) -> tuple[dict, str | None]:
        with self.lock:
            target = self.get_user(target_id)
            if not target:
                raise KeyError('Không tìm thấy tài khoản.')
            actor_role = actor_session.get('role', 'user')
            if not self.can_manage_target(actor_role, target.get('role', 'user')):
                raise PermissionError('Bạn không có quyền chỉnh sửa tài khoản này.')
            if role is not None:
                if role not in ROLES:
                    raise ValueError('Vai trò không hợp lệ.')
                if actor_role != 'admin' and role != target.get('role'):
                    raise PermissionError('Chỉ Admin mới có quyền thay đổi vai trò.')
            active_admins = [u for u in self.store.all('users') if u.get('role') == 'admin' and u.get('active', True)]
            if target.get('role') == 'admin' and len(active_admins) <= 1:
                if active is False or (role is not None and role != 'admin'):
                    raise ValueError('Không thể khóa hoặc hạ quyền Admin duy nhất đang hoạt động.')
            changes = {}
            new_code = None
            if role is not None:
                changes['role'] = role
            if active is not None:
                changes['active'] = bool(active)
            if password:
                effective_role = role if role is not None else target.get('role', 'user')
                validate_password(password, role=effective_role, username=target.get('username', ''))
                new_code = secrets.token_urlsafe(32)
                changes['password_hash'] = password_hash(password)
                changes['recovery_hash'] = hashlib.sha256(new_code.encode()).hexdigest()
            updated = self.store.update_fields('users', target_id, changes) if changes else target
            if updated and updated.get('workspace_id') == 'default' and updated.get('role') == 'admin':
                self._sync_admin_json(updated)
            if changes:
                self._revoke_user_sessions(target_id)
            return updated, new_code

    def delete_user_by_manager(self, actor_session: dict, target_id: str) -> dict:
        with self.lock:
            if target_id == actor_session['user_id']:
                raise ValueError('Không thể tự xóa tài khoản đang đăng nhập.')
            target = self.get_user(target_id)
            if not target:
                raise KeyError('Không tìm thấy tài khoản.')
            if not self.can_manage_target(actor_session.get('role', 'user'), target.get('role', 'user')):
                raise PermissionError('Bạn không có quyền xóa tài khoản này.')
            active_admins = [u for u in self.store.all('users') if u.get('role') == 'admin' and u.get('active', True)]
            if target.get('role') == 'admin' and len(active_admins) <= 1:
                raise ValueError('Không thể xóa Admin duy nhất đang hoạt động.')
            self._revoke_user_sessions(target_id)
            self.store.delete('users', target_id)
            return target
