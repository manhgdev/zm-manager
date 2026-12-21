import os
import time

import pytest
from fastapi.testclient import TestClient

from apps.mongodb_manager.backend.app import create_app
from shared.manager_core.auth import password_hash, password_matches, private_json


@pytest.fixture
def directory(tmp_path):
    private_json(tmp_path / 'admin.json', {'username': 'testadmin', 'password_hash': password_hash('test-only-password')})
    return tmp_path


def client_for(directory, public=False):
    if public:
        private_json(directory / 'deployment.json', {'public_url': 'https://mongo.example.com'})
    return TestClient(create_app(directory), base_url='https://mongo.example.com' if public else 'http://127.0.0.1',
                      headers={'X-MongoDB-Manager': '1'})


def login(client):
    response = client.post('/api/auth/login', json={'username': 'testadmin', 'password': 'test-only-password'})
    assert response.status_code == 200
    client.headers['X-CSRF-Token'] = response.json()['csrf']
    return response


def test_password_hash_not_plaintext(directory):
    raw = (directory / 'admin.json').read_text()
    assert 'test-only-password' not in raw
    assert os.stat(directory / 'admin.json').st_mode & 0o777 == 0o600
    assert password_matches('test-only-password', password_hash('test-only-password'))
    assert not password_matches('wrong', password_hash('test-only-password'))


def test_protected_routes_csrf_and_logout(directory):
    with client_for(directory) as api:
        assert not api.get('/api/auth/status').json()['authenticated']
        assert api.get('/api/state').status_code == 401
        assert api.post('/api/machines', json={'name': 'x', 'mode': 'local'}).status_code == 401
        response = login(api)
        cookie = response.headers['set-cookie']
        assert 'HttpOnly' in cookie and 'SameSite=strict' in cookie
        assert 'test-only-password' not in response.text
        assert api.get('/api/state').status_code == 200
        assert api.post('/api/machines', json={'name': 'x', 'mode': 'local'}, headers={'X-CSRF-Token': ''}).status_code == 403
        assert api.post('/api/machines', json={'name': 'x', 'mode': 'local'}, headers={'X-CSRF-Token': 'bad-token'}).status_code == 403
        assert api.post('/api/machines', json={'name': 'x', 'mode': 'local'}).status_code == 200
        old_cookie = api.cookies.get('mongo_manager_session')
        assert api.post('/api/auth/logout').status_code == 200
        api.cookies.set('mongo_manager_session', old_cookie, domain='127.0.0.1', path='/')
        assert api.get('/api/state').status_code == 401


def test_expired_and_rotated_sessions(directory):
    with client_for(directory) as api:
        login(api)
        value = api.app.state.store.all('sessions')[0]
        value['seen'] = time.time() - 1801
        api.app.state.store.save('sessions', value, value['id'])
        assert api.get('/api/state').status_code == 401
        login(api)
        cookie = api.cookies.get('mongo_manager_session')
        user = api.app.state.auth.admin
        api.app.state.auth.update_own_account(user['id'], 'testadmin', 'another-password', 'test-only-password')
    # A second installation still has the old bootstrap file.
    private_json(directory / 'admin.json', {'username': 'testadmin', 'password_hash': password_hash('test-only-password')})
    with client_for(directory) as api:
        api.cookies.set('mongo_manager_session', cookie, domain='127.0.0.1', path='/')
        assert api.get('/api/state').status_code == 401
        assert api.post('/api/auth/login', json={'username':'testadmin','password':'test-only-password'}).status_code == 401
        assert api.post('/api/auth/login', json={'username':'testadmin','password':'another-password'}).status_code == 200


def test_public_domain_https_origin_secure_cookie(directory):
    with client_for(directory, public=True) as api:
        assert api.get('/api/auth/status').status_code == 200
        assert api.get('/api/auth/status', headers={'Host': 'evil.invalid'}).status_code == 403
        assert api.get('http://mongo.example.com/api/auth/status').status_code == 403
        assert api.post('/api/auth/login', json={'username': 'testadmin', 'password': 'test-only-password'}, headers={'Origin': 'https://evil.invalid'}).status_code == 403
        response = login(api)
        assert '__Host-mongo_manager=' in response.headers['set-cookie']
        assert '; Secure' in response.headers['set-cookie']
        assert 'max-age=' in response.headers['strict-transport-security']
        assert api.get('/api/state').status_code == 200


def test_rate_limit_does_not_echo_password(directory):
    with client_for(directory) as api:
        for _ in range(5):
            response = api.post('/api/auth/login', json={'username': 'testadmin', 'password': 'wrong-secret'})
            assert response.status_code == 401
            assert 'wrong-secret' not in response.text
        assert api.post('/api/auth/login', json={'username': 'testadmin', 'password': 'wrong-secret'}).status_code == 429
        assert api.post('/api/auth/login', json={'username': 'testadmin', 'password': []}).status_code == 422


def test_public_mode_without_admin_refuses_startup(tmp_path):
    private_json(tmp_path / 'deployment.json', {'public_url': 'https://mongo.example.com'})
    with pytest.raises(RuntimeError, match='tài khoản'):
        with client_for(tmp_path):
            pass


@pytest.mark.parametrize(("kind", "field"), [("profiles", "password"), ("machines", "ssh_password")])
def test_admin_reveals_one_saved_password(directory, kind, field):
    with client_for(directory) as api:
        item = api.app.state.store.save(kind, {"name": "example", field: "example-only"})
        path = f"/api/{kind}/{item['id']}/reveal-password"
        assert api.post(path).status_code == 401
        login(api)
        assert api.post(path, headers={"X-CSRF-Token": ""}).status_code == 403
        response = api.post(path)
        assert response.json() == {"password": "example-only"}
        assert response.headers["cache-control"] == "no-store"
        assert "example-only" not in api.get("/api/state").text


def test_saved_mongo_account_password_lifecycle(directory):
    from unittest.mock import patch

    with client_for(directory) as api:
        login(api)
        db_profile = api.post('/api/profiles', json={'name':'Cluster', 'seeds':['localhost:27017'],
                              'username':'admin', 'password':'old-login'}).json()
        root = '/api/profiles/' + db_profile['id']
        path = root + '/user-password?database=shop&username=reader'
        with patch('apps.mongodb_manager.backend.app.client') as connect:
            assert api.put(path, json={'username':'reader','password':'saved-example'}).status_code == 200
            assert connect.call_args.args[0]['auth_db'] == 'shop'
            connect.return_value.__enter__.return_value.admin.command.assert_called_once_with('ping')
        assert api.post(path).json() == {'password':'saved-example'}
        assert api.post(path, headers={'X-CSRF-Token':''}).status_code == 403
        with patch('apps.mongodb_manager.backend.app.query', return_value=[{'user':'reader','db':'shop'}]):
            listed = api.get(root + '/query/users')
            assert listed.json()[0]['has_password'] and 'saved-example' not in listed.text
        assert 'saved-example' not in api.get('/api/state').text
        for action, params in [('password', {'database':'shop','username':'reader','password':'new-example-secret'}),
                               ('password', {'database':'admin','username':'admin','password':'new-admin-secret'}),
                               ('drop_user', {'database':'shop','username':'reader'})]:
            with patch('apps.mongodb_manager.backend.app.execute', return_value={'ok':1}):
                plan = api.post('/api/plans', json={'action':action,'profile_id':db_profile['id'],'params':params}).json()
                job = api.post('/api/jobs', json={'plan_id':plan['id'],'confirmation':plan['confirmation']}).json()
                for _ in range(100):
                    job = api.get('/api/jobs/' + job['id']).json()
                    if job['status'] == 'succeeded':
                        break
                    time.sleep(.01)
                assert job['status'] == 'succeeded'
                if action=='password':
                    assert api.post(root+'/user-password', params={k:params[k] for k in ('database','username')}).json()['password']==params['password']
        assert api.post(path).status_code==404
        assert api.post(root+'/reveal-password').json()['password']=='new-admin-secret'


def test_first_account_then_edit(tmp_path):
    original = {"username": "first", "password": "first-password"}
    updated = {"username": "updated", "password": "updated-password"}
    with client_for(tmp_path) as api:
        assert not api.get('/api/auth/status').json()['authenticated']
        assert api.get('/api/state').status_code == 401
        assert api.post('/api/auth/admin', json=original).status_code == 401
        session = api.post('/api/auth/setup', json=original).json()
        assert session['authenticated'] and api.get('/api/state').status_code == 200
        assert api.post('/api/auth/setup', json=updated).status_code == 409
        api.headers['X-CSRF-Token'] = session['csrf']
        assert api.post('/api/auth/admin', json=dict(updated,current_password='wrong')).status_code == 403
        assert api.post('/api/auth/admin', json=dict(updated,current_password=original['password'])).status_code == 200
        assert api.get('/api/state').status_code == 401
        assert api.post('/api/auth/login', json=original).status_code == 401
        assert api.post('/api/auth/login', json=updated).status_code == 200


def test_recovery_rotates_code_and_invalidates_session(tmp_path):
    original = {"username": "admin", "password": "old-password"}
    with client_for(tmp_path) as api:
        code = api.post('/api/auth/setup', json=original).json()['recovery_code']
        body = dict(original, password='new-password', recovery_code=code)
        assert api.post('/api/auth/recover', json=dict(body, recovery_code='invalid')).status_code == 403
        assert api.post('/api/auth/recover', json=dict(body, username='other')).status_code == 403
        api.cookies.clear()
        result = api.post('/api/auth/recover', json=body)
        assert result.status_code == 200 and result.json()['recovery_code'] != code
        assert code not in (tmp_path / 'admin.json').read_text()
        assert api.post('/api/auth/recover', json=body).status_code == 403
        assert api.post('/api/auth/login', json=original).status_code == 401
        assert api.post('/api/auth/login', json=dict(original,password='new-password')).status_code == 200


def test_user_registration_and_toggle(directory):
    with client_for(directory) as user_api, client_for(directory) as admin_api:
        # Self-registration is disabled by default
        assert user_api.post('/api/auth/register', json={'username': 'alice', 'password': 'alice-password'}).status_code == 403

        # Admin explicitly enables self-registration
        login(admin_api)
        assert admin_api.post('/api/auth/settings', json={'allow_registration': True}).status_code == 200

        # Public user registration creates a 'user' role with recovery code
        reg = user_api.post('/api/auth/register', json={'username': 'alice', 'password': 'alice-password'})
        assert reg.status_code == 200
        body = reg.json()
        assert body['authenticated'] and body['role'] == 'user' and body['recovery_code']
        user_api.headers['X-CSRF-Token'] = body['csrf']
        assert user_api.get('/api/users').status_code == 403

        # Duplicate username (case-insensitive) is rejected
        assert user_api.post('/api/auth/register', json={'username': 'Alice', 'password': 'alice-password'}).status_code == 409

        # Short PIN (<8 chars) is rejected; >=8 chars works
        assert user_api.post('/api/auth/register', json={'username': 'pinshort', 'password': 'old-password', 'recovery_pin': '2468'}).status_code == 422
        pin_reg = user_api.post('/api/auth/register', json={'username': 'pinuser', 'password': 'old-password', 'recovery_pin': '24681012'})
        assert pin_reg.status_code == 200
        assert user_api.post('/api/auth/recover', json={'username': 'pinuser', 'recovery_code': '24681012', 'password': 'new-password'}).status_code == 200
        assert user_api.post('/api/auth/login', json={'username': 'pinuser', 'password': 'new-password'}).status_code == 200

        # Admin disables self-registration
        assert admin_api.post('/api/auth/settings', json={'allow_registration': False}).status_code == 200
        assert user_api.post('/api/auth/register', json={'username': 'bob', 'password': 'bob-password'}).status_code == 403


def test_rbac_manager_and_admin_permissions(directory):
    with client_for(directory) as admin_api, client_for(directory) as mgr_api, client_for(directory) as user_api:
        login(admin_api)
        mgr = admin_api.post('/api/users', json={'username': 'mod1', 'password': 'mod1-password', 'role': 'manager'})
        assert mgr.status_code == 200 and mgr.json()['user']['role'] == 'manager'
        mgr_id = mgr.json()['user']['id']

        # Manager logs in
        m_login = mgr_api.post('/api/auth/login', json={'username': 'mod1', 'password': 'mod1-password'})
        assert m_login.status_code == 200
        mgr_api.headers['X-CSRF-Token'] = m_login.json()['csrf']

        # Manager can create 'user', cannot create 'manager' or 'admin'
        assert mgr_api.post('/api/users', json={'username': 'u1', 'password': 'u1-password', 'role': 'manager'}).status_code == 403
        u1 = mgr_api.post('/api/users', json={'username': 'u1', 'password': 'u1-password', 'role': 'user'})
        assert u1.status_code == 200
        u1_id = u1.json()['user']['id']

        # Manager cannot lock/delete admin, can lock/unlock user
        admin_id = admin_api.get('/api/auth/status').json()['user_id']
        assert mgr_api.patch(f'/api/users/{admin_id}', json={'active': False}).status_code == 403
        assert mgr_api.patch(f'/api/users/{u1_id}', json={'active': False}).status_code == 200
        assert user_api.post('/api/auth/login', json={'username': 'u1', 'password': 'u1-password'}).status_code == 401
        assert mgr_api.patch(f'/api/users/{u1_id}', json={'active': True}).status_code == 200
        assert user_api.post('/api/auth/login', json={'username': 'u1', 'password': 'u1-password'}).status_code == 200

        # Last active admin cannot lock or demote self
        assert admin_api.patch(f'/api/users/{admin_id}', json={'active': False}).status_code == 422
        assert admin_api.patch(f'/api/users/{admin_id}', json={'role': 'user'}).status_code == 422

        # Manager can delete user, cannot delete self or admin
        assert mgr_api.delete(f'/api/users/{mgr_id}').status_code == 422
        assert mgr_api.delete(f'/api/users/{u1_id}?delete_data=true').status_code == 200


def test_workspace_isolation_and_cross_access(directory):
    with client_for(directory) as admin_api, client_for(directory) as alice_api, client_for(directory) as bob_api:
        login(admin_api)
        assert admin_api.post('/api/auth/settings', json={'allow_registration': True}).status_code == 200
        admin_api.post('/api/machines', json={'name': 'admin-local', 'mode': 'local'})
        mgr = admin_api.post('/api/users', json={'username': 'mgr', 'password': 'mgr-password', 'role': 'manager'}).json()['user']

        r_a = alice_api.post('/api/auth/register', json={'username': 'alice', 'password': 'alice-password'}).json()
        alice_api.headers['X-CSRF-Token'] = r_a['csrf']
        # Regular user cannot create local machine (host RCE prevention), can create SSH machine
        assert alice_api.post('/api/machines', json={'name': 'alice-local', 'mode': 'local'}).status_code == 403
        assert alice_api.post('/api/machines', json={'name': 'alice-ssh', 'mode': 'ssh', 'host': 'alice.example.com', 'port': 22, 'user': 'ubuntu', 'ssh_auth': 'password', 'ssh_password': 'alice-ssh-password'}).status_code == 200

        r_b = bob_api.post('/api/auth/register', json={'username': 'bob', 'password': 'bob-password'}).json()
        bob_api.headers['X-CSRF-Token'] = r_b['csrf']

        # Bob only sees his own empty workspace, not Alice's or Admin's
        assert bob_api.get('/api/state').json()['machines'] == []
        # Bob cannot access Alice's workspace
        assert bob_api.get('/api/state', headers={'X-Workspace-User': r_a['user_id']}).status_code == 403

        # Admin can inspect Alice's workspace via X-Workspace-User
        alice_machines = admin_api.get('/api/state', headers={'X-Workspace-User': r_a['user_id']}).json()['machines']
        assert [m['name'] for m in alice_machines] == ['alice-ssh']

        # Manager can inspect Alice's workspace, but NOT Admin's workspace
        with client_for(directory) as mgr_api:
            m_login = mgr_api.post('/api/auth/login', json={'username': 'mgr', 'password': 'mgr-password'}).json()
            mgr_api.headers['X-CSRF-Token'] = m_login['csrf']
            assert mgr_api.get('/api/state', headers={'X-Workspace-User': r_a['user_id']}).status_code == 200
            admin_id = admin_api.get('/api/auth/status').json()['user_id']
            assert mgr_api.get('/api/state', headers={'X-Workspace-User': admin_id}).status_code == 403


def test_remember_7_days_skips_idle_timeout(tmp_path):
    import hashlib
    from shared.manager_core import auth as auth_mod

    directory = tmp_path / 'data'
    with client_for(directory) as api:
        setup = api.post('/api/auth/setup', json={'username': 'testadmin', 'password': 'test-only-password'})
        assert setup.status_code == 200
    with client_for(directory) as api:
        res = api.post('/api/auth/login', json={'username': 'testadmin', 'password': 'test-only-password', 'remember': True})
        assert res.status_code == 200
        assert 'Max-Age=604800' in (res.headers.get('set-cookie') or '')
        token = res.cookies.get('mongo_manager_session')
        assert token
        record_id = hashlib.sha256(token.encode()).hexdigest()
        stored = api.app.state.auth.store.get('sessions', record_id)
        assert stored['no_idle'] is True
        assert auth_mod._session_expired(stored, stored['seen'] + 31 * 60) is False
        assert auth_mod._session_expired(stored, stored['seen'] + 6 * 24 * 3600) is False
        assert auth_mod._session_expired(stored, stored['seen'] + 7 * 24 * 3600 + 1) is True


def test_privacy_policy_public_route(tmp_path):
    with client_for(tmp_path / 'data') as api:
        res = api.get('/privacy')
        assert res.status_code == 200
        assert 'Chính sách bảo mật' in res.text
        assert 'Privacy Policy' in res.text


def test_explicit_admin_reset_updates_database(directory, monkeypatch):
    import sys
    from apps.mongodb_manager.backend import manage
    with client_for(directory) as api:
        login(api)
    monkeypatch.setattr(sys, 'argv', ['manage', '--data-dir', str(directory), 'create-admin',
                                      '--username', 'renamed', '--replace'])
    monkeypatch.setattr(manage.getpass, 'getpass', lambda _: 'replacement-password')
    manage.main()
    with client_for(directory) as api:
        assert api.post('/api/auth/login', json={'username':'renamed','password':'replacement-password'}).is_success
        assert len(api.app.state.auth.users()) == 1


def test_password_policy_admin_and_common_passwords(tmp_path):
    with client_for(tmp_path) as api:
        # Rejects <6 chars, repeated single char, common weak passwords, and username == password
        assert api.post('/api/auth/setup', json={'username': 'rootadm', 'password': '12345'}).status_code == 422
        assert api.post('/api/auth/setup', json={'username': 'rootadm', 'password': 'a' * 8}).status_code == 422
        assert api.post('/api/auth/setup', json={'username': 'rootadm', 'password': 'rootadm'}).status_code == 422
        ok = api.post('/api/auth/setup', json={'username': 'rootadm', 'password': 'MyPass99!'})
        assert ok.status_code == 200


def test_recovery_and_email_otp_rate_limiting_and_lockout(tmp_path):
    with client_for(tmp_path) as api:
        setup = api.post('/api/auth/setup', json={'username': 'secadmin', 'password': 'Strong-Admin-Pass-2026!'})
        assert setup.status_code == 200
        # 5 wrong recovery attempts trigger 429 rate limit
        for _ in range(5):
            r = api.post('/api/auth/recover', json={'username': 'secadmin', 'recovery_code': 'wrong-code', 'password': 'Another-Strong-Pass-2026!'})
            assert r.status_code == 403
        blocked = api.post('/api/auth/recover', json={'username': 'secadmin', 'recovery_code': 'wrong-code', 'password': 'Another-Strong-Pass-2026!'})
        assert blocked.status_code == 429

        # Email OTP: 5 wrong attempts invalidate the OTP and trigger 429
        admin_user = api.app.state.auth.admin
        admin_user['email'] = 'secadmin@example.com'
        api.app.state.store.save('users', admin_user, admin_user['id'])
        code, _ = api.app.state.auth.request_email_reset('secadmin', client_ip='10.0.0.1')
        for i in range(5):
            r = api.post('/api/auth/reset-email', json={'identifier': 'secadmin', 'code': f'00000{i}', 'password': 'New-Strong-Admin-2026!'})
            assert r.status_code == 401
        assert api.post('/api/auth/reset-email', json={'identifier': 'secadmin', 'code': code, 'password': 'New-Strong-Admin-2026!'}).status_code == 429

        # Fresh OTP with clean IP succeeds (verifying persistent NameError fix)
        api.app.state.auth.failures.clear()
        fresh_user = api.app.state.auth.admin
        fresh_user['email_reset_sent'] = 0
        api.app.state.store.save('users', fresh_user, fresh_user['id'])
        code2, _ = api.app.state.auth.request_email_reset('secadmin', client_ip='10.0.0.2')
        ok_reset = api.post('/api/auth/reset-email', json={'identifier': 'secadmin', 'code': code2, 'password': 'Updated-Strong-Admin-2026!'})
        assert ok_reset.status_code == 200
        assert ok_reset.json()['authenticated'] is True


def test_app_client_header_spoofing_blocked(directory):
    with client_for(directory) as api:
        spoofed = api.post(
            '/api/auth/login',
            json={'username': 'testadmin', 'password': 'test-only-password'},
            headers={'X-ZM-App': 'desktop', 'User-Agent': 'ZMManagerApp/1.0'},
        )
        assert spoofed.status_code == 200
        cookie = spoofed.headers.get('set-cookie', '')
        assert 'Max-Age=28800' in cookie
        assert 'unsafe-eval' not in (spoofed.headers.get('content-security-policy') or '')
        stored = api.app.state.store.all('sessions')[-1]
        assert stored['persistent'] is False


def test_auth_settings_and_storage_config_mask_secrets(directory):
    with client_for(directory) as api:
        login(api)
        saved = api.post('/api/auth/settings', json={
            'allow_registration': False,
            'google_client_id': 'cid-123',
            'google_client_secret': 'super-secret-google',
            'smtp_host': 'smtp.example.com',
            'smtp_port': 587,
            'smtp_user': 'mailer@example.com',
            'smtp_password': 'super-secret-smtp',
        })
        assert saved.status_code == 200
        assert 'super-secret-google' not in saved.text
        assert 'super-secret-smtp' not in saved.text
        assert saved.json()['google']['has_secret'] is True
        assert saved.json()['smtp']['has_password'] is True

        fetched = api.get('/api/auth/settings')
        assert fetched.status_code == 200
        assert 'super-secret-google' not in fetched.text
        assert 'super-secret-smtp' not in fetched.text
        assert 'client_secret' not in fetched.json()['google']
        assert 'password' not in fetched.json()['smtp']

        # Storage presets do not leak plaintext MongoDB URI password
        api.post('/api/profiles', json={'name': 'Cluster', 'seeds': ['localhost:27017'], 'username': 'dbadm', 'password': 'mongo-secret-pw'})
        cfg = api.get('/api/storage/config')
        assert cfg.status_code == 200
        assert 'mongo-secret-pw' not in cfg.text
        assert cfg.json()['presets'] and 'uri' not in cfg.json()['presets'][0]


def test_google_oauth_blocks_first_admin_and_sub_overwrite(tmp_path):
    with client_for(tmp_path) as api:
        # Cannot auto-create admin via Google OAuth when no admin exists
        with pytest.raises(PermissionError):
            api.app.state.auth.login_with_google('sub-1', 'first@example.com')

        api.post('/api/auth/setup', json={'username': 'realadmin', 'password': 'Strong-Admin-Pass-2026!'})
        admin = api.app.state.auth.admin
        api.app.state.auth.link_google_account(admin['id'], 'sub-original', 'admin@example.com')
        # Different Google sub with same email must NOT overwrite existing google_sub
        with pytest.raises(PermissionError):
            api.app.state.auth.login_with_google('sub-attacker', 'admin@example.com')


def test_websocket_terminal_rejects_cross_origin(directory):
    from starlette.websockets import WebSocketDisconnect
    from gateway.app import create_app as create_gateway_app

    with TestClient(
        create_gateway_app(directory),
        base_url='http://127.0.0.1',
        headers={'X-MongoDB-Manager': '1'},
    ) as api:
        login(api)
        machine = api.post('/api/vps/machines', json={'name': 'Local', 'mode': 'local'}).json()
        with pytest.raises(WebSocketDisconnect) as exc_info:
            with api.websocket_connect(
                f"/api/vps/machines/{machine['id']}/terminal",
                headers={'Origin': 'https://evil.example'},
            ):
                pass
        assert exc_info.value.code == 4403


def test_mongo_backend_does_not_write_cipher_key_to_db(tmp_path, monkeypatch):
    from cryptography.fernet import Fernet
    from shared.manager_core.store import Store, _MongoBackend

    class _Col:
        def __init__(self):
            self.docs = {}
        def find_one(self, flt, proj=None):
            return self.docs.get(flt.get('_id'))
        def replace_one(self, flt, doc, upsert=False):
            self.docs[flt['_id']] = dict(doc)
            return type('R', (), {'matched_count': 1})()

    class _DB:
        def __init__(self):
            self.cols = {}
        def __getitem__(self, name):
            return self.cols.setdefault(name, _Col())

    class _Client:
        def __init__(self):
            self.dbs = {}
        def __getitem__(self, name):
            return self.dbs.setdefault(name, _DB())

    key = Fernet.generate_key().decode('utf-8')
    monkeypatch.setenv('ZM_ENCRYPTION_KEY', key)
    store = Store(tmp_path)
    assert store.key_bytes == key.encode('utf-8')
    fc = _Client()
    mb = _MongoBackend('mongodb://localhost:27017', 'zm_manager', store.cipher, client=fc, local_key_bytes=store.key_bytes)
    mb.save('machines', {'name': 'vps1', 'ssh_password': 'secret-value'})
    assert '_zm_meta' not in fc['zm_manager'].cols or 'cipher_key' not in fc['zm_manager']['_zm_meta'].docs


def test_dual_backend_mirrors_mongo_writes_to_sqlite(tmp_path):
    from shared.manager_core.store import Store, _DualBackend, _MongoBackend

    class _Col:
        def __init__(self):
            self.docs = {}
        def find_one(self, flt, proj=None):
            return self.docs.get(flt.get('_id'))
        def find(self, flt=None):
            return list(self.docs.values())
        def replace_one(self, flt, doc, upsert=False):
            self.docs[flt['_id']] = dict(doc)
            return type('R', (), {'matched_count': 1})()
        def delete_one(self, flt):
            existed = flt['_id'] in self.docs
            self.docs.pop(flt['_id'], None)
            return type('R', (), {'deleted_count': 1 if existed else 0})()

    class _DB:
        def __init__(self):
            self.cols = {}
        def __getitem__(self, name):
            return self.cols.setdefault(name, _Col())

    class _Client:
        def __init__(self):
            self.dbs = {}
        def __getitem__(self, name):
            return self.dbs.setdefault(name, _DB())

    store = Store(tmp_path)
    mb = _MongoBackend('mongodb://localhost:27017', 'zm_manager', store.cipher, client=_Client())
    dual = _DualBackend(mb, store.sqlite_backend())

    saved = dual.save('oauth', {'client_id': 'cid-1', 'secret': 'sec-1'}, 'google')
    assert store.sqlite_backend().get('oauth', 'google')['client_id'] == 'cid-1'

    dual.update_fields('oauth', 'google', {'client_id': 'cid-2'})
    assert store.sqlite_backend().get('oauth', 'google')['client_id'] == 'cid-2'

    assert dual.delete('oauth', 'google') is True
    with pytest.raises(KeyError):
        store.sqlite_backend().get('oauth', 'google')


def test_migrate_store_prefer_newer_skips_stale_records(tmp_path):
    from shared.manager_core.store import Store, migrate_store

    src = Store(tmp_path / 'src')
    dst = Store(tmp_path / 'dst')

    # Older record in source, newer record in target
    src.sqlite_backend().save('users', {'username': 'manhg', 'email': '', '_updated_at': 100.0}, 'u1')
    dst.sqlite_backend().save('users', {'username': 'manhg', 'email': 'new@example.com', '_updated_at': 200.0}, 'u1')
    # Brand-new record in source should still migrate
    src.sqlite_backend().save('machines', {'name': 'fresh-vps', 'mode': 'ssh', 'host': '1.2.3.4', 'port': 22, 'user': 'root', '_updated_at': 300.0}, 'm1')

    res = migrate_store(src.sqlite_backend(), dst.sqlite_backend(), prefer_newer=True)
    assert res['skipped'] == 1
    assert res['migrated'] == 1
    assert dst.sqlite_backend().get('users', 'u1')['email'] == 'new@example.com'
    assert dst.sqlite_backend().get('machines', 'm1')['name'] == 'fresh-vps'


def test_setup_rejects_remote_ip_without_token(tmp_path, monkeypatch):
    from starlette.requests import Request
    from apps.mongodb_manager.backend.app import create_app

    app = create_app(tmp_path)
    # Simulate a non-loopback client calling /api/auth/setup directly via ASGI scope
    with TestClient(app, base_url='http://127.0.0.1', headers={'X-MongoDB-Manager': '1'}) as api:
        original_client = Request.client
        monkeypatch.setattr(Request, 'client', property(lambda self: type('Addr', (), {'host': '203.0.113.99', 'port': 54321})()))
        r_denied = api.post('/api/auth/setup', json={'username': 'remoteadm', 'password': 'Strong-Admin-Pass-2026!'})
        assert r_denied.status_code == 403

        monkeypatch.setenv('ZM_SETUP_TOKEN', 'setup-secret-token-xyz')
        r_wrong = api.post(
            '/api/auth/setup',
            json={'username': 'remoteadm', 'password': 'Strong-Admin-Pass-2026!'},
            headers={'X-Setup-Token': 'wrong-token'},
        )
        assert r_wrong.status_code == 403

        r_ok = api.post(
            '/api/auth/setup',
            json={'username': 'remoteadm', 'password': 'Strong-Admin-Pass-2026!'},
            headers={'X-Setup-Token': 'setup-secret-token-xyz'},
        )
        assert r_ok.status_code == 200
        monkeypatch.setattr(Request, 'client', original_client)


def test_non_admin_blocked_from_local_vps_and_reserved_usernames(directory):
    from gateway.app import create_app as create_gateway_app

    with TestClient(
        create_gateway_app(directory),
        base_url='http://127.0.0.1',
        headers={'X-MongoDB-Manager': '1'},
    ) as admin_api, TestClient(
        create_gateway_app(directory),
        base_url='http://127.0.0.1',
        headers={'X-MongoDB-Manager': '1'},
    ) as user_api:
        login(admin_api)
        assert admin_api.post('/api/auth/settings', json={'allow_registration': True}).status_code == 200

        # Reserved admin-like usernames cannot be self-registered
        for reserved in ('admin', 'Root', 'administrator'):
            assert user_api.post('/api/auth/register', json={'username': reserved, 'password': 'Valid-User-Pass-2026!'}).status_code == 422

        reg = user_api.post('/api/auth/register', json={'username': 'normaluser', 'password': 'Valid-User-Pass-2026!'})
        assert reg.status_code == 200
        user_api.headers['X-CSRF-Token'] = reg.json()['csrf']

        # Non-admin cannot create local VPS machine
        assert user_api.post('/api/vps/machines', json={'name': 'Host', 'mode': 'local'}).status_code == 403
        # Non-admin cannot target localhost/private IP or use host SSH key/agent
        assert user_api.post('/api/vps/machines', json={'name': 'Loop', 'mode': 'ssh', 'host': '127.0.0.1', 'user': 'root', 'ssh_auth': 'password', 'ssh_password': 'pw'}).status_code == 403
        assert user_api.post('/api/vps/machines', json={'name': 'HostKey', 'mode': 'ssh', 'host': 'user.example.com', 'user': 'root', 'ssh_auth': 'key', 'identity': ''}).status_code == 403
        assert user_api.post('/api/vps/machines', json={'name': 'HostKeyPath', 'mode': 'ssh', 'host': 'user.example.com', 'user': 'root', 'ssh_auth': 'key', 'identity': '/root/.ssh/id_rsa'}).status_code == 403
        # Non-admin CAN use workspace-imported db://ssh-keys/... on a public host
        assert user_api.post('/api/vps/machines', json={'name': 'OwnKey', 'mode': 'ssh', 'host': 'user.example.com', 'user': 'ubuntu', 'ssh_auth': 'key', 'identity': 'db://ssh-keys/key123'}).status_code == 201
        # Non-admin cannot SSRF localhost/metadata via Storage API or probe system DB
        assert user_api.post('/api/storage/test', json={'uri': 'mongodb://127.0.0.1:27017/'}).status_code == 403
        assert user_api.post('/api/storage/test', json={'uri': ''}).status_code == 403
        assert user_api.post('/api/storage/switch', json={'mode': 'custom', 'backend': 'mongodb', 'uri': 'mongodb://169.254.169.254:27017/'}).status_code == 403
        # Admin CAN create local VPS machine
        assert admin_api.post('/api/vps/machines', json={'name': 'Host', 'mode': 'local'}).status_code == 201


def test_google_oauth_desktop_nonce_requires_server_start_and_poll_secret(directory):
    with client_for(directory) as api:
        login(api)
        api.post('/api/auth/settings', json={
            'allow_registration': False,
            'google_client_id': 'cid-123',
            'google_client_secret': 'csec-123',
        })
        # Forged desktop_nonce must be rejected (prevents OAuth phishing session theft)
        forged = api.get('/api/auth/google/login?desktop_nonce=attacker-fixed-nonce', follow_redirects=False)
        assert forged.status_code == 400

        # Server-issued nonce + poll_secret
        started = api.post('/api/auth/google/desktop-start', json={})
        assert started.status_code == 200
        nonce = started.json()['nonce']
        poll_secret = started.json()['poll_secret']

        # Polling without secret or with wrong secret is rejected with 403
        assert api.get(f'/api/auth/google/desktop-poll?nonce={nonce}').status_code == 403
        assert api.get(f'/api/auth/google/desktop-poll?nonce={nonce}', headers={'X-OAuth-Poll-Secret': 'wrong'}).status_code == 403

        # Polling with valid secret returns pending
        ok_poll = api.get(f'/api/auth/google/desktop-poll?nonce={nonce}', headers={'X-OAuth-Poll-Secret': poll_secret})
        assert ok_poll.status_code == 200 and ok_poll.json() == {'status': 'pending'}

        # Valid server-issued nonce can start Google login redirect once, cannot be reused
        redir = api.get(f'/api/auth/google/login?desktop_nonce={nonce}', follow_redirects=False)
        assert redir.status_code == 302
        reused = api.get(f'/api/auth/google/login?desktop_nonce={nonce}', follow_redirects=False)
        assert reused.status_code == 400


def test_round2_sftp_local_oci_profile_ssrf_and_cross_workspace_ssh_key(directory):
    from gateway.app import create_app as create_gateway_app
    from shared.manager_core.ssh_transport import identity_file, save_ssh_key_to_store
    from apps.vps_manager.backend import sftp_service

    with TestClient(
        create_gateway_app(directory),
        base_url='http://127.0.0.1',
        headers={'X-MongoDB-Manager': '1'},
    ) as admin_api, TestClient(
        create_gateway_app(directory),
        base_url='http://127.0.0.1',
        headers={'X-MongoDB-Manager': '1'},
    ) as user_api:
        login(admin_api)
        assert admin_api.post('/api/auth/settings', json={'allow_registration': True}).status_code == 200
        reg = user_api.post('/api/auth/register', json={'username': 'lowpriv', 'password': 'Valid-User-Pass-2026!'})
        assert reg.status_code == 200
        user_api.headers['X-CSRF-Token'] = reg.json()['csrf']

        # 1. Non-admin is blocked from SFTP __local__ (host file read/write/delete/transfer)
        assert user_api.get('/api/vps/machines/__local__/sftp/list?path=/').status_code == 403
        assert user_api.get('/api/vps/machines/__local__/sftp/file?path=/etc/hosts').status_code == 403
        assert user_api.put('/api/vps/machines/__local__/sftp/file', json={'path': '/tmp/x', 'content': 'pwn'}).status_code == 403
        assert user_api.post('/api/vps/machines/__local__/sftp/delete', json={'paths': ['/tmp/x']}).status_code == 403
        assert user_api.post('/api/vps/sftp/transfer', json={'source_machine': '__local__', 'target_machine': '__local__', 'paths': ['/etc/hosts'], 'target_dir': '/tmp'}).status_code == 403
        # Admin CAN still use SFTP __local__
        assert admin_api.get(f'/api/vps/machines/__local__/sftp/list?path={directory}').status_code == 200

        # 2. Cross-workspace db://ssh-keys/<id> isolation
        admin_store = admin_api.app.state.workspaces.get_store('default')
        user_ws = reg.json()['workspace_id']
        user_store = admin_api.app.state.workspaces.get_store(user_ws)
        saved_key = save_ssh_key_to_store(admin_store, 'admin_id_ed25519', '-----BEGIN OPENSSH PRIVATE KEY-----\nADMINKEY\n-----END OPENSSH PRIVATE KEY-----')
        # Admin store resolves its own key
        with identity_file({'identity': saved_key['path']}, store=admin_store) as key_path:
            assert key_path and 'ADMINKEY' in open(key_path).read()
        # User store MUST NOT resolve Admin's key via global _KEY_STORES
        with pytest.raises(RuntimeError):
            with identity_file({'identity': saved_key['path']}, store=user_store):
                pass

        # 3. Non-admin blocked from OCI instance_principal
        assert user_api.post('/api/vps/oci/accounts', json={'name': 'HostOCI', 'auth': 'instance_principal', 'region': 'ap-singapore-1'}).status_code == 403

        # 4. Non-admin blocked from MongoDB Profile internal seeds (SSRF) and local tls_ca
        assert user_api.post('/api/profiles', json={'name': 'LocalDB', 'seeds': ['127.0.0.1:27017']}).status_code == 403
        assert user_api.post('/api/profiles/probe', json={'name': 'MetaDB', 'seeds': ['169.254.169.254:27017']}).status_code == 403
        assert user_api.post('/api/profiles', json={'name': 'TlsProbe', 'seeds': ['mongo.example.com:27017'], 'tls': True, 'tls_ca': '/etc/passwd'}).status_code == 403
        # Admin CAN still save local MongoDB profiles
        assert admin_api.post('/api/profiles', json={'name': 'AdminLocalDB', 'seeds': ['127.0.0.1:27017']}).status_code == 200

        # 5. SFTP _open_ssh_client disables look_for_keys & allow_agent when using db://ssh-keys/
        captured = {}
        orig_connect = sftp_service.paramiko.SSHClient.connect
        try:
            def fake_connect(self, **kwargs):
                captured.update(kwargs)
            sftp_service.paramiko.SSHClient.connect = fake_connect
            sftp_service._open_ssh_client(
                {'host': 'vps.example.com', 'port': 22, 'user': 'ubuntu', 'ssh_auth': 'key', 'identity': saved_key['path']},
                store=admin_store,
            )
        finally:
            sftp_service.paramiko.SSHClient.connect = orig_connect
        assert captured.get('look_for_keys') is False
        assert captured.get('allow_agent') is False
