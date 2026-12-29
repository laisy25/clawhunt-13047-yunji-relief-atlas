#!/usr/bin/env python3
"""Write input/SHA256SUMS for every input file (except the manifest itself)."""
from __future__ import annotations

import hashlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BASE = ROOT / "input"
lines = []
for path in sorted(p for p in BASE.rglob("*") if p.is_file() and p.name != "SHA256SUMS"):
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    lines.append(f"{digest}  {path.relative_to(BASE).as_posix()}")
(BASE / "SHA256SUMS").write_text("\n".join(lines) + "\n", encoding="utf-8", newline="\n")
print(f"wrote {BASE / 'SHA256SUMS'} ({len(lines)} files)")
