#!/usr/bin/env python3
"""sync_once must not commit the sample comps.json that npm test writes."""

from __future__ import annotations

import hashlib
import importlib.util
import json
import subprocess
import sys
import tempfile
import types
from contextlib import contextmanager
from pathlib import Path


COMPS = "public/data/comps.json"
LIVE = json.dumps({"meta": {"isSample": False, "source": "head"}}, indent=2).encode() + b"\n"
DRIVE = json.dumps({"meta": {"isSample": False, "source": "drive"}}, indent=2).encode() + b"\n"
SAMPLE = json.dumps({"meta": {"isSample": True, "source": "sample"}}, indent=2).encode() + b"\n"
SRC_V1 = "export const version = 1;\n"
SRC_V2 = "export const version = 2;\n"


def install_google_stubs() -> None:
    def ensure(name: str) -> types.ModuleType:
        existing = sys.modules.get(name)
        if isinstance(existing, types.ModuleType):
            return existing
        module = types.ModuleType(name)
        module.__path__ = []  # mark as a package so `from google.x import y` works
        module.__package__ = name
        sys.modules[name] = module
        return module

    google = ensure("google")
    auth = ensure("google.auth")
    transport = ensure("google.auth.transport")
    requests = ensure("google.auth.transport.requests")
    oauth2 = ensure("google.oauth2")
    credentials = ensure("google.oauth2.credentials")
    service_account = ensure("google.oauth2.service_account")
    client = ensure("googleapiclient")
    discovery = ensure("googleapiclient.discovery")
    http = ensure("googleapiclient.http")

    requests.Request = object
    credentials.Credentials = object
    service_account.Credentials = object
    discovery.build = lambda *args, **kwargs: None
    http.MediaIoBaseDownload = object

    google.auth = auth
    auth.transport = transport
    transport.requests = requests
    google.oauth2 = oauth2
    oauth2.credentials = credentials
    oauth2.service_account = service_account
    client.discovery = discovery
    client.http = http


def load_sync_drive():
    install_google_stubs()
    path = Path(__file__).resolve().parents[1] / "pipeline" / "sync-drive.py"
    spec = importlib.util.spec_from_file_location("sync_drive_under_test", path)
    if spec is None or spec.loader is None:
        raise RuntimeError(f"Cannot load {path}")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


sync = load_sync_drive()


def git(cwd: Path, *args: str, check: bool = True) -> subprocess.CompletedProcess[str]:
    proc = subprocess.run(["git", *args], cwd=cwd, text=True, capture_output=True)
    if check and proc.returncode != 0:
        raise RuntimeError(f"git {' '.join(args)} failed in {cwd}\n{proc.stdout}\n{proc.stderr}")
    return proc


def make_repo(root: Path) -> Path:
    origin = root / "origin.git"
    repo = root / "repo"
    subprocess.run(["git", "init", "--bare", "-b", "main", str(origin)], check=True, capture_output=True)
    subprocess.run(["git", "init", "-b", "main", str(repo)], check=True, capture_output=True)
    git(repo, "config", "user.email", "sync-test@example.com")
    git(repo, "config", "user.name", "sync-test")
    git(repo, "config", "commit.gpgsign", "false")
    (repo / "public" / "data").mkdir(parents=True)
    (repo / "src").mkdir()
    (repo / COMPS).write_bytes(LIVE)
    (repo / "src" / "main.ts").write_text(SRC_V1, encoding="utf-8")
    git(repo, "add", COMPS, "src/main.ts")
    git(repo, "commit", "-m", "base")
    git(repo, "remote", "add", "origin", str(origin))
    git(repo, "push", "-u", "origin", "main")
    return repo


@contextmanager
def patched(**replacements):
    saved = {name: getattr(sync, name) for name in replacements}
    try:
        for name, value in replacements.items():
            setattr(sync, name, value)
        yield
    finally:
        for name, value in saved.items():
            setattr(sync, name, value)


def run_sync(
    repo: Path,
    remote: dict[str, dict],
    payloads: dict[str, bytes],
    on_cmd,
    *,
    reraise_gate: bool = False,
) -> bool:
    real_run = sync.run_cmd

    def wrapped(cmd, cwd, check=True):
        code = on_cmd(cmd, Path(cwd))
        if cmd == ["npm", "test"] or cmd == ["npm", "run", "build"]:
            return subprocess.CompletedProcess(cmd, 0 if code is None else code, "", "")
        return real_run(cmd, cwd, check=check)

    def fake_walk(service, folder_id):
        return remote, []

    def fake_download(service, file_id, dest: Path):
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(payloads[file_id])

    with patched(run_cmd=wrapped, walk_drive_tree=fake_walk, download_file=fake_download):
        try:
            return sync.sync_once(object(), "folder", repo, dry_run=False)
        except sync.SyncGateError:
            if reraise_gate:
                raise
            return False
        except subprocess.CalledProcessError as exc:
            raise RuntimeError(f"{exc.cmd} failed\n{exc.stdout}\n{exc.stderr}") from exc


def blob(repo: Path, rev: str, path: str) -> bytes:
    proc = subprocess.run(
        ["git", "show", f"{rev}:{path}"],
        cwd=repo,
        check=True,
        capture_output=True,
    )
    return proc.stdout


def assert_bytes(actual: bytes, expected: bytes, label: str) -> None:
    if actual != expected:
        raise AssertionError(f"{label}\nactual={actual!r}\nexpected={expected!r}")


def check_drive_bytes_survive_sample_rewrite(root: Path) -> None:
    repo = make_repo(root)
    during: dict[str, bytes] = {}

    def on_cmd(cmd, cwd: Path):
        if cmd == ["npm", "test"]:
            during["bytes"] = (cwd / COMPS).read_bytes()
            (cwd / COMPS).write_bytes(SAMPLE)
        return 0

    ok = run_sync(
        repo,
        {
            COMPS: {"id": "comps", "md5Checksum": "drive-comps", "modifiedTime": "2"},
            "src/main.ts": {"id": "src", "md5Checksum": "drive-src", "modifiedTime": "2"},
        },
        {"comps": DRIVE, "src": SRC_V2.encode()},
        on_cmd,
    )
    if not ok:
        raise AssertionError("expected a commit when Drive changed comps.json and src")
    assert_bytes(during.get("bytes", b""), DRIVE, "tests started from the Drive download")
    assert_bytes(blob(repo, "HEAD", COMPS), DRIVE, "commit must keep the Drive comps.json")
    assert_bytes((repo / COMPS).read_bytes(), DRIVE, "worktree must keep the Drive comps.json")
    head = git(repo, "rev-parse", "HEAD").stdout.strip()
    origin = git(repo, "rev-parse", "origin/main").stdout.strip()
    if head != origin:
        raise AssertionError("Drive comps.json was not pushed")
    if b'"isSample": true' in blob(repo, "HEAD", COMPS):
        raise AssertionError("committed comps.json is sample data")


def check_checkout_discards_sample_and_staged_copy(root: Path) -> None:
    repo = make_repo(root)
    # A previous cycle staged sample data and never committed. git commit would
    # record that index entry even if this cycle's git add does not name comps.json.
    (repo / COMPS).write_bytes(SAMPLE)
    git(repo, "add", COMPS)

    def on_cmd(cmd, cwd: Path):
        if cmd == ["npm", "test"]:
            (cwd / COMPS).write_bytes(SAMPLE)
        return 0

    ok = run_sync(
        repo,
        {"src/main.ts": {"id": "src", "md5Checksum": "drive-src", "modifiedTime": "2"}},
        {"src": SRC_V2.encode()},
        on_cmd,
    )
    if not ok:
        raise AssertionError("expected a commit for the src change")
    assert_bytes(blob(repo, "HEAD", COMPS), LIVE, "checkout must keep the committed comps.json")
    assert_bytes((repo / COMPS).read_bytes(), LIVE, "worktree comps.json must match HEAD")
    names = git(repo, "diff-tree", "--no-commit-id", "--name-only", "-r", "HEAD").stdout.split()
    if COMPS in names:
        raise AssertionError(f"sample comps.json was included in the commit: {names}")
    if git(repo, "status", "--porcelain").stdout.strip():
        raise AssertionError(git(repo, "status", "--porcelain").stdout)
    if b'"isSample": true' in blob(repo, "HEAD", COMPS):
        raise AssertionError("HEAD comps.json is sample data")


def check_failed_build_does_not_commit_or_leave_sample(root: Path) -> None:
    repo = make_repo(root)
    base = git(repo, "rev-parse", "HEAD").stdout.strip()

    def on_cmd(cmd, cwd: Path):
        if cmd == ["npm", "test"]:
            (cwd / COMPS).write_bytes(SAMPLE)
            return 0
        if cmd == ["npm", "run", "build"]:
            return 1
        return 0

    ok = run_sync(
        repo,
        {
            COMPS: {"id": "comps", "md5Checksum": "drive-comps", "modifiedTime": "2"},
            "src/main.ts": {"id": "src", "md5Checksum": "drive-src", "modifiedTime": "2"},
        },
        {"comps": DRIVE, "src": SRC_V2.encode()},
        on_cmd,
    )
    if ok:
        raise AssertionError("failed build must not push")
    if git(repo, "rev-parse", "HEAD").stdout.strip() != base:
        raise AssertionError("failed build created a commit")
    assert_bytes((repo / COMPS).read_bytes(), DRIVE, "failed build must restore the Drive download")
    indexed = subprocess.run(["git", "show", f":{COMPS}"], cwd=repo, check=True, capture_output=True).stdout
    if indexed != LIVE:
        raise AssertionError(f"index comps.json changed on a failed build: {indexed!r}")
    if b'"isSample": true' in (repo / COMPS).read_bytes():
        raise AssertionError("sample comps.json left on disk after a failed build")


def check_failed_build_restores_head_when_drive_did_not_change_comps(root: Path) -> None:
    repo = make_repo(root)
    base = git(repo, "rev-parse", "HEAD").stdout.strip()

    def on_cmd(cmd, cwd: Path):
        if cmd == ["npm", "test"]:
            (cwd / COMPS).write_bytes(SAMPLE)
            return 0
        if cmd == ["npm", "run", "build"]:
            return 1
        return 0

    ok = run_sync(
        repo,
        {"src/main.ts": {"id": "src", "md5Checksum": "drive-src", "modifiedTime": "2"}},
        {"src": SRC_V2.encode()},
        on_cmd,
    )
    if ok:
        raise AssertionError("failed build must not push")
    if git(repo, "rev-parse", "HEAD").stdout.strip() != base:
        raise AssertionError("failed build created a commit")
    assert_bytes((repo / COMPS).read_bytes(), LIVE, "failed build must check comps.json out")
    if git(repo, "diff", "--cached", "--", COMPS).stdout:
        raise AssertionError("sample comps.json is still staged")


def check_data_only_update_skips_tests_and_keeps_drive_comps(root: Path) -> None:
    repo = make_repo(root)

    def on_cmd(cmd, cwd: Path):
        if cmd == ["npm", "test"] or cmd == ["npm", "run", "build"]:
            raise AssertionError(f"data-only sync must not run {cmd}")
        return 0

    ok = run_sync(
        repo,
        {COMPS: {"id": "comps", "md5Checksum": "drive-comps", "modifiedTime": "2"}},
        {"comps": DRIVE},
        on_cmd,
    )
    if not ok:
        raise AssertionError("expected a comps.json commit")
    assert_bytes(blob(repo, "HEAD", COMPS), DRIVE, "data-only sync must commit the Drive file")
    names = git(repo, "diff-tree", "--no-commit-id", "--name-only", "-r", "HEAD").stdout.split()
    if names != [COMPS]:
        raise AssertionError(f"unexpected commit paths: {names}")


def check_invalid_json_aborts_before_tests(root: Path) -> None:
    repo = make_repo(root)
    base = git(repo, "rev-parse", "HEAD").stdout.strip()

    def on_cmd(cmd, cwd: Path):
        if cmd == ["npm", "test"] or cmd == ["npm", "run", "build"]:
            raise AssertionError(f"invalid JSON must not reach {cmd}")
        return 0

    rejected = False
    try:
        run_sync(
            repo,
            {COMPS: {"id": "comps", "md5Checksum": "bad", "modifiedTime": "2"}},
            {"comps": b"{not json"},
            on_cmd,
        )
    except json.JSONDecodeError:
        rejected = True
    if git(repo, "rev-parse", "HEAD").stdout.strip() != base:
        raise AssertionError("invalid comps.json was committed")
    if not rejected:
        raise AssertionError("invalid comps.json must fail JSON validation")


def check_other_json_checkout_does_not_touch_comps(root: Path) -> None:
    repo = make_repo(root)
    reference = json.dumps({"ok": True}).encode()

    def on_cmd(cmd, cwd: Path):
        if cmd == ["npm", "test"] or cmd == ["npm", "run", "build"]:
            raise AssertionError(f"reference.json sync must not run {cmd}")
        return 0

    ok = run_sync(
        repo,
        {"public/data/reference.json": {"id": "ref", "md5Checksum": "drive-ref", "modifiedTime": "2"}},
        {"ref": reference},
        on_cmd,
    )
    if not ok:
        raise AssertionError("expected a reference.json commit")
    assert_bytes(blob(repo, "HEAD", COMPS), LIVE, "unrelated sync must leave comps.json on HEAD")
    assert_bytes((repo / COMPS).read_bytes(), LIVE, "checkout must not rewrite a clean comps.json")


def check_test_failure_raises_gate_error(root: Path) -> None:
    repo = make_repo(root)
    base = git(repo, "rev-parse", "HEAD").stdout.strip()

    def on_cmd(cmd, cwd: Path):
        if cmd == ["npm", "test"]:
            (cwd / COMPS).write_bytes(SAMPLE)
            return 1
        return 0

    try:
        run_sync(
            repo,
            {
                COMPS: {"id": "comps", "md5Checksum": "drive-comps", "modifiedTime": "2"},
                "src/main.ts": {"id": "src", "md5Checksum": "drive-src", "modifiedTime": "2"},
            },
            {"comps": DRIVE, "src": SRC_V2.encode()},
            on_cmd,
            reraise_gate=True,
        )
    except sync.SyncGateError as exc:
        if "npm test" not in str(exc):
            raise AssertionError(f"gate error should name the failed step: {exc}") from exc
    else:
        raise AssertionError("a failed npm test must raise SyncGateError, not return False")
    assert_bytes((repo / COMPS).read_bytes(), DRIVE, "gate error still restores the Drive comps.json")
    if git(repo, "rev-parse", "HEAD").stdout.strip() != base:
        raise AssertionError("gate error must not create a commit")
    if b'"isSample": true' in (repo / COMPS).read_bytes():
        raise AssertionError("sample comps.json left on disk after a gate error")


def check_drive_cannot_replace_sync_gate(root: Path) -> None:
    repo = make_repo(root)
    gate = repo / "pipeline" / "sync-drive.py"
    workflow = repo / ".github" / "workflows" / "sync-drive.yml"
    gate.parent.mkdir(parents=True)
    workflow.parent.mkdir(parents=True)
    gate.write_text("# github gate\n", encoding="utf-8")
    workflow.write_text("name: Sync Google Drive\n", encoding="utf-8")
    git(repo, "add", "pipeline/sync-drive.py", ".github/workflows/sync-drive.yml")
    git(repo, "commit", "-m", "gate")
    base = git(repo, "rev-parse", "HEAD").stdout.strip()

    def on_cmd(cmd, cwd: Path):
        if cmd == ["npm", "test"]:
            # The gate files on disk are what npm test would load.
            if (cwd / "pipeline" / "sync-drive.py").read_text(encoding="utf-8") != "# github gate\n":
                raise AssertionError("npm test would load a Drive copy of sync-drive.py")
            if (cwd / ".github" / "workflows" / "sync-drive.yml").read_text(encoding="utf-8") != "name: Sync Google Drive\n":
                raise AssertionError("npm test would load a Drive copy of sync-drive.yml")
        return 0

    ok = run_sync(
        repo,
        {
            "pipeline/sync-drive.py": {"id": "gate", "md5Checksum": "drive-gate", "modifiedTime": "9"},
            ".github/workflows/sync-drive.yml": {"id": "yml", "md5Checksum": "drive-yml", "modifiedTime": "9"},
            "src/main.ts": {"id": "src", "md5Checksum": "drive-src", "modifiedTime": "9"},
        },
        {"gate": b"# drive gate\n", "yml": b"name: from drive\n", "src": SRC_V2.encode()},
        on_cmd,
    )
    if not ok:
        raise AssertionError("a src change must still commit when Drive also has a different sync gate")
    names = git(repo, "diff-tree", "--no-commit-id", "--name-only", "-r", "HEAD").stdout.split()
    if names != ["src/main.ts"]:
        raise AssertionError(f"sync gate files must not be committed: {names}")
    if gate.read_text(encoding="utf-8") != "# github gate\n":
        raise AssertionError("Drive replaced pipeline/sync-drive.py")
    if workflow.read_text(encoding="utf-8") != "name: Sync Google Drive\n":
        raise AssertionError("Drive replaced sync-drive.yml")
    if git(repo, "rev-parse", "HEAD~1").stdout.strip() != base:
        raise AssertionError("the src commit was not made on top of the GitHub gate")


def check_drive_gate_alone_does_not_commit(root: Path) -> None:
    repo = make_repo(root)
    gate = repo / "pipeline" / "sync-drive.py"
    gate.parent.mkdir(parents=True)
    gate.write_text("# github gate\n", encoding="utf-8")
    git(repo, "add", "pipeline/sync-drive.py")
    git(repo, "commit", "-m", "gate")
    base = git(repo, "rev-parse", "HEAD").stdout.strip()

    def on_cmd(cmd, cwd: Path):
        raise AssertionError(f"a Drive-only sync gate change must not run {cmd}")

    ok = run_sync(
        repo,
        {"pipeline/sync-drive.py": {"id": "gate", "md5Checksum": "drive-gate", "modifiedTime": "9"}},
        {"gate": b"# drive gate\n"},
        on_cmd,
    )
    if ok:
        raise AssertionError("a Drive-only sync gate change must not commit")
    if git(repo, "rev-parse", "HEAD").stdout.strip() != base:
        raise AssertionError("a Drive-only sync gate change created a commit")
    if gate.read_text(encoding="utf-8") != "# github gate\n":
        raise AssertionError("Drive replaced pipeline/sync-drive.py")


def check_drive_cannot_replace_accumulated_or_shrink_comps(root: Path) -> None:
    repo = make_repo(root)
    accumulated = repo / "data" / "accumulated-collection.json"
    accumulated.parent.mkdir(parents=True)
    ledger = json.dumps({"version": 1, "collectedMatchCount": 12, "seenMatchIds": {"TW2": ["TW2_1"], "NA1": []}}).encode() + b"\n"
    accumulated.write_bytes(ledger)
    live = json.dumps({"meta": {"isSample": False, "source": "riot", "observedGames": {"TW2": 10, "KR": 0, "NA1": 10}}}).encode() + b"\n"
    smaller = json.dumps({"meta": {"isSample": False, "source": "drive", "observedGames": {"TW2": 1, "KR": 0, "NA1": 1}}}).encode() + b"\n"
    (repo / COMPS).write_bytes(live)
    git(repo, "add", COMPS, "data/accumulated-collection.json")
    git(repo, "commit", "-m", "accumulated")
    git(repo, "push", "origin", "main")
    base = git(repo, "rev-parse", "HEAD").stdout.strip()

    def on_cmd(cmd, cwd: Path):
        if cmd == ["npm", "test"] or cmd == ["npm", "run", "build"]:
            raise AssertionError(f"protected data sync must not run {cmd}")
        return 0

    ok = run_sync(
        repo,
        {
            COMPS: {"id": "comps", "md5Checksum": "drive-small", "modifiedTime": "9"},
            "data/accumulated-collection.json": {"id": "acc", "md5Checksum": "drive-acc", "modifiedTime": "9"},
            "public/data/artifact-stats.json": {"id": "art", "md5Checksum": "drive-art", "modifiedTime": "9"},
        },
        {"comps": smaller, "acc": b'{"collectedMatchCount":1}\n', "art": b'{"seenMatchIds":[]}\n'},
        on_cmd,
    )
    if ok:
        raise AssertionError("Drive must not replace accumulated data or shrink comps.json")
    if git(repo, "rev-parse", "HEAD").stdout.strip() != base:
        raise AssertionError("protected Drive copies created a commit")
    assert_bytes((repo / COMPS).read_bytes(), live, "smaller Drive comps.json must not replace the accumulated live file")
    assert_bytes(accumulated.read_bytes(), ledger, "Drive must not replace data/accumulated-collection.json")


def check_noop_is_false_not_an_error(root: Path) -> None:
    repo = make_repo(root)
    digest = hashlib.md5(LIVE).hexdigest()

    def on_cmd(cmd, cwd: Path):
        raise AssertionError(f"up-to-date sync must not run {cmd}")

    ok = run_sync(
        repo,
        {COMPS: {"id": "comps", "md5Checksum": digest, "modifiedTime": "9"}},
        {"comps": LIVE},
        on_cmd,
    )
    if ok:
        raise AssertionError("a matching Drive checksum is a no-op and must return False")


def main() -> None:
    checks = [
        check_drive_bytes_survive_sample_rewrite,
        check_checkout_discards_sample_and_staged_copy,
        check_failed_build_does_not_commit_or_leave_sample,
        check_failed_build_restores_head_when_drive_did_not_change_comps,
        check_data_only_update_skips_tests_and_keeps_drive_comps,
        check_invalid_json_aborts_before_tests,
        check_other_json_checkout_does_not_touch_comps,
        check_test_failure_raises_gate_error,
        check_drive_cannot_replace_sync_gate,
        check_drive_gate_alone_does_not_commit,
        check_drive_cannot_replace_accumulated_or_shrink_comps,
        check_noop_is_false_not_an_error,
    ]
    for check in checks:
        with tempfile.TemporaryDirectory(prefix="sync-comps-") as tmp:
            print(f"[check] {check.__name__}", flush=True)
            check(Path(tmp))
    print("[ok] comps.json is not committed as sample data", flush=True)


if __name__ == "__main__":
    main()
