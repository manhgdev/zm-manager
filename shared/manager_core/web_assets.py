"""Shared SEO metadata, HTML rendering, ETag, and automatic asset cache-busting."""

import hashlib
import html
import json
import os
import re
import time
from pathlib import Path

from fastapi import Request
from fastapi.responses import HTMLResponse, JSONResponse, PlainTextResponse, Response

_ASSET_VERSION_RE = re.compile(r"\?v=[A-Za-z0-9_-]+")
_DESKTOP_BOOT_TAG = str(int(time.time()))
_HTML_CACHE: dict[Path, tuple[int, str]] = {}
_VERSION_CACHE: dict[tuple[Path, ...], tuple[int, str]] = {}

_FAVICON_SVG = (
    "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'>"
    "<defs>"
    "<linearGradient id='bg' x1='0' y1='0' x2='1' y2='1'>"
    "<stop offset='0%' stop-color='#0b3d2b'/>"
    "<stop offset='100%' stop-color='#186b4b'/>"
    "</linearGradient>"
    "</defs>"
    "<rect x='2' y='2' width='60' height='60' rx='16' fill='url(#bg)' stroke='#34a87a' stroke-opacity='0.35' stroke-width='2'/>"
    "<path d='M32 11C21 21 18 33 24 43C27 47 30 49 32 50C34 49 37 47 40 43C46 33 43 21 32 11Z' fill='#a8ef7a'/>"
    "<path d='M32 11C21 21 18 33 24 43C27 47 30 49 32 50V11Z' fill='#e6f9c8'/>"
    "<path d='M32 22V53' stroke='#0d4430' stroke-width='3.2' stroke-linecap='round'/>"
    "</svg>"
)

_VPS_FAVICON_SVG = (
    "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'>"
    "<defs>"
    "<linearGradient id='bg' x1='0' y1='0' x2='1' y2='1'>"
    "<stop offset='0%' stop-color='#0b3d2b'/>"
    "<stop offset='100%' stop-color='#186b4b'/>"
    "</linearGradient>"
    "</defs>"
    "<rect x='2' y='2' width='60' height='60' rx='16' fill='url(#bg)' stroke='#34a87a' stroke-opacity='0.35' stroke-width='2'/>"
    "<path d='M18 22L29 32L18 42' fill='none' stroke='#e6f9c8' stroke-width='5.5' stroke-linecap='round' stroke-linejoin='round'/>"
    "<path d='M34 42H46' fill='none' stroke='#7ee787' stroke-width='5.5' stroke-linecap='round'/>"
    "</svg>"
)


def _read_template(path: Path) -> str:
    mtime_ns = path.stat().st_mtime_ns
    cached = _HTML_CACHE.get(path)
    if cached and cached[0] == mtime_ns:
        return cached[1]
    content = path.read_text(encoding="utf-8")
    _HTML_CACHE[path] = (mtime_ns, content)
    return content


def compute_asset_version(*directories: Path) -> str:
    """Return a short cache-busting token derived from static JS/CSS mtimes."""
    dirs = tuple(d for d in directories if d.is_dir())
    if not dirs:
        return "1"
    files: list[tuple[str, int, int]] = []
    max_mtime = 0
    for directory in dirs:
        for file in sorted(directory.rglob("*")):
            if file.is_file() and file.suffix in {".js", ".css"}:
                st = file.stat()
                max_mtime = max(max_mtime, st.st_mtime_ns)
                files.append((file.name, st.st_size, st.st_mtime_ns))
    cached = _VERSION_CACHE.get(dirs)
    if cached and cached[0] == max_mtime:
        return cached[1]
    digest = hashlib.sha256(
        "|".join(f"{n}:{s}:{m}" for n, s, m in files).encode("utf-8")
    ).hexdigest()[:8]
    _VERSION_CACHE[dirs] = (max_mtime, digest)
    return digest


def render_html_page(
    html_path: Path,
    request: Request,
    *,
    canonical_path: str,
    asset_dirs: tuple[Path, ...] = (),
    app_name: str | None = None,
    app_description: str | None = None,
) -> Response:
    """Serve HTML with automatic ?v= asset versioning, canonical/og:url, JSON-LD, and ETag."""
    raw = _read_template(html_path)
    version = compute_asset_version(*asset_dirs)
    rendered = _ASSET_VERSION_RE.sub(f"?v={version}-{_DESKTOP_BOOT_TAG}" if os.environ.get("ZM_DESKTOP_MODE") == "1" else f"?v={version}", raw)

    base = str(request.base_url).rstrip("/")
    canonical_url = f"{base}{canonical_path}"
    safe_url = html.escape(canonical_url, quote=True)

    extra_head = [
        f'<link rel="canonical" href="{safe_url}">',
        f'<meta property="og:url" content="{safe_url}">',
    ]
    if app_name and app_description:
        ld_payload = json.dumps(
            {
                "@context": "https://schema.org",
                "@type": "SoftwareApplication",
                "name": app_name,
                "description": app_description,
                "applicationCategory": "DeveloperApplication",
                "operatingSystem": "Linux, macOS, Web",
                "inLanguage": ["vi", "en"],
                "url": canonical_url,
                "offers": {"@type": "Offer", "price": "0", "priceCurrency": "USD"},
            },
            ensure_ascii=False,
        ).replace("</", "<\\/")
        extra_head.append(f'<script type="application/ld+json">{ld_payload}</script>')

    rendered = rendered.replace("</head>", "".join(extra_head) + "</head>", 1)
    etag = f'"{hashlib.sha256(rendered.encode("utf-8")).hexdigest()[:16]}"'
    if request.headers.get("if-none-match") == etag:
        return Response(status_code=304, headers={"ETag": etag})
    return HTMLResponse(content=rendered, headers={"ETag": etag})


def register_seo_routes(app) -> None:
    """Register robots.txt, sitemap.xml, web manifests, and favicon.ico."""

    @app.get("/robots.txt")
    def robots_txt(request: Request):
        base = str(request.base_url).rstrip("/")
        body = (
            "User-agent: *\n"
            "Allow: /\n"
            "Allow: /vps/\n"
            "Allow: /landing-page/\n"
            "Disallow: /api/\n"
            "Disallow: /login\n"
            f"Sitemap: {base}/sitemap.xml\n"
        )
        return PlainTextResponse(body)

    @app.get("/sitemap.xml")
    def sitemap_xml(request: Request):
        base = str(request.base_url).rstrip("/")
        xml = (
            '<?xml version="1.0" encoding="UTF-8"?>\n'
            '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
            f"  <url><loc>{base}/landing-page/index.html</loc><changefreq>weekly</changefreq><priority>1.0</priority></url>\n"
            f"  <url><loc>{base}/</loc><changefreq>weekly</changefreq><priority>0.9</priority></url>\n"
            f"  <url><loc>{base}/vps/</loc><changefreq>weekly</changefreq><priority>0.9</priority></url>\n"
            "</urlset>\n"
        )
        return Response(content=xml, media_type="application/xml")

    @app.get("/manifest.webmanifest")
    def mongo_manifest():
        return JSONResponse(
            {
                "name": "MongoDB Manager",
                "short_name": "MongoManager",
                "description": "Quản lý MongoDB Replica Set, Backup, Restore, Dữ liệu và Nâng cấp Ubuntu tập trung.",
                "start_url": "/",
                "scope": "/",
                "display": "standalone",
                "background_color": "#f6f8f7",
                "theme_color": "#166045",
                "lang": "vi",
                "icons": [{"src": "/favicon.svg", "sizes": "any", "type": "image/svg+xml"}],
            },
            media_type="application/manifest+json",
        )

    @app.get("/vps/manifest.webmanifest")
    def vps_manifest():
        return JSONResponse(
            {
                "name": "ZM VPS Manager",
                "short_name": "ZM VPS",
                "description": "Quản lý VPS Linux, Nginx & SSL, Docker, Firewall, SFTP và SSH Terminal đa tab.",
                "start_url": "/vps/",
                "scope": "/vps/",
                "display": "standalone",
                "background_color": "#f6f8f7",
                "theme_color": "#186b4b",
                "lang": "vi",
                "icons": [{"src": "/vps/favicon.svg", "sizes": "any", "type": "image/svg+xml"}],
            },
            media_type="application/manifest+json",
        )

    @app.get("/favicon.ico")
    @app.get("/favicon.svg")
    def favicon():
        return Response(content=_FAVICON_SVG, media_type="image/svg+xml")

    @app.get("/vps/favicon.svg")
    def vps_favicon():
        return Response(content=_VPS_FAVICON_SVG, media_type="image/svg+xml")
