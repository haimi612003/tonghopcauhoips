# Ôn tập trắc nghiệm Sản phụ khoa

Website luyện trắc nghiệm, chạy trên GitHub Pages:
**https://haimi612003.github.io/tonghopcauhoips/**

Có 2 bộ câu hỏi, mỗi bộ là một tab riêng:

| Tab | Link trực tiếp | Số câu | Nguồn |
|---|---|---|---|
| Chị Sang | `/#sang` | 398 (S1: 214, S2: 184) | `Tổng hợp câu hỏi.xlsx` |
| Chị Xuân | `/#xuan` | 186 (110 giữ nguyên, 76 đã chỉnh sửa) | `Bộ câu hỏi chị Xuân (186 câu).xlsx` |

Tiến độ, câu sai, câu đánh dấu và đáp án đã sửa của mỗi tab được lưu riêng.

## Tính năng
- **Luyện tập:** chọn đáp án là biết đúng/sai ngay. Bộ chị Xuân hiện thêm phần chỉnh sửa, kết luận rà soát và nguồn tra cứu.
- **Thi thử:** chọn số câu và thời gian, nộp bài mới chấm điểm, xem lại từng câu.
- **Ôn câu sai / câu đánh dấu**, lọc theo nhóm câu (S1/S2, hoặc Giữ nguyên/Đã chỉnh sửa), theo khoảng câu, xáo trộn câu hỏi và phương án.
- **Tra cứu:** tìm theo nội dung (không cần gõ dấu), xem đáp án đúng.
- **Sửa đáp án đúng:** bấm "✎ Sửa đáp án" sau khi trả lời (chế độ luyện tập) hoặc trong trang xem lại, tra cứu.
- Phím tắt khi làm bài: `A`–`E` hoặc `1`–`5` để chọn, `←` `→` để chuyển câu.

## Cập nhật câu hỏi
```bash
pip install openpyxl
python3 tools/merge_xuan.py   # chỉ khi có file 'chị xuân.xlsx' mới: gộp 2 sheet thành file 186 câu
python3 tools/build_data.py   # tạo data/sang/questions.json và data/xuan/questions.json
```
Sau đó commit và push. Website sẽ tự cập nhật sau khoảng 1 phút.

`tools/merge_xuan.py` lấy nguyên sheet "110 câu đáp án đúng". Với sheet "76 cần sửa", mỗi câu có 2 dòng (bản gốc, rồi bản đã chỉnh), script chỉ lấy dòng đã chỉnh.
File gốc `chị xuân.xlsx` không được đưa lên repo (có trong `.gitignore`).

## Đồng bộ đáp án đã sửa cho mọi thiết bị
Đáp án sửa trên web lưu trước trong trình duyệt. Muốn mọi thiết bị đều thấy:
1. Mở đúng tab (Chị Sang hoặc Chị Xuân), vào mục **Đã sửa**.
2. Lần đầu trên mỗi thiết bị: tạo [fine-grained token](https://github.com/settings/personal-access-tokens/new) với *Repository access* chỉ chọn repo này, quyền **Contents: Read and write**, rồi dán vào ô token.
3. Bấm **Lưu thay đổi lên GitHub**. Web sẽ ghi vào `data/<bộ>/fixes.json`: `ans` là đáp án mới, `orig` là đáp án trong đề gốc, `note` là ghi chú. Đáp án đánh số 1–5 như cột "Đáp án" trong Excel.

`fixes.json` luôn được áp dụng đè lên dữ liệu từ Excel, nên chạy lại `build_data.py` không làm mất các đáp án đã sửa.

## Cấu trúc
```
index.html                 Trang chính
assets/app.js              Logic ứng dụng
assets/style.css           Giao diện
data/sang/questions.json   Bộ chị Sang (tạo từ Excel)
data/sang/fixes.json       Đáp án đã sửa của bộ chị Sang
data/xuan/questions.json   Bộ chị Xuân (tạo từ Excel)
data/xuan/fixes.json       Đáp án đã sửa của bộ chị Xuân
tools/merge_xuan.py        Gộp 2 sheet file chị Xuân
tools/build_data.py        Chuyển Excel sang JSON
```
