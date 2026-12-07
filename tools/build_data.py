"""Tạo dữ liệu câu hỏi cho website từ các file Excel.

- Bộ chị Sang: 'Tổng hợp câu hỏi.xlsx'                -> data/sang/questions.json
- Bộ chị Xuân: 'Bộ câu hỏi chị Xuân (186 câu).xlsx'   -> data/xuan/questions.json
  (file này được tạo bởi tools/merge_xuan.py)

Cách dùng (ở thư mục gốc của repo):
    pip install openpyxl
    python3 tools/build_data.py
"""
import json
import re
import sys
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parent.parent
PREFIX = re.compile(r"^\s*[A-E]\s*[.)]\s*(?=\S)")


def clean(v):
    if v is None:
        return ""
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    return str(v).strip()


def options(cells):
    opts = [clean(x) for x in cells]
    while opts and not opts[-1]:
        opts.pop()
    return [PREFIX.sub("", o) for o in opts]


def answer_index(v, opts):
    try:
        a = int(float(v)) - 1
    except (TypeError, ValueError):
        return None
    return a if 0 <= a < len(opts) and opts[a] else None


def build_sang(problems):
    ws = openpyxl.load_workbook(ROOT / "Tổng hợp câu hỏi.xlsx", data_only=True).worksheets[0]
    out = []
    for n, r in enumerate(ws.iter_rows(min_row=2, values_only=True), start=2):
        q = clean(r[7])
        if not q:
            continue
        opts = options(r[9:14])
        ans = answer_index(r[8], opts)
        if ans is None:
            problems.append(f"Chị Sang, dòng {n}: đáp án không hợp lệ ({r[8]!r})")
            continue
        ref = clean(r[14])
        out.append({
            "id": int(float(r[0])) if r[0] is not None else len(out) + 1,
            "src": ref.split("-")[0] if ref else "",
            "ref": ref,
            "level": clean(r[2]),
            "q": q,
            "opts": opts,
            "ans": ans,
        })
    return out


def build_xuan(problems):
    ws = openpyxl.load_workbook(ROOT / "Bộ câu hỏi chị Xuân (186 câu).xlsx", data_only=True).worksheets[0]
    out = []
    for n, r in enumerate(ws.iter_rows(min_row=2, values_only=True), start=2):
        q = clean(r[3])
        if not q:
            continue
        opts = options(r[5:10])
        ans = answer_index(r[4], opts)
        if ans is None:
            problems.append(f"Chị Xuân, dòng {n}: đáp án không hợp lệ ({r[4]!r})")
            continue
        item = {
            "id": int(float(r[1])),
            "src": "edited" if clean(r[14]) == "Đã chỉnh sửa" else "keep",
            "level": clean(r[2]),
            "q": q,
            "opts": opts,
            "ans": ans,
        }
        for key, col in (("topic", 10), ("group", 11), ("review", 12), ("source", 13), ("change", 15)):
            if clean(r[col]):
                item[key] = clean(r[col])
        out.append(item)
    return out


def write(bank, data):
    path = ROOT / "data" / bank / "questions.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    fixes = path.parent / "fixes.json"
    if not fixes.exists():
        fixes.write_text("{}\n", encoding="utf-8")
    print(f"Đã ghi {len(data)} câu vào {path.relative_to(ROOT)}")


def main():
    problems = []
    write("sang", build_sang(problems))
    write("xuan", build_xuan(problems))
    for p in problems:
        print("  ! " + p, file=sys.stderr)


if __name__ == "__main__":
    main()
