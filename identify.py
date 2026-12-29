#!/usr/bin/env python3
"""Fingerprint the Yunji task package and compare it with another directory.

    python identify.py --json
    python identify.py --out evidence/identify.json
    python identify.py --compare /path/to/other-package

The fingerprint is a SHA-256 over the sorted list of (relative path, file
content hash). Text files are normalized to LF so a Windows checkout and a
Linux checkout produce the same hash; images and other binaries are hashed as
bytes. Nothing secret is read and no network access is used.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SKIP_PARTS = {"node_modules", ".git", ".tmp", "test-results", "playwright-report", "__pycache__", "evidence"}
TEXT_SUFFIXES = {
    ".md", ".txt", ".json", ".js", ".mjs", ".cjs", ".css", ".html", ".py", ".svg", ".yml", ".yaml", ".toml",
}


def iter_files(root: Path):
    for path in sorted(root.rglob("*")):
        if not path.is_file():
            continue
        relative = path.relative_to(root)
        if any(part in SKIP_PARTS for part in relative.parts):
            continue
        if path.name in {"identify.json", "identify.txt"} or relative.as_posix().endswith("/.DS_Store"):
            continue
        yield relative, path


def content_hash(path: Path) -> str:
    data = path.read_bytes()
    if path.suffix.lower() in TEXT_SUFFIXES:
        text = data.decode("utf-8", errors="replace").replace("\r\n", "\n").replace("\r", "\n")
        data = text.encode("utf-8")
    return hashlib.sha256(data).hexdigest()


def fingerprint(root: Path):
    files = []
    digest = hashlib.sha256()
    for relative, path in iter_files(root):
        file_hash = content_hash(path)
        files.append({
            "path": relative.as_posix(),
            "bytes": path.stat().st_size,
            "sha256": file_hash,
        })
        digest.update(relative.as_posix().encode("utf-8") + b"\0" + file_hash.encode("ascii") + b"\n")
    return {
        "package": "云脊·立体地形图台",
        "order": "ClawHunt #13047",
        "subItem": "#04036",
        "scenario": "地形地图",
        "format": "Visual Coding 3D 场景",
        "difficulty": "中等",
        "fileCount": len(files),
        "packageSha256": digest.hexdigest(),
        "files": files,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--json", action="store_true", help="print JSON")
    parser.add_argument("--out", type=Path, help="write the JSON fingerprint to this path")
    parser.add_argument("--compare", type=Path, help="compare content hashes with another package root")
    args = parser.parse_args()

    main_doc = fingerprint(ROOT)
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(json.dumps(main_doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    if args.compare:
        other = fingerprint(args.compare.resolve())
        ours = {item["path"]: item["sha256"] for item in main_doc["files"]}
        theirs = {item["path"]: item["sha256"] for item in other["files"]}
        ours_by_hash = {}
        theirs_by_hash = {}
        for path, value in ours.items():
            ours_by_hash.setdefault(value, []).append(path)
        for path, value in theirs.items():
            theirs_by_hash.setdefault(value, []).append(path)
        common = sorted(set(ours_by_hash) & set(theirs_by_hash))
        print(f"this package:  {main_doc['fileCount']} files, {main_doc['packageSha256']}")
        print(f"other package: {other['fileCount']} files, {other['packageSha256']}")
        print(f"identical content hashes: {len(common)}")
        for value in common[:20]:
            print(f"  {ours_by_hash[value][0]} == {theirs_by_hash[value][0]}")
        return 0

    if args.json:
        print(json.dumps(main_doc, ensure_ascii=False, indent=2))
    else:
        print(f"package: {main_doc['package']}")
        print(f"order: {main_doc['order']} / {main_doc['subItem']} / {main_doc['scenario']} / {main_doc['difficulty']}")
        print(f"files: {main_doc['fileCount']}")
        print(f"packageSha256: {main_doc['packageSha256']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
