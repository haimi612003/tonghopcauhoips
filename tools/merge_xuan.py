"""Gộp 2 sheet của 'chị xuân.xlsx' thành 'Bộ câu hỏi chị Xuân (186 câu).xlsx'.

- Sheet '110 câu đáp án đúng': lấy nguyên.
- Sheet '76 can sửa đáp án, câu hỏi': mỗi câu có 2 dòng (dòng gốc rồi dòng đã chỉnh,
  cột đầu ghi loại chỉnh sửa). Chỉ lấy dòng đã chỉnh.

Cách dùng (ở thư mục gốc của repo):
    python3 tools/merge_xuan.py
"""
import re
import sys
from pathlib import Path

import openpyxl
from openpyxl.styles import Alignment, Font, PatternFill

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "chị xuân.xlsx"
OUT = ROOT / "Bộ câu hỏi chị Xuân (186 câu).xlsx"

HEADERS = [
    "STT", "Mã câu hỏi", "Cấp độ", "Nội dung câu hỏi", "Đáp án",
    "Phương án 1", "Phương án 2", "Phương án 3", "Phương án 4", "Phương án 5",
    "Tên bài trong Nhóm KNL", "Nhóm trong khung NL", "Kết luận rà soát",
    "Nguồn tra cứu", "Tình trạng", "Nội dung chỉnh sửa",
]
WIDTHS = [6, 8, 8, 60, 8, 30, 30, 30, 30, 20, 28, 16, 50, 40, 14, 30]
PREFIX = re.compile(r"^\s*[A-E]\s*[.)]\s*(?=\S)")


def text(v):
    if v is None:
        return ""
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    return str(v).strip()


def opt(v):
    return PREFIX.sub("", text(v))


def to_row(r, status, change):
    level = text(r[17]) or text(r[3])
    return {
        "code": int(float(r[1])),
        "level": level,
        "q": text(r[8]),
        "ans": int(float(r[9])),
        "opts": [opt(x) for x in r[10:15]],
        "topic": text(r[15]),
        "group": re.sub(r"^Nhòm", "Nhóm", text(r[16])),
        "review": text(r[18]),
        "source": text(r[19]),
        "status": status,
        "change": change,
    }


def main():
    wb = openpyxl.load_workbook(SRC, data_only=True)
    keep_ws, edit_ws = wb.worksheets[1], wb.worksheets[2]
    rows = []
    for r in keep_ws.iter_rows(min_row=2, values_only=True):
        if text(r[8]):
            rows.append(to_row(r, "Giữ nguyên", ""))

    edit_rows = [r for r in edit_ws.iter_rows(min_row=2, values_only=True) if text(r[8])]
    problems = []
    for i in range(0, len(edit_rows), 2):
        pair = edit_rows[i:i + 2]
        if len(pair) != 2 or text(pair[0][1]) != text(pair[1][1]):
            problems.append(f"Cặp dòng không khớp tại mã {text(pair[0][1])}")
            continue
        fixed = pair[1]
        rows.append(to_row(fixed, "Đã chỉnh sửa", text(fixed[0])))

    rows.sort(key=lambda x: x["code"])
    codes = [x["code"] for x in rows]
    if len(set(codes)) != len(codes):
        problems.append("Có mã câu bị trùng")
    for x in rows:
        n = len([o for o in x["opts"] if o])
        if not 1 <= x["ans"] <= n:
            problems.append(f"Mã {x['code']}: đáp án {x['ans']} nằm ngoài {n} phương án")
    if problems:
        print("\n".join(problems), file=sys.stderr)
        sys.exit(1)

    out = openpyxl.Workbook()
    ws = out.active
    ws.title = "186 câu"
    ws.append(HEADERS)
    for i, x in enumerate(rows, start=1):
        ws.append([i, x["code"], x["level"], x["q"], x["ans"], *x["opts"],
                   x["topic"], x["group"], x["review"], x["source"], x["status"], x["change"]])
    head_fill = PatternFill("solid", fgColor="0F766E")
    edit_fill = PatternFill("solid", fgColor="FFF4E5")
    for c in ws[1]:
        c.font = Font(bold=True, color="FFFFFF")
        c.fill = head_fill
        c.alignment = Alignment(wrap_text=True, vertical="center")
    for row in ws.iter_rows(min_row=2):
        edited = row[14].value == "Đã chỉnh sửa"
        for c in row:
            c.alignment = Alignment(wrap_text=True, vertical="top")
            if edited:
                c.fill = edit_fill
    for i, w in enumerate(WIDTHS, start=1):
        ws.column_dimensions[openpyxl.utils.get_column_letter(i)].width = w
    ws.freeze_panes = "A2"
    ws.auto_filter.ref = ws.dimensions
    out.save(OUT)
    kept = sum(1 for x in rows if x["status"] == "Giữ nguyên")
    print(f"Đã ghi {len(rows)} câu ({kept} giữ nguyên, {len(rows) - kept} đã chỉnh sửa) vào {OUT.name}")


if __name__ == "__main__":
    main()
