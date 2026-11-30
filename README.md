# Ứng Dụng Chấm Công GPS (Next.js + Supabase)

Ứng dụng web chấm công tối ưu cho điện thoại di động (Mobile-First), sử dụng Next.js (App Router), TypeScript, Tailwind CSS và Supabase (PostgreSQL).

## Tính năng chính
- Đồng hồ thời gian thực theo múi giờ Việt Nam (`Asia/Ho_Chi_Minh`).
- Lưu tự động **Họ tên / Mã nhân viên** vào `localStorage`.
- Xác thực vị trí GPS (`enableHighAccuracy: true`, `timeout: 15000`, `maximumAge: 0`) và tính khoảng cách bằng công thức Haversine (Geofencing).
- Chống gian lận thời gian (bắt thời gian chuẩn từ Server) và chống bấm đúp trong 2 phút (`429`).
- Lưu trực tiếp tối đa 20 lượt chấm công gần nhất của thiết bị vào `localStorage` (không gọi lại server, không lộ lịch sử của người khác). Toàn bộ lịch sử công ty chỉ xem trong trang `/admin`.
- **Trang Quản trị (`/admin`):** Đăng nhập bằng mật khẩu `ADMIN_PASSWORD`, lọc theo tên/ngày/trạng thái, thống kê nhanh, xem thiết bị, xóa bản ghi nhầm và xuất file CSV mở chuẩn tiếng Việt trên Excel.

## Hướng dẫn cài đặt và chạy cục bộ

1. Cài đặt thư viện:
   ```bash
   npm install
   ```

2. Tạo bảng cơ sở dữ liệu trên Supabase:
   - Mở **Supabase Dashboard → SQL Editor**, chạy nội dung file `supabase/schema.sql`.

3. Cấu hình biến môi trường:
   ```bash
   cp .env.local.example .env.local
   ```
   Điền thông tin Supabase, tọa độ văn phòng (`OFFICE_LAT`, `OFFICE_LNG`, `MAX_DISTANCE_METERS`) và mật khẩu quản trị (`ADMIN_PASSWORD`) vào `.env.local`.

4. Chạy ứng dụng:
   ```bash
   npm run dev
   ```
   - Trang chấm công nhân viên: `http://localhost:3000`
   - Trang quản trị: `http://localhost:3000/admin`

## Triển khai lên Vercel (HTTPS)

### Cách 1: 1-Click từ máy tính (tự đồng bộ `.env.local`)
Chạy trực tiếp script đã cấu hình sẵn:
```bash
./deploy.sh
```
Script sẽ tự động liên kết project Vercel, đẩy toàn bộ biến môi trường từ `.env.local` lên môi trường `production` và deploy bản chính thức.

### Cách 2: 1-Click qua nút Deploy trên GitHub
Bấm trực tiếp nút dưới đây để clone và deploy lên Vercel:

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/dunglongtran/cham-cong-gps&env=NEXT_PUBLIC_SUPABASE_URL,SUPABASE_SERVICE_ROLE_KEY,OFFICE_LAT,OFFICE_LNG,MAX_DISTANCE_METERS,ADMIN_PASSWORD&envDescription=Cau%20hinh%20Supabase%2C%20toa%20do%20van%20phong%20va%20mat%20khau%20quan%20tri)

### Cách 3: Import thủ công
1. Đẩy mã nguồn lên GitHub / GitLab.
2. Import dự án vào [Vercel](https://vercel.com).
3. Khai báo đầy đủ các biến môi trường giống `.env.local` trong mục **Environment Variables** (bao gồm `ADMIN_PASSWORD`).
4. Bấm **Deploy** và mở đường link HTTPS trên điện thoại để sử dụng GPS.
