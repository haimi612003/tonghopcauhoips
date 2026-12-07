"""Chuyển 'Tổng hợp câu hỏi.xlsx' thành 'data/questions.json' cho website.

Cách dùng (chạy ở thư mục gốc của repo):
    pip install openpyxl
    python3 tools/build_data.py
"""
import json
import re
import sys
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "Tổng hợp câu hỏi.xlsx"
OUT = ROOT / "data" / "questions.json"

PREFIX = re.compile(r"^\s*[A-E]\s*[.)]\s*(?=\S)")


def clean(v):
    if v is None:
        return ""
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    return str(v).strip()


def main():
    wb = openpyxl.load_workbook(SRC, data_only=True)
    ws = wb.worksheets[0]
    out, problems = [], []
    for row_idx, r in enumerate(ws.iter_rows(min_row=2, values_only=True), start=2):
        q = clean(r[7])
        if not q:
            continue
        opts = [clean(x) for x in r[9:14]]
        while opts and not opts[-1]:
            opts.pop()
        opts = [PREFIX.sub("", o) for o in opts]
        try:
            ans = int(float(r[8])) - 1
        except (TypeError, ValueError):
            problems.append(f"Dòng {row_idx}: đáp án không hợp lệ ({r[8]!r})")
            continue
        if not (0 <= ans < len(opts)) or not opts[ans]:
            problems.append(f"Dòng {row_idx}: đáp án {ans + 1} nằm ngoài các phương án")
            continue
        src = clean(r[14])
        out.append({
            "id": int(float(r[0])) if r[0] is not None else len(out) + 1,
            "src": src.split("-")[0] if src else "",
            "ref": src,
            "level": clean(r[2]),
            "q": q,
            "opts": opts,
            "ans": ans,
        })
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Đã ghi {len(out)} câu vào {OUT.relative_to(ROOT)}")
    for p in problems:
        print("  ! " + p, file=sys.stderr)


if __name__ == "__main__":
    main()
