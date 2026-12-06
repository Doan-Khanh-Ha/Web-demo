# Codeskill — GitHub Pages

## Cách đăng
1. Giải nén file zip này.
2. Đưa toàn bộ nội dung bên trong lên nhánh `main` của repository GitHub (index.html phải nằm ở gốc repository).
3. Vào **Settings → Pages**.
4. Chọn **Deploy from a branch** → Branch: `main` → Folder: `/ (root)` → **Save**.
5. Chờ GitHub Pages build, mở URL được cấp.

## Lưu ý
- Đây là bản demo tĩnh: dữ liệu lưu bằng `localStorage` của trình duyệt.
- Các API backend, đăng nhập thật, chấm Python trên server và database SQLite không chạy trên GitHub Pages.
- File `.nojekyll` đã được thêm để GitHub Pages phục vụ đúng các thư mục tĩnh.
- Không có `data/app.db` hay file `.env` trong gói.
