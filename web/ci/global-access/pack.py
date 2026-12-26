"""Deterministic tar.gz for the web mount. Include only regular runtime files."""
from pathlib import Path
import gzip
import hashlib
import tarfile

root = Path("web/build")
files = sorted(path for path in root.rglob("*") if path.is_file())
if not (root / "index.html").is_file() or any(p.is_symlink() for p in root.rglob("*")):
    raise ValueError("incomplete or linked web build")
manifest = [hashlib.sha256(path.read_bytes()).hexdigest() + "  " + path.relative_to(root).as_posix() + "\n"
            for path in files]
Path("native-web.sha256").write_text("".join(manifest))
with open("build.tar.gz", "wb") as raw, gzip.GzipFile(fileobj=raw, mode="wb", filename="", mtime=0) as stream, \
        tarfile.open(fileobj=stream, mode="w|") as archive:
    for path in files:
        info = archive.gettarinfo(str(path), arcname="build/" + path.relative_to(root).as_posix())
        info.uid = info.gid = info.mtime = 0
        info.uname = info.gname = ""
        info.mode = 0o644
        with path.open("rb") as data:
            archive.addfile(info, data)
