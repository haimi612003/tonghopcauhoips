# Ôn tập trắc nghiệm Sản phụ khoa

Website luyện 398 câu hỏi trắc nghiệm, chạy trên GitHub Pages:
**https://haimi612003.github.io/tonghopcauhoips/**

## Tính năng
- **Luyện tập:** chọn đáp án là biết đúng/sai ngay.
- **Thi thử:** chọn số câu và thời gian, nộp bài mới chấm điểm, xem lại từng câu.
- **Ôn câu sai / câu đánh dấu**, lọc theo bộ đề S1/S2 hoặc khoảng câu, xáo trộn câu hỏi và phương án.
- **Tra cứu:** tìm câu hỏi theo nội dung (không cần gõ dấu), xem đáp án đúng.
- Tiến độ được lưu trong trình duyệt (localStorage). Mỗi máy hoặc trình duyệt có tiến độ riêng.
- Phím tắt khi làm bài: `A`–`E` hoặc `1`–`5` để chọn, `←` `→` để chuyển câu.

## Cập nhật câu hỏi
1. Sửa file `Tổng hợp câu hỏi.xlsx`, giữ nguyên thứ tự cột.
2. Chạy:
   ```bash
   pip install openpyxl
   python3 tools/build_data.py
   ```
3. Commit và push `data/questions.json`. Website sẽ tự cập nhật sau khoảng 1 phút.

## Cấu trúc
```
index.html            Trang chính
assets/app.js         Logic ứng dụng
assets/style.css      Giao diện
data/questions.json   Dữ liệu câu hỏi (tạo từ file Excel)
tools/build_data.py   Script chuyển Excel sang JSON
```
