# Ôn tập trắc nghiệm Sản phụ khoa

Website luyện 398 câu hỏi trắc nghiệm, chạy trên GitHub Pages:
**https://haimi612003.github.io/tonghopcauhoips/**

## Tính năng
- **Luyện tập:** chọn đáp án là biết đúng/sai ngay.
- **Thi thử:** chọn số câu và thời gian, nộp bài mới chấm điểm, xem lại từng câu.
- **Ôn câu sai / câu đánh dấu**, lọc theo bộ đề S1/S2 hoặc khoảng câu, xáo trộn câu hỏi và phương án.
- **Tra cứu:** tìm câu hỏi theo nội dung (không cần gõ dấu), xem đáp án đúng.
- Tiến độ được lưu trong trình duyệt (localStorage). Mỗi máy hoặc trình duyệt có tiến độ riêng.
- **Sửa đáp án đúng:** nếu đề gốc ghi sai đáp án, bấm "✎ Sửa đáp án" (sau khi trả lời ở chế độ luyện tập, hoặc trong trang xem lại, tra cứu). Có thể ghi chú lý do. Đáp án sửa có hiệu lực ngay trên trình duyệt đó.
- Phím tắt khi làm bài: `A`–`E` hoặc `1`–`5` để chọn, `←` `→` để chuyển câu.

## Cập nhật câu hỏi
1. Sửa file `Tổng hợp câu hỏi.xlsx`, giữ nguyên thứ tự cột.
2. Chạy:
   ```bash
   pip install openpyxl
   python3 tools/build_data.py
   ```
3. Commit và push `data/questions.json`. Website sẽ tự cập nhật sau khoảng 1 phút.

## Đồng bộ đáp án đã sửa cho mọi thiết bị
Đáp án sửa trên web lưu trước trong trình duyệt. Muốn mọi thiết bị đều thấy:
1. Vào mục **Đã sửa** trên web.
2. Lần đầu trên mỗi thiết bị: tạo [fine-grained token](https://github.com/settings/personal-access-tokens/new) với *Repository access* chỉ chọn repo này, quyền **Contents: Read and write**, rồi dán vào ô token.
3. Bấm **Lưu thay đổi lên GitHub**. Web sẽ ghi vào `data/fixes.json` (mỗi câu gồm `ans` là đáp án mới, `orig` là đáp án trong đề gốc, `note` là ghi chú; đều đánh số 1–5 như cột "Đáp án" trong Excel).

`data/fixes.json` luôn được áp dụng đè lên dữ liệu từ Excel, nên chạy lại `build_data.py` không làm mất các đáp án đã sửa.

## Cấu trúc
```
index.html            Trang chính
assets/app.js         Logic ứng dụng
assets/style.css      Giao diện
data/questions.json   Dữ liệu câu hỏi (tạo từ file Excel)
data/fixes.json       Đáp án đã sửa trên web
tools/build_data.py   Script chuyển Excel sang JSON
```
