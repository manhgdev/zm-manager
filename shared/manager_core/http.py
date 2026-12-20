import hashlib
import hmac
import logging
import os
import secrets
import smtplib
import time
from email.message import EmailMessage
from pathlib import Path
from typing import Literal
from urllib.parse import quote, urlsplit
from fastapi import HTTPException, Request
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, RedirectResponse
from pydantic import BaseModel, ConfigDict, Field
from .auth import Auth, RateLimitError, cookie_max_age, is_desktop_mode, public_user
from .web_assets import register_seo_routes, render_html_page
from .workspaces import current_store, reset_active_store, set_active_store

_log = logging.getLogger(__name__)


class Login(BaseModel):
    model_config = ConfigDict(extra='forbid')
    username: str = Field(min_length=1, max_length=80)
    password: str = Field(min_length=1, max_length=1000)
    remember: bool = False


class AdminCredentials(Login):
    username: str = Field(pattern=r"^[A-Za-z0-9_.-]{1,80}$")
    password: str = Field(min_length=6, max_length=1000)
    current_password: str = Field(default="", max_length=1000)


class RegisterCredentials(BaseModel):
    model_config = ConfigDict(extra='forbid')
    username: str = Field(pattern=r"^[A-Za-z0-9_.-]{1,80}$")
    password: str = Field(min_length=6, max_length=1000)
    recovery_pin: str = Field(default="", max_length=128)
    email: str = Field(default="", max_length=256)
    remember: bool = False


class RecoveryCredentials(Login):
    password: str = Field(min_length=6, max_length=1000)
    recovery_code: str = Field(min_length=1, max_length=128)


class UserCreateRequest(BaseModel):
    model_config = ConfigDict(extra='forbid')
    username: str = Field(pattern=r"^[A-Za-z0-9_.-]{1,80}$")
    password: str = Field(min_length=6, max_length=1000)
    role: Literal["admin", "manager", "user"] = "user"


class UserUpdateRequest(BaseModel):
    model_config = ConfigDict(extra='forbid')
    role: Literal["admin", "manager", "user"] | None = None
    active: bool | None = None
    password: str | None = Field(default=None, min_length=6, max_length=1000)


class AuthSettingsRequest(BaseModel):
    model_config = ConfigDict(extra='forbid')
    allow_registration: bool
    google_client_id: str | None = Field(default=None, max_length=256)
    google_client_secret: str | None = Field(default=None, max_length=256)
    google_allowed_emails: str | None = Field(default=None, max_length=2000)
    smtp_host: str | None = Field(default=None, max_length=256)
    smtp_port: int | None = Field(default=None, ge=1, le=65535)
    smtp_user: str | None = Field(default=None, max_length=256)
    smtp_password: str | None = Field(default=None, max_length=256)
    smtp_from: str | None = Field(default=None, max_length=256)


class ForgotEmailRequest(BaseModel):
    model_config = ConfigDict(extra='forbid')
    identifier: str = Field(min_length=1, max_length=256)


class ResetEmailRequest(BaseModel):
    model_config = ConfigDict(extra='forbid')
    identifier: str = Field(min_length=1, max_length=256)
    code: str = Field(min_length=4, max_length=32)
    password: str = Field(min_length=6, max_length=1000)


def import_ssh_key_response(store, filename: str, content: str) -> dict:
    """Validate and save an imported SSH key into the active store, returning API payload."""
    from .ssh_transport import save_ssh_key_to_store

    try:
        saved = save_ssh_key_to_store(store, filename or "id_key", content or "")
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    return {"path": saved["path"], "name": saved["name"], "id": saved["id"]}


def register_auth(app, stylesheet_url="/static/styles.css"):
    frontend = Path(__file__).parent / "frontend"
    landing_dir = Path(__file__).parent / "landing"
    previews_dir = Path(__file__).resolve().parents[2] / "previews"

    @app.get("/login")
    def login_page(request: Request):
        return render_html_page(
            frontend / "login.html",
            request,
            canonical_path="/login",
            asset_dirs=(frontend,),
        )

    @app.get("/privacy")
    @app.get("/privacy/")
    def privacy_page(request: Request):
        return render_html_page(
            landing_dir / "privacy.html",
            request,
            canonical_path="/privacy",
            asset_dirs=(landing_dir,),
            app_name="ZM Manager",
            app_description="Chính sách bảo mật và quyền riêng tư của ZM Manager.",
        )

    @app.get("/landing-page")
    @app.get("/landing-page/")
    def landing_redirect(request: Request):
        qs = f"?{request.url.query}" if request.url.query else ""
        return RedirectResponse(f"/landing-page/index.html{qs}", status_code=307)

    @app.get("/landing-page/index.html")
    def landing_page(request: Request):
        return render_html_page(
            landing_dir / "index.html",
            request,
            canonical_path="/landing-page/index.html",
            asset_dirs=(landing_dir,),
            app_name="MongoDB Manager & ZM VPS Manager",
            app_description="Nền tảng quản trị tập trung MongoDB Replica Set và hệ sinh thái VPS Linux: Nginx & SSL, Deploy Web Apps, Docker, Firewall 2 lớp, SFTP 2 khung và SSH Terminal đa tab.",
        )

    @app.get("/landing-page/{asset}")
    def landing_asset(asset: str):
        media_types = {
            "landing.css": "text/css; charset=utf-8",
            "landing.js": "application/javascript; charset=utf-8",
        }
        media_type = media_types.get(asset)
        if not media_type:
            raise HTTPException(404)
        return FileResponse(landing_dir / asset, media_type=media_type)

    @app.get("/landing-page/previews/{folder}/{filename}")
    def landing_preview_image(folder: str, filename: str):
        if folder not in {"mongodb-manager", "vps-manager"}:
            raise HTTPException(404)
        if "/" in filename or "\\" in filename or ".." in filename:
            raise HTTPException(404)
        target = (previews_dir / folder / filename).resolve()
        if (
            target.suffix.lower() not in {".jpg", ".jpeg", ".png", ".webp"}
            or not target.is_file()
            or previews_dir.resolve() not in target.parents
        ):
            raise HTTPException(404)
        return FileResponse(target)

    @app.get("/manager-login/styles.css")
    def login_styles():
        return RedirectResponse(stylesheet_url)

    @app.get("/manager-login/{script}")
    def login_script(script: str):
        if script not in {"account.js", "session.js", "users.js"}:
            raise HTTPException(404)
        return FileResponse(frontend / script, media_type="application/javascript")

    register_seo_routes(app)

    @app.middleware("http")
    async def protect_access(request: Request, call_next):
        auth = app.state.auth

        def denied(message, code=403):
            response = JSONResponse({"detail": message}, status_code=code)
            response.headers['Cache-Control'] = 'no-store'
            return response

        if not auth.allowed_request(request):
            return denied("Host hoặc giao thức không được phép. Dùng localhost hoặc domain HTTPS đã cấu hình.")
        if request.url.path.startswith("/api/"):
            oauth_browser_get = request.method == "GET" and request.url.path in {
                "/api/auth/google/login",
                "/api/auth/google/callback",
            }
            origin = request.headers.get("origin")
            if origin and urlsplit(origin).netloc.lower() != request.headers.get("host", "").lower():
                return denied("Origin không hợp lệ.")
            if not oauth_browser_get and request.headers.get("x-mongodb-manager") != "1":
                return denied("Thiếu header ứng dụng.")
            try:
                auth_enabled = auth.enabled
                request.state.session = auth.session(request) if auth_enabled else None
            except Exception as exc:
                _log.exception("Storage/Auth backend error on %s", request.url.path)
                msg = str(exc)
                if "Authentication failed" in msg or "AuthenticationFailed" in msg:
                    return denied("Xác thực MongoDB lưu trữ thất bại (sai mật khẩu/URI). Chạy: .venv/bin/python -m web.manage set-mongo-password", 502)
                return denied(f"Lỗi kết nối cơ sở dữ liệu lưu trữ: {type(exc).__name__}", 502)
            public = oauth_browser_get or request.url.path in {
                '/api/auth/status',
                '/api/auth/login',
                '/api/auth/register',
                '/api/auth/recover',
                '/api/auth/forgot-email',
                '/api/auth/reset-email',
                '/api/auth/google/desktop-start',
                '/api/auth/google/desktop-poll',
            }
            first_setup = not auth_enabled and request.url.path == '/api/auth/setup' and request.method == 'POST'
            if not auth_enabled and not public and not first_setup:
                return denied('Cần tạo tài khoản quản trị đầu tiên.', 401)
            tokens = None
            if auth_enabled and not public and request.url.path != '/api/auth/setup':
                session = request.state.session
                if session is None:
                    return denied('Cần đăng nhập để tiếp tục.', 401)
                if request.method in {'POST', 'PUT', 'PATCH', 'DELETE'}:
                    token = request.headers.get('x-csrf-token', '')
                    if not hmac.compare_digest(token.encode(), session['csrf'].encode()):
                        return denied('Phiên xác nhận không hợp lệ. Tải lại trang và thử lại.')
                workspace_id = session.get('workspace_id', 'default')
                workspace_owner = {
                    'id': session['user_id'],
                    'username': session['username'],
                    'role': session.get('role', 'user'),
                    'workspace_id': workspace_id,
                }
                target_user_id = request.headers.get('x-workspace-user', '').strip()
                if target_user_id and target_user_id != session['user_id']:
                    target_user = auth.get_user(target_user_id)
                    if not target_user or not auth.can_access_workspace(session, target_user):
                        return denied('Bạn không có quyền truy cập workspace của người dùng này.', 403)
                    workspace_id = target_user.get('workspace_id', 'default')
                    workspace_owner = public_user(target_user)
                request.state.workspace_id = workspace_id
                request.state.workspace_owner = workspace_owner
                if hasattr(app.state, 'workspaces'):
                    resolved_store = app.state.workspaces.get_store(workspace_id)
                    request.state.store = resolved_store
                    tokens = set_active_store(resolved_store, workspace_id)
                else:
                    request.state.store = app.state.store
            try:
                response = await call_next(request)
            finally:
                if tokens is not None:
                    reset_active_store(tokens)
        else:
            response = await call_next(request)
        path = request.url.path
        is_static = path.startswith(
            (
                "/static/",
                "/mongodb/static/",
                "/vps/static/",
                "/manager-login/",
                "/landing-page/previews/",
            )
        ) or path in {"/landing-page/landing.css", "/landing-page/landing.js"}
        is_seo_or_meta = path in {
            "/robots.txt",
            "/sitemap.xml",
            "/manifest.webmanifest",
            "/vps/manifest.webmanifest",
            "/favicon.ico",
            "/favicon.svg",
            "/vps/favicon.svg",
        }
        is_html_page = path in {"/", "/mongodb", "/mongodb/", "/vps", "/vps/", "/login", "/privacy", "/privacy/", "/landing-page/index.html"}
        if is_static and not is_desktop_mode():
            if request.query_params.get("v") or path.startswith("/vps/static/vendor/"):
                response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
            else:
                response.headers["Cache-Control"] = "public, max-age=3600, stale-while-revalidate=86400"
        elif is_seo_or_meta and not is_desktop_mode():
            response.headers["Cache-Control"] = "public, max-age=3600"
        elif is_html_page:
            response.headers["Cache-Control"] = "no-cache, must-revalidate"
        else:
            response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers['X-Frame-Options'] = 'DENY'
        if auth.origin:
            response.headers['Strict-Transport-Security'] = 'max-age=31536000'
        script_src = "script-src 'self' 'unsafe-eval'" if _is_app_client(request) else "script-src 'self'"
        response.headers["Content-Security-Policy"] = f"default-src 'self'; style-src 'self' 'unsafe-inline'; {script_src}; img-src 'self' data:; connect-src 'self' ws: wss:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
        return response

    def _is_app_client(request: Request) -> bool:
        # Never trust client-supplied headers/User-Agent to grant 10-year sessions or weaken CSP.
        return is_desktop_mode()

    def _client_ip(request: Request) -> str:
        return request.client.host if request.client else 'unknown'

    def _setup_allowed(request: Request) -> bool:
        if is_desktop_mode():
            return True
        ip = _client_ip(request)
        if ip in {'127.0.0.1', '::1', 'localhost', 'testclient'}:
            return True
        setup_token = os.environ.get('ZM_SETUP_TOKEN', '').strip()
        provided = (request.headers.get('x-setup-token') or '').strip()
        return bool(setup_token and provided and hmac.compare_digest(provided.encode(), setup_token.encode()))

    def login_response(username: str, password: str, request: Request, recovery_code: str | None = None, remember: bool = False):
        auth = app.state.auth
        if not auth.enabled:
            raise HTTPException(400, 'Chưa cấu hình tài khoản trên máy này.')
        persistent = _is_app_client(request)
        result, limited = auth.login(
            username,
            password,
            request.client.host if request.client else 'unknown',
            persistent=persistent,
            remember=remember,
        )
        if limited:
            raise HTTPException(429, 'Đăng nhập sai nhiều lần. Thử lại sau 15 phút.', headers={'Retry-After': '900'})
        if result is None:
            raise HTTPException(401, 'Username hoặc mật khẩu không đúng.')
        token, session = result
        response = JSONResponse({
            'authenticated': True,
            'user_id': session['user_id'],
            'username': session['username'],
            'role': session.get('role', 'user'),
            'workspace_id': session.get('workspace_id', 'default'),
            'csrf': session['csrf'],
            **({'recovery_code': recovery_code} if recovery_code else {}),
        })
        response.set_cookie(auth.cookie, token, max_age=cookie_max_age(persistent, remember), secure=bool(auth.origin), httponly=True, samesite='strict', path='/')
        return response

    @app.get('/api/manager-links')
    def manager_links():
        return {'mongo': '/mongodb/', 'vps': '/vps/'}

    @app.get('/api/auth/status')
    def auth_status(request: Request):
        auth = app.state.auth
        session = request.state.session
        return {
            'enabled': auth.enabled,
            'authenticated': bool(session),
            'user_id': session['user_id'] if session else '',
            'username': session['username'] if session else '',
            'role': session.get('role', 'user') if session else '',
            'workspace_id': getattr(request.state, 'workspace_id', session.get('workspace_id', 'default') if session else ''),
            'workspace_owner': getattr(request.state, 'workspace_owner', None),
            'allow_registration': auth.allow_registration,
            'desktop_mode': is_desktop_mode() or _is_app_client(request),
            'google_enabled': auth.google_config()['enabled'],
            'email_reset_enabled': auth.smtp_config()['enabled'],
            'can_manage_users': bool(session and session.get('role') in {'admin', 'manager'}),
            'csrf': session['csrf'] if session else '',
            'public_url': auth.origin,
        }

    @app.post('/api/auth/login')
    def login(body: Login, request: Request):
        return login_response(body.username, body.password, request, remember=body.remember)

    @app.post('/api/auth/register')
    def register_user(body: RegisterCredentials, request: Request):
        auth = app.state.auth
        if not auth.enabled:
            raise HTTPException(400, 'Hệ thống chưa được khởi tạo Admin.')
        if not auth.allow_registration:
            raise HTTPException(403, 'Tính năng tự đăng ký hiện đang tắt.')
        try:
            _, code = auth.create_user(body.username, body.password, role='user', created_by='self', recovery_pin=body.recovery_pin, email=body.email)
        except FileExistsError as exc:
            raise HTTPException(409, str(exc)) from None
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from None
        return login_response(body.username, body.password, request, code, remember=body.remember)

    @app.post('/api/auth/setup')
    @app.post('/api/auth/account')
    @app.post('/api/auth/admin')
    def set_account(body: AdminCredentials, request: Request):
        with app.state.admin_lock:
            auth = app.state.auth
            if request.url.path == '/api/auth/setup':
                if auth.enabled:
                    raise HTTPException(409, 'Tài khoản quản trị đã được tạo. Hãy đăng nhập.')
                if not _setup_allowed(request):
                    raise HTTPException(403, 'Chỉ cho phép khởi tạo Admin từ localhost hoặc khi cung cấp X-Setup-Token hợp lệ.')
                try:
                    _, code = auth.create_user(body.username, body.password, role='admin', created_by='setup', workspace_id='default')
                except (ValueError, FileExistsError) as exc:
                    raise HTTPException(422, str(exc)) from None
                app.state.plans.clear()
                return login_response(body.username, body.password, request, code, remember=body.remember)
            session = request.state.session
            if not auth.enabled or not session:
                raise HTTPException(401, 'Cần đăng nhập.')
            try:
                _, code = auth.update_own_account(session['user_id'], body.username, body.password, body.current_password)
            except PermissionError as exc:
                raise HTTPException(403, str(exc)) from None
            except FileExistsError as exc:
                raise HTTPException(409, str(exc)) from None
            except ValueError as exc:
                raise HTTPException(422, str(exc)) from None
            app.state.plans.clear()
            return {'saved': True, 'recovery_code': code}

    @app.post('/api/auth/recover')
    def recover_account(body: RecoveryCredentials, request: Request):
        with app.state.admin_lock:
            try:
                _, code = app.state.auth.recover_password(
                    body.username,
                    body.recovery_code,
                    body.password,
                    client_ip=_client_ip(request),
                )
            except RateLimitError as exc:
                raise HTTPException(429, str(exc), headers={'Retry-After': '900'}) from None
            except PermissionError as exc:
                raise HTTPException(403, str(exc)) from None
            except ValueError as exc:
                raise HTTPException(422, str(exc)) from None
            app.state.plans.clear()
            return {'saved': True, 'recovery_code': code}

    @app.post('/api/auth/logout')
    def logout(request: Request):
        session = request.state.session
        if session:
            app.state.auth.store.delete('sessions', session['id'])
        app.state.plans.clear()
        response = JSONResponse({'authenticated': False})
        response.delete_cookie(app.state.auth.cookie, path='/')
        return response

    def _require_manager(request: Request) -> dict:
        session = request.state.session
        if not session or session.get('role') not in {'admin', 'manager'}:
            raise HTTPException(403, 'Chỉ Admin hoặc Quản trị mới có quyền quản lý người dùng.')
        return session

    @app.get('/api/users')
    def list_users(request: Request):
        session = _require_manager(request)
        auth = app.state.auth
        role = session.get('role')
        visible = []
        for u in auth.users():
            if role == 'admin' or u.get('role') == 'user' or u['id'] == session['user_id']:
                visible.append(public_user(u))
        return {'users': visible, 'allow_registration': auth.allow_registration, 'google_enabled': auth.google_config()['enabled']}

    @app.post('/api/users')
    def create_user_route(body: UserCreateRequest, request: Request):
        session = _require_manager(request)
        if session.get('role') != 'admin' and body.role != 'user':
            raise HTTPException(403, 'Quản trị chỉ có quyền tạo tài khoản User.')
        try:
            user, code = app.state.auth.create_user(
                body.username,
                body.password,
                role=body.role,
                created_by=session['username'],
            )
        except FileExistsError as exc:
            raise HTTPException(409, str(exc)) from None
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from None
        return {'user': public_user(user), 'recovery_code': code}

    @app.patch('/api/users/{user_id}')
    def update_user_route(user_id: str, body: UserUpdateRequest, request: Request):
        session = _require_manager(request)
        try:
            user, code = app.state.auth.update_user_by_manager(
                session,
                user_id,
                role=body.role,
                active=body.active,
                password=body.password,
            )
        except KeyError as exc:
            raise HTTPException(404, str(exc)) from None
        except PermissionError as exc:
            raise HTTPException(403, str(exc)) from None
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from None
        return {'user': public_user(user), **({'recovery_code': code} if code else {})}

    @app.delete('/api/users/{user_id}')
    def delete_user_route(user_id: str, request: Request, delete_data: bool = False):
        session = _require_manager(request)
        try:
            deleted = app.state.auth.delete_user_by_manager(session, user_id)
        except KeyError as exc:
            raise HTTPException(404, str(exc)) from None
        except PermissionError as exc:
            raise HTTPException(403, str(exc)) from None
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from None
        if delete_data and hasattr(app.state, 'workspaces'):
            app.state.workspaces.delete_workspace(deleted.get('workspace_id', ''))
        return {'deleted': True, 'id': user_id}

    google_states: dict[str, dict] = {}
    desktop_handoffs: dict[str, dict] = {}
    desktop_link_tickets: dict[str, dict] = {}

    def _prune_oauth_maps(now: float):
        for k in [k for k, v in google_states.items() if v['created'] + 600 < now]:
            google_states.pop(k, None)
        for k in [k for k, v in desktop_handoffs.items() if v['created'] + 300 < now]:
            desktop_handoffs.pop(k, None)
        for k in [k for k, v in desktop_link_tickets.items() if v['created'] + 180 < now]:
            desktop_link_tickets.pop(k, None)

    def _desktop_oauth_html(title: str, detail: str, ok: bool = True, callback_scheme: str = "") -> HTMLResponse:
        color = "#186b4b" if ok else "#b42318"
        bg = "#eef7f2" if ok else "#fef3f2"
        scheme_clean = "zmmanager" if (callback_scheme or "").strip() == "zmmanager" else ""
        redirect_script = (
            "<script>setTimeout(function(){window.location.replace('zmmanager://auth-done');},120);</script>"
            if (ok and scheme_clean)
            else ("<script>setTimeout(function(){try{window.close();}catch(e){}},400);</script>" if ok else "")
        )
        return_btn = (
            "<p style='margin:12px 0 0'><a href='zmmanager://auth-done' style='display:inline-block;padding:8px 16px;border-radius:8px;background:#186b4b;color:#fff;text-decoration:none;font-weight:600;font-size:13px'>Quay lại ZM Manager</a></p>"
            if (ok and scheme_clean)
            else ""
        )
        html = (
            "<!doctype html><html lang='vi'><head><meta charset='utf-8'>"
            f"<title>{title}</title>{redirect_script}</head>"
            "<body style='font-family:-apple-system,BlinkMacSystemFont,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;background:#f6f8f7;color:#14241c'>"
            f"<div style='max-width:420px;padding:28px;border-radius:14px;background:#fff;border:1px solid #d7e2db;text-align:center;box-shadow:0 8px 24px rgba(0,0,0,.06)'>"
            f"<div style='display:inline-block;padding:6px 12px;border-radius:99px;background:{bg};color:{color};font-weight:700;font-size:13px;margin-bottom:12px'>{title}</div>"
            f"<p style='margin:0 0 14px;line-height:1.5;font-size:14px'>{detail}</p>"
            "<p style='margin:0;color:#5a6e63;font-size:12px'>Bạn có thể đóng tab trình duyệt này và quay lại ứng dụng ZM Manager.</p>"
            f"{return_btn}"
            "</div></body></html>"
        )
        return HTMLResponse(html, status_code=200 if ok else 400)

    def _google_redirect_uri(request: Request) -> str:
        auth = app.state.auth
        if auth.origin:
            return f"{auth.origin}/api/auth/google/callback"
        proto = request.headers.get("x-forwarded-proto", request.url.scheme)
        host = request.headers.get("host", request.url.netloc)
        return f"{proto}://{host}/api/auth/google/callback"

    def _safe_next_path(raw: str | None) -> str:
        value = (raw or "").strip()
        if (
            value in {"/", "/mongodb/", "/vps/"}
            or value.startswith("/#")
            or value.startswith("/mongodb/#")
            or value.startswith("/vps/#")
        ):
            return value
        return "/mongodb/"

    @app.post('/api/auth/google/desktop-start')
    def google_desktop_start():
        now = time.time()
        _prune_oauth_maps(now)
        if len(desktop_handoffs) >= 500:
            raise HTTPException(429, 'Quá nhiều phiên đăng nhập Google đang chờ. Thử lại sau.')
        nonce = secrets.token_urlsafe(24)
        poll_secret = secrets.token_urlsafe(32)
        desktop_handoffs[nonce] = {
            'created': now,
            'secret_hash': hashlib.sha256(poll_secret.encode()).hexdigest(),
            'ready': False,
            'used_login': False,
        }
        return {'nonce': nonce, 'poll_secret': poll_secret}

    @app.post('/api/auth/google/desktop-ticket')
    def google_desktop_ticket(request: Request):
        session = request.state.session
        if not session:
            raise HTTPException(401, 'Cần đăng nhập để tiếp tục.')
        _prune_oauth_maps(time.time())
        ticket = secrets.token_urlsafe(24)
        desktop_link_tickets[ticket] = {'created': time.time(), 'user_id': session['user_id']}
        return {'ticket': ticket}

    @app.get('/api/auth/google/desktop-poll')
    def google_desktop_poll(request: Request, nonce: str = "", secret: str = ""):
        clean = (nonce or "").strip()
        if not clean:
            raise HTTPException(400, 'Thiếu mã phiên.')
        _prune_oauth_maps(time.time())
        item = desktop_handoffs.get(clean)
        if not item:
            raise HTTPException(404, 'Phiên đăng nhập không tồn tại hoặc đã hết hạn.')
        provided_secret = (request.headers.get('x-oauth-poll-secret') or secret or '').strip()
        expected_hash = item.get('secret_hash', '')
        actual_hash = hashlib.sha256(provided_secret.encode()).hexdigest() if provided_secret else ''
        if not expected_hash or not actual_hash or not hmac.compare_digest(actual_hash, expected_hash):
            raise HTTPException(403, 'Mã xác thực phiên không hợp lệ.')
        if not item.get('ready'):
            return {'status': 'pending'}
        desktop_handoffs.pop(clean, None)
        if item.get('error'):
            return JSONResponse({'status': 'error', 'detail': item['error']}, status_code=400)
        resp = JSONResponse({'status': 'ok', 'linked': bool(item.get('linked'))})
        if item.get('token'):
            resp.set_cookie(
                app.state.auth.cookie,
                item['token'],
                max_age=cookie_max_age(bool(item.get('persistent', False)), remember=True),
                secure=bool(app.state.auth.origin),
                httponly=True,
                samesite='lax',
                path='/',
            )
        return resp

    @app.get('/api/auth/google/login')
    def google_login_start(request: Request, next: str = "/mongodb/", link: bool = False, desktop_nonce: str = "", link_ticket: str = "", remember: bool = False, callback_scheme: str = ""):
        cfg = app.state.auth.google_config()
        clean_nonce = (desktop_nonce or "").strip()[:120]
        if not cfg['enabled']:
            if clean_nonce:
                return _desktop_oauth_html('Chưa cấu hình Google', 'Đăng nhập Google chưa được cấu hình.', ok=False)
            return RedirectResponse(f"/login?error={quote('Đăng nhập Google chưa được cấu hình.')}", status_code=302)
        now = time.time()
        _prune_oauth_maps(now)
        handoff_entry = None
        if clean_nonce:
            handoff_entry = desktop_handoffs.get(clean_nonce)
            if not handoff_entry or handoff_entry.get('used_login') or handoff_entry['created'] + 300 < now:
                return _desktop_oauth_html('Phiên không hợp lệ', 'Mã phiên đăng nhập ứng dụng không hợp lệ hoặc đã hết hạn. Vui lòng thử lại từ ứng dụng.', ok=False)
            handoff_entry['used_login'] = True
        link_user_id = ""
        if link_ticket:
            t_entry = desktop_link_tickets.pop(link_ticket.strip(), None)
            if not t_entry or t_entry['created'] + 180 < now:
                msg = "Phiên liên kết Google đã hết hạn. Vui lòng thử lại từ ứng dụng."
                if clean_nonce and handoff_entry is not None:
                    handoff_entry.update({'ready': True, 'error': msg})
                    return _desktop_oauth_html('Liên kết thất bại', msg, ok=False)
                return RedirectResponse(f"/login?error={quote(msg)}", status_code=302)
            link_user_id = t_entry['user_id']
        elif link:
            session = app.state.auth.session(request) if app.state.auth.enabled else None
            if not session:
                return RedirectResponse("/login?error=" + quote("Cần đăng nhập trước khi liên kết Google."), status_code=302)
            link_user_id = session['user_id']
        state = secrets.token_urlsafe(32)
        google_states[state] = {
            'created': now,
            'next': _safe_next_path(next),
            'link_user_id': link_user_id,
            'desktop_nonce': clean_nonce,
            'callback_scheme': "zmmanager" if (callback_scheme or "").strip() == "zmmanager" else "",
            'persistent': _is_app_client(request),
            'remember': bool(remember or clean_nonce),
        }
        redirect_uri = _google_redirect_uri(request)
        auth_url = (
            "https://accounts.google.com/o/oauth2/v2/auth"
            f"?client_id={quote(cfg['client_id'])}"
            f"&redirect_uri={quote(redirect_uri, safe='')}"
            "&response_type=code"
            "&scope=openid%20email%20profile"
            f"&state={quote(state)}"
            "&prompt=select_account"
        )
        response = RedirectResponse(auth_url, status_code=302)
        response.set_cookie('zm_oauth_state', state, max_age=600, secure=bool(app.state.auth.origin), httponly=True, samesite='lax', path='/')
        return response

    @app.get('/api/auth/google/callback')
    def google_login_callback(request: Request, code: str = "", state: str = "", error: str = ""):
        cookie_state = request.cookies.get('zm_oauth_state', '')
        entry = google_states.pop(state, None)
        desktop_nonce = entry.get('desktop_nonce', '') if entry else ''

        def fail(msg: str):
            if desktop_nonce and desktop_nonce in desktop_handoffs:
                desktop_handoffs[desktop_nonce].update({'ready': True, 'error': msg})
                resp = _desktop_oauth_html('Đăng nhập Google thất bại', msg, ok=False)
                resp.delete_cookie('zm_oauth_state', path='/')
                return resp
            resp = RedirectResponse(f"/login?error={quote(msg)}", status_code=302)
            resp.delete_cookie('zm_oauth_state', path='/')
            return resp

        if error:
            return fail(f"Google từ chối đăng nhập ({error}).")
        if not state or not entry or not cookie_state or not hmac.compare_digest(state.encode(), cookie_state.encode()):
            return fail("Phiên xác thực Google không hợp lệ hoặc đã hết hạn.")
        if entry['created'] + 600 < time.time():
            return fail("Phiên xác thực Google đã hết hạn. Vui lòng thử lại.")
        cfg = app.state.auth.google_config()
        if not cfg['enabled']:
            return fail("Đăng nhập Google chưa được cấu hình.")
        import httpx
        try:
            tok_resp = httpx.post(
                "https://oauth2.googleapis.com/token",
                data={
                    "code": code,
                    "client_id": cfg['client_id'],
                    "client_secret": cfg['client_secret'],
                    "redirect_uri": _google_redirect_uri(request),
                    "grant_type": "authorization_code",
                },
                timeout=15.0,
            )
            tok_data = tok_resp.json() if tok_resp.status_code == 200 else {}
            access_token = tok_data.get("access_token", "")
            if not access_token:
                return fail("Không đổi được mã xác thực từ Google.")
            info_resp = httpx.get(
                "https://openidconnect.googleapis.com/v1/userinfo",
                headers={"Authorization": f"Bearer {access_token}"},
                timeout=15.0,
            )
            info = info_resp.json() if info_resp.status_code == 200 else {}
        except httpx.HTTPError:
            return fail("Lỗi kết nối tới máy chủ Google OAuth.")
        if not info.get("email") or not info.get("email_verified"):
            return fail("Tài khoản Google chưa xác minh email.")
        if entry.get('link_user_id'):
            try:
                app.state.auth.link_google_account(
                    entry['link_user_id'],
                    info.get("sub", ""),
                    info.get("email", ""),
                )
            except (KeyError, ValueError) as exc:
                return fail(str(exc))
            if desktop_nonce and desktop_nonce in desktop_handoffs:
                desktop_handoffs[desktop_nonce].update({'ready': True, 'linked': True, 'error': ''})
                resp = _desktop_oauth_html('Đã liên kết Google', f"Tài khoản đã được liên kết với {info.get('email', '')}.", callback_scheme=entry.get('callback_scheme', ''))
                resp.delete_cookie('zm_oauth_state', path='/')
                return resp
            resp = RedirectResponse(entry['next'], status_code=302)
            resp.delete_cookie('zm_oauth_state', path='/')
            return resp
        persistent = bool(entry.get('persistent'))
        remember = bool(entry.get('remember'))
        try:
            token, _session = app.state.auth.login_with_google(
                info.get("sub", ""),
                info.get("email", ""),
                info.get("name", ""),
                persistent=persistent,
                remember=remember,
            )
        except (PermissionError, ValueError) as exc:
            return fail(str(exc))
        if desktop_nonce and desktop_nonce in desktop_handoffs:
            desktop_handoffs[desktop_nonce].update({'ready': True, 'token': token, 'persistent': persistent, 'error': ''})
            resp = _desktop_oauth_html('Đăng nhập Google thành công', f"Đã đăng nhập với {info.get('email', '')}.", callback_scheme=entry.get('callback_scheme', ''))
            resp.delete_cookie('zm_oauth_state', path='/')
            return resp
        resp = RedirectResponse(entry['next'], status_code=302)
        resp.delete_cookie('zm_oauth_state', path='/')
        resp.set_cookie(app.state.auth.cookie, token, max_age=cookie_max_age(persistent, remember), secure=bool(app.state.auth.origin), httponly=True, samesite='lax', path='/')
        return resp

    @app.post('/api/auth/google/unlink')
    def google_unlink(request: Request):
        session = request.state.session
        if not session:
            raise HTTPException(401, 'Cần đăng nhập để tiếp tục.')
        return {'user': app.state.auth.unlink_google_account(session['user_id'])}

    def _send_reset_email(smtp_cfg: dict, to_email: str, username: str, code: str):
        msg = EmailMessage()
        msg["Subject"] = "ZM Manager - Mã đặt lại mật khẩu"
        msg["From"] = smtp_cfg.get("from_email") or smtp_cfg["user"]
        msg["To"] = to_email
        msg.set_content(
            f"Xin chào {username},\n\n"
            f"Mã xác nhận đặt lại mật khẩu của bạn là: {code}\n"
            "Mã có hiệu lực trong 15 phút.\n\n"
            "Nếu bạn không yêu cầu đặt lại mật khẩu, vui lòng bỏ qua email này."
        )
        port = int(smtp_cfg.get("port") or 587)
        if port == 465:
            with smtplib.SMTP_SSL(smtp_cfg["host"], port, timeout=15) as server:
                server.login(smtp_cfg["user"], smtp_cfg["password"])
                server.send_message(msg)
        else:
            with smtplib.SMTP(smtp_cfg["host"], port, timeout=15) as server:
                server.ehlo()
                server.starttls()
                server.login(smtp_cfg["user"], smtp_cfg["password"])
                server.send_message(msg)

    @app.post('/api/auth/forgot-email')
    def forgot_email(body: ForgotEmailRequest, request: Request):
        smtp_cfg = app.state.auth.smtp_config()
        if not smtp_cfg['enabled']:
            raise HTTPException(400, 'Chưa cấu hình máy chủ gửi email (SMTP).')
        try:
            res = app.state.auth.request_email_reset(body.identifier, client_ip=_client_ip(request))
        except RateLimitError as exc:
            raise HTTPException(429, str(exc), headers={'Retry-After': '900'}) from None
        except ValueError as exc:
            raise HTTPException(429, str(exc)) from None
        if res is not None:
            code, user = res
            try:
                _send_reset_email(smtp_cfg, user['email'], user['username'], code)
            except Exception as exc:
                _log.warning("SMTP password reset delivery failed: %s", exc)
                raise HTTPException(502, 'Không gửi được email xác nhận. Vui lòng kiểm tra cấu hình SMTP trên máy chủ.') from None
        return {'sent': True}

    @app.post('/api/auth/reset-email')
    def reset_email(body: ResetEmailRequest, request: Request):
        try:
            token, session = app.state.auth.confirm_email_reset(
                body.identifier,
                body.code,
                body.password,
                client_ip=_client_ip(request),
                persistent=_is_app_client(request),
            )
        except RateLimitError as exc:
            raise HTTPException(429, str(exc), headers={'Retry-After': '900'}) from None
        except PermissionError as exc:
            raise HTTPException(401, str(exc)) from None
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from None
        response = JSONResponse({
            'authenticated': True,
            'user_id': session['user_id'],
            'username': session['username'],
            'role': session.get('role', 'user'),
            'workspace_id': session.get('workspace_id', 'default'),
            'csrf': session['csrf'],
        })
        response.set_cookie(app.state.auth.cookie, token, max_age=cookie_max_age(_is_app_client(request)), secure=bool(app.state.auth.origin), httponly=True, samesite='strict', path='/')
        return response

    @app.get('/api/auth/settings')
    def get_auth_settings(request: Request):
        session = request.state.session
        if not session or session.get('role') != 'admin':
            raise HTTPException(403, 'Chỉ Admin mới có quyền xem cấu hình hệ thống.')
        cfg = app.state.auth.google_config()
        scfg = app.state.auth.smtp_config()
        return {
            'allow_registration': app.state.auth.allow_registration,
            'google': {
                'enabled': cfg['enabled'],
                'client_id': cfg['client_id'],
                'has_secret': bool(cfg['client_secret']),
                'allowed_emails': cfg['allowed_emails'],
                'from_env': cfg['from_env'],
            },
            'smtp': {
                'enabled': scfg['enabled'],
                'host': scfg['host'],
                'port': scfg['port'],
                'user': scfg['user'],
                'has_password': bool(scfg['password']),
                'from_email': scfg['from_email'],
                'from_env': scfg['from_env'],
            },
        }

    @app.post('/api/auth/settings')
    def save_auth_settings(body: AuthSettingsRequest, request: Request):
        session = request.state.session
        if not session or session.get('role') != 'admin':
            raise HTTPException(403, 'Chỉ Admin mới có quyền thay đổi cấu hình hệ thống.')
        app.state.auth.set_allow_registration(body.allow_registration)
        if body.google_client_id is not None:
            app.state.auth.set_google_config(
                body.google_client_id,
                body.google_client_secret,
                body.google_allowed_emails or '',
            )
        if body.smtp_host is not None:
            app.state.auth.set_smtp_config(
                body.smtp_host,
                body.smtp_port or 587,
                body.smtp_user or '',
                body.smtp_password,
                body.smtp_from or '',
            )
        cfg = app.state.auth.google_config()
        scfg = app.state.auth.smtp_config()
        return {
            'allow_registration': app.state.auth.allow_registration,
            'google': {
                'enabled': cfg['enabled'],
                'client_id': cfg['client_id'],
                'has_secret': bool(cfg['client_secret']),
                'allowed_emails': cfg['allowed_emails'],
                'from_env': cfg['from_env'],
            },
            'smtp': {
                'enabled': scfg['enabled'],
                'host': scfg['host'],
                'port': scfg['port'],
                'user': scfg['user'],
                'has_password': bool(scfg['password']),
                'from_email': scfg['from_email'],
                'from_env': scfg['from_env'],
            },
        }
