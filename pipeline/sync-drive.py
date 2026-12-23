#!/usr/bin/env python3
"""
Reliable Google Drive (`hadestft-sync`) -> Local Git Repo -> GitHub sync daemon.

Fixes the common reasons Drive sync bots miss updates:
1. Recursively walks all subfolders (skipping `_archive`) instead of relying on
   root-folder `modifiedTime` or cached `fileId`s (which breaks when files are
   archived and re-created with a new `fileId`).
2. Compares Google Drive `md5Checksum` against local file MD5 so every real
   content change is detected with zero false negatives.
3. Runs JSON validation + `npm test && npm run build` when code files change.
   A failed test or build exits non-zero (`SyncGateError`) after restoring
   `public/data/comps.json`, so GitHub Actions does not stay green. A clean
   tree or an already up-to-date folder still exits 0. Then `git pull --rebase
   origin main` before `git push` to avoid collisions with GitHub Actions
   (`Update composition data`).
4. Does not download or commit Drive copies of the sync gate itself
   (`pipeline/sync-drive.py`, its tests, or `sync-drive.yml`). `npm test`
   loads that script from disk, so a Drive copy would replace the GitHub
   version before the gate runs.

Requirements:
  pip install google-api-python-client google-auth google-auth-oauthlib

Usage:
  # Single sync (ideal for cron / Task Scheduler / systemd timer):
  python3 sync_drive_to_github.py --repo /path/to/hadestft --once

  # Continuous polling every 60 seconds:
  python3 sync_drive_to_github.py --repo /path/to/hadestft --watch 60

Environment variables (optional):
  DRIVE_FOLDER_ID   Default: 1mNl0swfMO9W4Vz4epsoVC5DgoGSg6Z4E (hadestft-sync)
  GOOGLE_APPLICATION_CREDENTIALS  Path to service account JSON (or pass --token)
"""

from __future__ import annotations

import argparse
import hashlib
import io
import json
import os
import subprocess
import sys
import time
from pathlib import Path
from typing import Dict, List, Tuple

from google.auth.transport.requests import Request
from google.oauth2 import credentials as oauth_credentials
from google.oauth2 import service_account
from googleapiclient.discovery import build
from googleapiclient.http import MediaIoBaseDownload

DEFAULT_FOLDER_ID = "1mNl0swfMO9W4Vz4epsoVC5DgoGSg6Z4E"  # hadestft-sync
FOLDER_MIME = "application/vnd.google-apps.folder"
SCOPES = ["https://www.googleapis.com/auth/drive"]
SKIP_DIRS = {"_archive", ".git", "node_modules", "dist"}
ALLOWED_TOP_DIRS = {"src", "pipeline", "public", "test", ".github"}
ALLOWED_ROOT_FILES = {"package.json", "tsconfig.json", "vite.config.ts", "index.html"}
# `npm test` runs `pipeline/generate.ts --sample`, which rewrites this file.
COMPS_REL = "public/data/comps.json"
ACCUMULATED_REL = "data/accumulated-collection.json"
ARTIFACT_STATS_REL = "public/data/artifact-stats.json"
# `npm test` loads these from the working tree. A Drive copy must not replace
# them before the gate, and must not be pushed over the GitHub versions.
GATE_FILES = {
    "pipeline/sync-drive.py",
    "test/sync_drive_comps.py",
    "test/sync-drive-comps.test.ts",
    ".github/workflows/sync-drive.yml",
}
# Drive copies must never replace the hourly accumulated dataset or its match ledger.
PROTECTED_DATA_FILES = {
    ACCUMULATED_REL,
    ARTIFACT_STATS_REL,
}


class SyncGateError(RuntimeError):
    """npm test/build failed, or comps.json was not restored. Not a no-op."""


def build_drive_service(token_path: Path | None, sa_path: Path | None):
    if sa_path and sa_path.exists():
        creds = service_account.Credentials.from_service_account_file(str(sa_path), scopes=SCOPES)
        return build("drive", "v3", credentials=creds, cache_discovery=False)

    if token_path and token_path.exists():
        creds = oauth_credentials.Credentials.from_authorized_user_file(str(token_path), SCOPES)
        if creds.expired and creds.refresh_token:
            creds.refresh(Request())
            token_path.write_text(creds.to_json(), encoding="utf-8")
        return build("drive", "v3", credentials=creds, cache_discovery=False)

    raise RuntimeError(
        "Missing credentials: provide --token token.json or set GOOGLE_APPLICATION_CREDENTIALS / --service-account."
    )


def list_folder_children(service, folder_id: str) -> List[dict]:
    items: List[dict] = []
    page_token = None
    query = f"'{folder_id}' in parents and trashed = false"
    while True:
        resp = (
            service.files()
            .list(
                q=query,
                fields="nextPageToken, files(id, name, mimeType, md5Checksum, modifiedTime)",
                pageSize=200,
                pageToken=page_token,
                supportsAllDrives=True,
                includeItemsFromAllDrives=True,
            )
            .execute()
        )
        items.extend(resp.get("files", []))
        page_token = resp.get("nextPageToken")
        if not page_token:
            break
    return items


def walk_drive_tree(service, root_id: str) -> Tuple[Dict[str, dict], List[Tuple[str, str]]]:
    """
    Returns ({relative_posix_path: newest_file_metadata}, [(rel, older_file_id), ...]).
    When several files share a path, the newest modifiedTime is the one that syncs.
    Older copies are listed so they can be moved to Drive trash after a successful sync.
    """
    result: Dict[str, dict] = {}
    older_dups: List[Tuple[str, str]] = []
    stack: List[Tuple[str, str]] = [(root_id, "")]

    while stack:
        folder_id, prefix = stack.pop()
        for entry in list_folder_children(service, folder_id):
            name = entry["name"]
            if name in SKIP_DIRS or name.startswith(".") and name != ".github":
                continue

            rel = f"{prefix}/{name}" if prefix else name
            if entry["mimeType"] == FOLDER_MIME:
                if not prefix and name not in ALLOWED_TOP_DIRS:
                    continue
                stack.append((entry["id"], rel))
                continue

            if not prefix and name not in ALLOWED_ROOT_FILES:
                continue
            if rel in PROTECTED_DATA_FILES:
                continue

            # Skip native Google Workspace docs (only sync raw code/data files)
            if entry["mimeType"].startswith("application/vnd.google-apps."):
                continue

            prev = result.get(rel)
            if not prev:
                result[rel] = entry
            elif entry.get("modifiedTime", "") > prev.get("modifiedTime", ""):
                older_dups.append((rel, prev["id"]))
                result[rel] = entry
            else:
                older_dups.append((rel, entry["id"]))

    return result, older_dups


def cleanup_older_duplicates(service, older_dups: List[Tuple[str, str]]) -> None:
    """Trash superseded Drive copies. Failure here must not fail the GitHub sync."""
    if not older_dups:
        return
    for rel, file_id in older_dups:
        try:
            service.files().update(
                fileId=file_id,
                body={"trashed": True},
                supportsAllDrives=True,
            ).execute()
            print(f"[cleanup] Trashed superseded duplicate {rel} (id={file_id})", flush=True)
        except Exception as exc:
            print(
                f"[cleanup-skip] Could not trash {rel} (id={file_id}): {exc}",
                flush=True,
            )


def local_md5(path: Path) -> str | None:
    if not path.exists() or not path.is_file():
        return None
    h = hashlib.md5()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def observed_games(payload: bytes | None) -> int | None:
    if not payload:
        return None
    try:
        parsed = json.loads(payload.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        return None
    games = parsed.get("meta", {}).get("observedGames")
    if not isinstance(games, dict):
        return None
    total = 0
    found = False
    for value in games.values():
        if isinstance(value, (int, float)):
            total += int(value)
            found = True
    return total if found else None


def comps_would_shrink(local_bytes: bytes | None, drive_bytes: bytes) -> bool:
    try:
        drive = json.loads(drive_bytes.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        return False
    if drive.get("meta", {}).get("isSample") is True:
        return True
    local_games = observed_games(local_bytes)
    drive_games = observed_games(drive_bytes)
    if local_games is None or drive_games is None:
        return False
    return drive_games < local_games


def download_file(service, file_id: str, dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(dest.suffix + ".tmp")
    request = service.files().get_media(fileId=file_id, supportsAllDrives=True)
    buf = io.BytesIO()
    downloader = MediaIoBaseDownload(buf, request)
    done = False
    while not done:
        _, done = downloader.next_chunk()
    tmp.write_bytes(buf.getvalue())
    tmp.replace(dest)


def run_cmd(cmd: List[str], cwd: Path, check: bool = True) -> subprocess.CompletedProcess:
    print(f"[cmd] {' '.join(cmd)}", flush=True)
    return subprocess.run(cmd, cwd=str(cwd), check=check, text=True, capture_output=True)


def restore_protected_data(repo_dir: Path) -> None:
    """Keep the committed accumulation ledger even if tests or a rebase touched it."""
    for rel in PROTECTED_DATA_FILES:
        tracked = subprocess.run(
            ["git", "ls-files", "--error-unmatch", rel],
            cwd=str(repo_dir),
            check=False,
            capture_output=True,
            text=True,
        )
        if tracked.returncode == 0:
            run_cmd(["git", "checkout", "--", rel], repo_dir)


def restore_comps_after_tests(repo_dir: Path, changed: List[str], drive_bytes: bytes | None) -> None:
    """Put public/data/comps.json back after the test/build gate, before git add.

    The suite's `generate --sample` overwrites comps.json with demo data. If this
    cycle downloaded that file from Drive, those bytes are written back and win.
    Otherwise the committed file is checked out (same idea as pages.yml) and any
    staged sample copy is dropped. `git commit` records the whole index, not only
    the paths just passed to `git add`.
    """
    if COMPS_REL in changed:
        if drive_bytes is None:
            raise RuntimeError(f"Missing pre-test Drive snapshot for {COMPS_REL}")
        dest = repo_dir / COMPS_REL
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(drive_bytes)
        print(f"[sync] Restored Drive copy of {COMPS_REL} after tests.", flush=True)
        return

    print(f"[sync] Discarding test edits to {COMPS_REL}.", flush=True)
    run_cmd(["git", "reset", "-q", "--", COMPS_REL], repo_dir)
    run_cmd(["git", "checkout", "--", COMPS_REL], repo_dir)


def sync_once(service, folder_id: str, repo_dir: Path, dry_run: bool = False) -> bool:
    print(f"[sync] Scanning Drive folder {folder_id} ...", flush=True)
    remote_files, older_dups = walk_drive_tree(service, folder_id)
    older_dups = [(rel, file_id) for rel, file_id in older_dups if rel not in GATE_FILES]
    changed: List[str] = []

    for rel, meta in sorted(remote_files.items()):
        dest = repo_dir / rel
        remote_hash = meta.get("md5Checksum")
        if remote_hash and local_md5(dest) == remote_hash:
            continue
        if rel in GATE_FILES or rel in PROTECTED_DATA_FILES:
            print(
                f"[sync] Keeping GitHub copy of {rel} (Drive id={meta['id']} is not applied).",
                flush=True,
            )
            continue
        local_comps = dest.read_bytes() if rel == COMPS_REL and dest.exists() else None
        changed.append(rel)
        if not dry_run:
            print(f"[download] {rel} (id={meta['id']})", flush=True)
            download_file(service, meta["id"], dest)
            if rel == COMPS_REL and comps_would_shrink(local_comps, dest.read_bytes()):
                if local_comps is not None:
                    dest.write_bytes(local_comps)
                changed.pop()
                print(
                    "[sync] Keeping GitHub comps.json because the Drive copy is sample data or has fewer games.",
                    flush=True,
                )

    if not changed:
        if not dry_run:
            cleanup_older_duplicates(service, older_dups)
        print("[sync] Up to date (0 files changed).", flush=True)
        return False

    print(f"[sync] Downloaded {len(changed)} updated file(s): {', '.join(changed)}", flush=True)
    if dry_run:
        return True

    # Validate any updated JSON files before committing
    for rel in changed:
        if rel.endswith(".json"):
            json.loads((repo_dir / rel).read_text(encoding="utf-8"))

    # Snapshot before tests. npm test rewrites comps.json with sample data, and a
    # later `git add` of this path would otherwise commit that sample over Drive.
    drive_comps: bytes | None = None
    if COMPS_REL in changed:
        drive_comps = (repo_dir / COMPS_REL).read_bytes()
        print(f"[sync] Saved Drive copy of {COMPS_REL} before tests.", flush=True)

    # If code/workflow/test files changed, verify tests + build pass before pushing
    code_changed = any(
        rel.startswith(("src/", "pipeline/", "test/")) or rel in ALLOWED_ROOT_FILES
        for rel in changed
    )
    if code_changed:
        for step in (["npm", "test"], ["npm", "run", "build"]):
            proc = run_cmd(step, repo_dir, check=False)
            if proc.returncode != 0:
                print(
                    f"[error] {' '.join(step)} failed; aborting push:\n{proc.stdout}\n{proc.stderr}",
                    file=sys.stderr,
                    flush=True,
                )
                restore_comps_after_tests(repo_dir, changed, drive_comps)
                restore_protected_data(repo_dir)
                raise SyncGateError(f"{' '.join(step)} failed with exit code {proc.returncode}")

    restore_comps_after_tests(repo_dir, changed, drive_comps)
    restore_protected_data(repo_dir)
    if COMPS_REL in changed and (repo_dir / COMPS_REL).read_bytes() != drive_comps:
        raise SyncGateError(f"{COMPS_REL} does not match the Drive download after tests; aborting commit.")

    status = run_cmd(["git", "status", "--porcelain"], repo_dir).stdout.strip()
    if not status:
        if not dry_run:
            cleanup_older_duplicates(service, older_dups)
        print("[sync] Git working tree clean after download; nothing to commit.", flush=True)
        return False

    run_cmd(["git", "add", *changed], repo_dir)
    msg = f"Sync {len(changed)} file(s) from Google Drive"
    run_cmd(["git", "commit", "-m", msg], repo_dir)
    run_cmd(["git", "pull", "--rebase", "origin", "main"], repo_dir)
    restore_protected_data(repo_dir)
    run_cmd(["git", "push", "origin", "main"], repo_dir)
    cleanup_older_duplicates(service, older_dups)
    print(f"[done] Pushed to GitHub: {msg}", flush=True)
    return True


def main() -> None:
    parser = argparse.ArgumentParser(description="Sync Google Drive hadestft-sync to GitHub")
    parser.add_argument("--repo", required=True, type=Path, help="Local path to hadestft git repo")
    parser.add_argument("--folder-id", default=os.environ.get("DRIVE_FOLDER_ID", DEFAULT_FOLDER_ID))
    parser.add_argument("--token", type=Path, default=Path("token.json"), help="OAuth token.json path")
    parser.add_argument(
        "--service-account",
        type=Path,
        default=Path(os.environ["GOOGLE_APPLICATION_CREDENTIALS"]) if os.environ.get("GOOGLE_APPLICATION_CREDENTIALS") else None,
        help="Optional Google service account JSON path",
    )
    parser.add_argument("--once", action="store_true", help="Run once and exit")
    parser.add_argument("--watch", type=int, default=0, help="Poll interval in seconds (e.g. 60)")
    parser.add_argument("--dry-run", action="store_true", help="Check changes without downloading/pushing")
    args = parser.parse_args()

    service = build_drive_service(args.token, args.service_account)

    if args.watch > 0 and not args.once:
        print(f"[watch] Polling Google Drive every {args.watch}s ...", flush=True)
        while True:
            try:
                sync_once(service, args.folder_id, args.repo, dry_run=args.dry_run)
            except SyncGateError as exc:
                print(f"[error] {exc}", file=sys.stderr, flush=True)
            except Exception as exc:
                print(f"[warn] Sync cycle error: {exc}", file=sys.stderr, flush=True)
            time.sleep(args.watch)
    else:
        try:
            sync_once(service, args.folder_id, args.repo, dry_run=args.dry_run)
        except SyncGateError as exc:
            print(f"[error] {exc}", file=sys.stderr, flush=True)
            sys.exit(1)


if __name__ == "__main__":
    main()