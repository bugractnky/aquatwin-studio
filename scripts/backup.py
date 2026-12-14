"""Create and inspect a PostgreSQL archive through the documented local Compose DB."""

import argparse
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]


def backup(output=None):
    docker = shutil.which("docker")
    if not docker:
        raise RuntimeError("Docker Desktop is required for this Compose backup utility")
    env_file = ROOT / "backend/.env"
    if not env_file.is_file():
        raise RuntimeError("backend/.env is missing")
    values = {}
    for line in env_file.read_text(encoding="utf-8-sig").splitlines():
        if line.strip() and not line.lstrip().startswith("#"):
            key, separator, value = line.partition("=")
            if separator:
                values[key.strip()] = value.strip().strip("\"'")
    url = urlsplit(values.get("DATABASE_URL", ""))
    if (url.scheme not in ("postgresql", "postgres") or url.hostname not in ("127.0.0.1", "localhost")
            or url.port != 54329 or url.path != "/aquatwin" or url.username != "aquatwin"):
        raise RuntimeError("This utility supports only the documented local Compose aquatwin database")
    # No credentials are passed in command arguments, output, or the manifest.
    command = [docker, "compose", "--project-name", "aquatwin-studio", "--file", str(ROOT / "compose.yaml"),
               "--env-file", str(env_file), "exec", "-T", "db"]
    created = datetime.now(timezone.utc)
    path = Path(output).resolve() if output else ROOT / ".aquatwin/backups" / f"aquatwin-{created:%Y%m%dT%H%M%S%fZ}.dump"
    path.parent.mkdir(parents=True, exist_ok=True)
    manifest_path = path.with_suffix(path.suffix + ".json")
    if manifest_path.exists():
        raise RuntimeError("Backup manifest already exists; choose a different output path")
    # Exclusive creation preserves any existing archive. Partial output is retained
    # with a .partial suffix and is never represented as a successful backup.
    partial = path.with_suffix(path.suffix + ".partial")
    if path.exists():
        raise RuntimeError("Backup already exists; choose a different output path")
    with partial.open("xb") as archive:
        result = subprocess.run(command + ["pg_dump", "-U", "aquatwin", "-d", "aquatwin", "--format=custom"],
                                stdout=archive, stderr=subprocess.PIPE, timeout=300)
    if result.returncode:
        raise RuntimeError("pg_dump failed; check the local database. Partial archive was preserved")
    with partial.open("rb") as archive:
        inspected = subprocess.run(command + ["pg_restore", "--list"], stdin=archive,
                                   stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=120)
    if inspected.returncode or b"TABLE DATA" not in inspected.stdout:
        raise RuntimeError("Archive inspection failed; partial archive was preserved")
    with partial.open("rb") as archive:
        digest = hashlib.file_digest(archive, "sha256").hexdigest()
    # A full restore rehearsal is separate; listing verifies archive readability,
    # not disaster recovery or the presence of every intended observation.
    partial.rename(path)
    manifest = {"format": 1, "created_at": created.isoformat(), "database": "aquatwin", "archive": path.name,
                "sha256": digest, "bytes": path.stat().st_size, "archive_list_verified": True,
                "restore_rehearsal_performed": False}
    with manifest_path.open("x", encoding="utf-8") as target:
        json.dump(manifest, target, indent=2)
        target.write("\n")
    return path, manifest_path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, help="New archive path; existing files are never replaced")
    args = parser.parse_args()
    try:
        path, manifest = backup(args.output)
    except (OSError, ValueError, RuntimeError, subprocess.SubprocessError) as error:
        # Never echo subprocess output or configuration values (which may contain secrets).
        print(str(error) if isinstance(error, RuntimeError) else "Backup failed; inspect local tools and output path", file=sys.stderr)
        return 1
    print(f"Backup archive: {path}\nIntegrity manifest: {manifest}\nArchive list verified; no database was modified.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
