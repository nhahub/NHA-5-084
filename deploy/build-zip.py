#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""يبني deploy/silver-pos.zip من الشجرة الحالية + dist الطازج.

الاستخدام (من جذر المشروع أو من أي مكان):
    python deploy/build-zip.py

قبل التشغيل ابنِ الواجهة والخادم:
    cd server && npm run build
    cd client && npm run build

المُخرَج: deploy/silver-pos.zip (يُنشأ مجلد deploy تلقائيًا إن لم يوجد).
لا يُضمَّن أبدًا: .env، node_modules، .git، backups، deploy نفسه، السجلات.
"""

from __future__ import annotations

import os
import subprocess
import sys
import zipfile
from pathlib import Path

# وحدة التحكم على Windows قد تكون cp1252 — نُجبر UTF-8 لتظهر الرسائل العربية
for stream in (sys.stdout, sys.stderr):
    try:
        stream.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "deploy" / "silver-pos.zip"

# مجلدات/ملفات لا تُحزم إطلاقًا
EXCLUDED_TOP = {"deploy", "deploy - Copy", "backups", ".freebuff", ".git", "audit.md", "node_modules"}
# أسماء/امتدادات ممنوعة (حماية إضافية)
DENY_NAMES = {".env", ".env.local"}
DENY_SUFFIXES = (".log", ".tsbuildinfo")
DENY_PARTS = {"node_modules", ".git", ".vite"}
DIST_DIRS = ("client/dist", "server/dist")


def git(*args: str) -> list[str]:
    res = subprocess.run(
        ["git", *args], cwd=ROOT, capture_output=True, text=True, encoding="utf-8", errors="replace"
    )
    if res.returncode != 0:
        sys.exit(f"git {' '.join(args)} فشل:\n{res.stderr.strip()}")
    return [line for line in res.stdout.splitlines() if line.strip()]


def allowed(rel: str) -> bool:
    parts = Path(rel).parts
    if not parts:
        return False
    if any(p in DENY_PARTS for p in parts):
        return False
    if any(rel.startswith(d + "/") for d in DIST_DIRS):
        return False  # تُضاف من القرص بعد البناء
    if parts[0] in EXCLUDED_TOP:
        return False
    if Path(rel).name in DENY_NAMES or rel.endswith(DENY_SUFFIXES):
        return False
    return True


def collect() -> list[str]:
    tracked = git("ls-files")
    untracked = git("ls-files", "--others", "--exclude-standard")
    files = {p.replace(os.sep, "/") for p in tracked + untracked}

    present = []
    for rel in sorted(files):
        if not allowed(rel):
            continue
        if not (ROOT / rel).is_file():
            print(f"تخطّي (محذوف من القرص): {rel}", file=sys.stderr)
            continue
        present.append(rel)

    # مخرجات البناء تُضاف مباشرة من القرص (dist مُستثنى من قائمة git)
    missing_dist: list[str] = []
    for dist in DIST_DIRS:
        dist_root = ROOT / dist
        if not dist_root.is_dir():
            missing_dist.append(dist)
            continue
        for path in sorted(dist_root.rglob("*")):
            if not path.is_file():
                continue
            rel = path.relative_to(ROOT).as_posix()
            if any(p in DENY_PARTS for p in Path(rel).parts):
                continue
            if path.name in DENY_NAMES or rel.endswith(DENY_SUFFIXES):
                continue
            present.append(rel)

    if missing_dist:
        print(f"تحذير: dist غير موجود لـ {', '.join(missing_dist)} — شغّل البناء أولًا.", file=sys.stderr)

    return sorted(set(present))


def main() -> int:
    files = collect()
    if not files:
        sys.exit("لا ملفات للحزم — تحقق من جذر المشروع.")

    OUT.parent.mkdir(parents=True, exist_ok=True)
    tmp = OUT.with_suffix(".zip.tmp")
    with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        for rel in files:
            zf.write(ROOT / rel, arcname=rel)
    tmp.replace(OUT)

    size = OUT.stat().st_size / (1024 * 1024)
    dist_count = sum(1 for f in files if f.startswith(DIST_DIRS))
    print(f"تم: {OUT.relative_to(ROOT).as_posix()} — {len(files)} ملف ({dist_count} من dist) — {size:.2f} ميجابايت")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
