"""Safe archive upload validation and inspection for Deploy & Web Apps."""
from __future__ import annotations

import re
import tarfile
import zipfile
from pathlib import Path, PurePosixPath
from uuid import uuid4

UPLOAD_ID_RE = re.compile(r"^[a-zA-Z0-9._-]{1,128}$")
ALLOWED_SUFFIXES = (".tar.gz", ".tgz", ".tar", ".zip")
MAX_ARCHIVE_ENTRIES = 60_000
MAX_UNCOMPRESSED_BYTES = 2 * 1024 * 1024 * 1024  # 2 GiB


def archive_suffix(filename: str) -> str:
    lower = (filename or "").strip().lower()
    for suffix in ALLOWED_SUFFIXES:
        if lower.endswith(suffix):
            return suffix
    raise ValueError("Chỉ hỗ trợ tải lên tệp nén .zip, .tar.gz, .tgz hoặc .tar.")


def make_upload_id(filename: str) -> str:
    raw_name = Path(filename or "source.tar.gz").name
    suffix = archive_suffix(raw_name)
    stem_raw = raw_name[: len(raw_name) - len(suffix)]
    stem = "".join(c if c.isalnum() or c in "-_" else "-" for c in stem_raw)[:48].strip("-") or "source"
    return f"{stem}-{uuid4().hex[:8]}{suffix}"


def safe_upload_path(uploads_dir: Path, upload_id: str) -> Path:
    if not UPLOAD_ID_RE.fullmatch(upload_id or ""):
        raise ValueError("Mã gói upload không hợp lệ.")
    archive_suffix(upload_id)
    uploads_dir.mkdir(parents=True, exist_ok=True)
    target = (uploads_dir / upload_id).resolve()
    if target.parent != uploads_dir.resolve():
        raise ValueError("Đường dẫn gói upload không hợp lệ.")
    return target


def _check_rel_path(name: str) -> PurePosixPath:
    if not name or name.startswith("/") or "\\" in name or "\x00" in name:
        raise ValueError(f"Đường dẫn không an toàn trong gói: {name}")
    normalized = name[2:] if name.startswith("./") else name
    parts = PurePosixPath(normalized).parts
    if any(part == ".." for part in parts):
        raise ValueError(f"Phát hiện path traversal trong gói: {name}")
    return PurePosixPath(normalized)


def _detect_single_root(top_entries: list[tuple[str, bool]]) -> tuple[bool, str]:
    filtered = [(name, is_dir) for name, is_dir in top_entries if name and name not in {".", "__MACOSX", ".DS_Store"}]
    if not filtered:
        return False, ""
    roots = {name for name, _ in filtered}
    if len(roots) != 1:
        return False, ""
    root_name = next(iter(roots))
    has_root_file = any(name == root_name and not is_dir for name, is_dir in filtered)
    if has_root_file:
        return False, ""
    return True, root_name


def inspect_archive(archive_path: Path) -> dict:
    """Validate an uploaded archive (.zip, .tar.gz, .tgz, .tar) and summarize its structure."""
    if not archive_path.is_file():
        raise ValueError("Không tìm thấy gói mã nguồn đã tải lên.")
    suffix = archive_suffix(archive_path.name)
    file_count = 0
    total_size = 0
    top_entries: list[tuple[str, bool]] = []

    if suffix == ".zip":
        try:
            with zipfile.ZipFile(archive_path, "r") as zf:
                infos = zf.infolist()
                if len(infos) > MAX_ARCHIVE_ENTRIES:
                    raise ValueError("Gói ZIP chứa quá nhiều tệp.")
                for info in infos:
                    rel = _check_rel_path(info.filename)
                    if not rel.parts:
                        continue
                    is_symlink = ((info.external_attr >> 16) & 0o170000) == 0o120000
                    if is_symlink:
                        target_link = zf.read(info).decode("utf-8", errors="replace").strip()
                        if target_link.startswith("/") or ".." in PurePosixPath(target_link).parts:
                            raise ValueError(f"Liên kết không an toàn trong gói ZIP: {info.filename}")
                    total_size += int(info.file_size or 0)
                    if total_size > MAX_UNCOMPRESSED_BYTES:
                        raise ValueError("Kích thước giải nén vượt quá giới hạn cho phép (2 GiB).")
                    is_dir = info.is_dir()
                    if not is_dir:
                        file_count += 1
                    top_entries.append((rel.parts[0], True if len(rel.parts) > 1 else is_dir))
        except zipfile.BadZipFile as exc:
            raise ValueError(f"Tệp ZIP không hợp lệ: {exc}") from None
        fmt = "zip"
    else:
        try:
            mode = "r:gz" if suffix in {".tar.gz", ".tgz"} else "r:"
            with tarfile.open(archive_path, mode) as tar:
                members = tar.getmembers()
                if len(members) > MAX_ARCHIVE_ENTRIES:
                    raise ValueError("Gói TAR chứa quá nhiều tệp.")
                for member in members:
                    if member.name in {".", "./"}:
                        continue
                    rel = _check_rel_path(member.name)
                    if not rel.parts:
                        continue
                    if member.issym() or member.islnk():
                        link = member.linkname or ""
                        if link.startswith("/") or ".." in PurePosixPath(link).parts:
                            raise ValueError(f"Liên kết không an toàn trong gói: {member.name} -> {link}")
                    elif not (member.isdir() or member.isfile()):
                        raise ValueError(f"Loại tệp không được hỗ trợ trong gói: {member.name}")
                    total_size += int(member.size or 0)
                    if total_size > MAX_UNCOMPRESSED_BYTES:
                        raise ValueError("Kích thước giải nén vượt quá giới hạn cho phép (2 GiB).")
                    if member.isfile():
                        file_count += 1
                    top_entries.append((rel.parts[0], True if len(rel.parts) > 1 else member.isdir()))
        except (tarfile.TarError, EOFError, OSError) as exc:
            raise ValueError(f"Tệp archive không hợp lệ: {exc}") from None
        fmt = "tar.gz" if suffix in {".tar.gz", ".tgz"} else "tar"

    has_single_root, single_root = _detect_single_root(top_entries)
    return {
        "id": archive_path.name,
        "size": archive_path.stat().st_size,
        "format": fmt,
        "file_count": file_count,
        "uncompressed_size": total_size,
        "has_single_root": has_single_root,
        "single_root": single_root,
    }
