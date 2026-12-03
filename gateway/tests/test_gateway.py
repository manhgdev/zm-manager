from threading import Event
from fastapi.testclient import TestClient
from gateway.app import create_app
from apps.vps_manager.backend import app as vps


def test_two_views_share_login_machine_and_active_job(tmp_path, monkeypatch):
    started, finish = Event(), Event()

    def execute(machine, action, params, emit):
        started.set()
        finish.wait(5)
        return {"installed": True}

    monkeypatch.setattr(vps, "worker", execute)
    with TestClient(
        create_app(tmp_path),
        base_url="http://127.0.0.1",
        headers={"X-MongoDB-Manager": "1"},
    ) as client:
        assert client.get("/").status_code == client.get("/vps/").status_code == 200
        client.headers["X-CSRF-Token"] = client.post(
            "/api/auth/setup", json={"username": "operator", "password": "fixture-pass"}
        ).json()["csrf"]
        ident = client.post(
            "/api/vps/machines", json={"name": "Local", "mode": "local"}
        ).json()["id"]
        try:
            job = client.post(
                f"/api/vps/machines/{ident}/install", json={"packages": ["nginx"]}
            ).json()
            assert started.wait(2)
            assert client.get("/api/state").json()["jobs"][0]["id"] == job["id"]
            assert (
                client.get(f"/api/vps/machines/{ident}/jobs").json()[0]["id"]
                == job["id"]
            )
            preview = client.post(
                "/api/plans",
                json={
                    "action": "install",
                    "machine_id": ident,
                    "params": {"series": "9.0"},
                },
            )
            assert (
                preview.status_code == 409
                and preview.headers["X-Active-Job"] == job["id"]
            )
            conflict = client.post(
                f"/api/vps/machines/{ident}/install", json={"packages": ["git"]}
            )
            assert (
                conflict.status_code == 409
                and conflict.headers["X-Active-Job"] == job["id"]
            )
        finally:
            finish.set()


def test_login_assets_available_for_both_standalone_apps(tmp_path):
    from apps.mongodb_manager.backend.app import create_app as mongo_app

    for factory, stylesheet in [(mongo_app, "/static/styles.css"), (vps.create_app, "/vps/static/manager.css")]:
        with TestClient(factory(tmp_path), base_url="http://127.0.0.1") as client:
            assert "/manager-login/account.js" in client.get("/login").text
            assert client.get("/manager-login/account.js").status_code == 200
            assert client.get("/manager-login/session.js").status_code == 200
            css = client.get("/manager-login/styles.css")
            assert css.status_code == 200 and css.url.path == stylesheet


def test_seo_metadata_and_fast_cache_headers(tmp_path):
    with TestClient(
        create_app(tmp_path),
        base_url="http://127.0.0.1",
        headers={"X-MongoDB-Manager": "1"},
    ) as client:
        robots = client.get("/robots.txt")
        assert robots.status_code == 200
        assert "Sitemap: http://127.0.0.1/sitemap.xml" in robots.text
        assert "Disallow: /api/" in robots.text

        sitemap = client.get("/sitemap.xml")
        assert sitemap.status_code == 200
        assert "application/xml" in sitemap.headers["content-type"]
        assert "<loc>http://127.0.0.1/</loc>" in sitemap.text
        assert "<loc>http://127.0.0.1/vps/</loc>" in sitemap.text

        for manifest_path in ("/manifest.webmanifest", "/vps/manifest.webmanifest"):
            m = client.get(manifest_path)
            assert m.status_code == 200
            assert m.json()["start_url"] in {"/", "/vps/"}
            assert m.headers["cache-control"] == "public, max-age=3600"

        for icon_path in ("/favicon.ico", "/favicon.svg", "/vps/favicon.svg"):
            icon = client.get(icon_path)
            assert icon.status_code == 200
            assert "image/svg+xml" in icon.headers["content-type"]
            assert icon.headers["cache-control"] == "public, max-age=3600"
            assert "<svg" in icon.text
            assert "%23" not in icon.text

        mongo_html = client.get("/")
        assert mongo_html.status_code == 200
        assert 'name="description"' in mongo_html.text
        assert 'property="og:title"' in mongo_html.text
        assert 'rel="canonical" href="http://127.0.0.1/"' in mongo_html.text
        assert '"@type": "SoftwareApplication"' in mongo_html.text
        assert mongo_html.headers["cache-control"] == "no-cache, must-revalidate"
        assert mongo_html.headers.get("etag")
        assert client.get("/", headers={"If-None-Match": mongo_html.headers["etag"]}).status_code == 304

        vps_html = client.get("/vps/")
        assert vps_html.status_code == 200
        assert 'name="description"' in vps_html.text
        assert 'property="og:title"' in vps_html.text
        assert 'rel="canonical" href="http://127.0.0.1/vps/"' in vps_html.text
        assert "xterm.min.js" not in vps_html.text
        assert "deploy.js" not in vps_html.text
        assert "?v=16" not in vps_html.text

        login_html = client.get("/login")
        assert login_html.status_code == 200
        assert 'content="noindex, nofollow"' in login_html.text
        assert 'rel="canonical" href="http://127.0.0.1/login"' in login_html.text

        versioned_css = client.get("/static/styles.css?v=3")
        assert versioned_css.status_code == 200
        assert versioned_css.headers["cache-control"] == "public, max-age=31536000, immutable"

        vendor_js = client.get("/vps/static/vendor/xterm.min.js")
        assert vendor_js.status_code == 200
        assert vendor_js.headers["cache-control"] == "public, max-age=31536000, immutable"

        api_status = client.get("/api/auth/status")
        assert api_status.status_code == 200
        assert api_status.headers["cache-control"] == "no-store"


def test_landing_page_routes_assets_and_seo(tmp_path):
    with TestClient(
        create_app(tmp_path),
        base_url="http://127.0.0.1",
        headers={"X-MongoDB-Manager": "1"},
    ) as client:
        for short_path in ("/landing-page", "/landing-page/"):
            redir = client.get(short_path, follow_redirects=False)
            assert redir.status_code == 307
            assert redir.headers["location"] == "/landing-page/index.html"

        redir_qs = client.get("/landing-page/?next=%2Fvps%2F", follow_redirects=False)
        assert redir_qs.status_code == 307
        assert redir_qs.headers["location"] == "/landing-page/index.html?next=%2Fvps%2F"

        html = client.get("/landing-page/index.html")
        assert html.status_code == 200
        assert 'rel="canonical" href="http://127.0.0.1/landing-page/index.html"' in html.text
        assert "/landing-page/landing.css?v=" in html.text
        assert "/landing-page/landing.js?v=" in html.text
        assert html.headers["cache-control"] == "no-cache, must-revalidate"
        assert html.headers.get("etag")
        assert client.get(
            "/landing-page/index.html",
            headers={"If-None-Match": html.headers["etag"]},
        ).status_code == 304

        css = client.get("/landing-page/landing.css?v=1")
        assert css.status_code == 200
        assert css.headers["cache-control"] == "public, max-age=31536000, immutable"

        js = client.get("/landing-page/landing.js?v=1")
        assert js.status_code == 200
        assert js.headers["cache-control"] == "public, max-age=31536000, immutable"

        mongo_img = client.get("/landing-page/previews/mongodb-manager/guide-overview.webp")
        assert mongo_img.status_code == 200
        assert mongo_img.headers["content-type"].startswith("image/")

        vps_img = client.get("/landing-page/previews/vps-manager/server-health.webp")
        assert vps_img.status_code == 200
        assert vps_img.headers["content-type"].startswith("image/")

        # Reject non-image files and traversal attempts
        assert client.get("/landing-page/previews/mongodb-manager/guide-overview.jpg.bk3").status_code == 404
        assert client.get("/landing-page/previews/other/test.jpg").status_code == 404
        assert client.get("/landing-page/unknown.txt").status_code == 404

        assert "Allow: /landing-page/" in client.get("/robots.txt").text
        assert "<loc>http://127.0.0.1/landing-page/index.html</loc>" in client.get("/sitemap.xml").text

