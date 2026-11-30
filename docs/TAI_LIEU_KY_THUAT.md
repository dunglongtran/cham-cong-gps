# Tài Liệu Kỹ Thuật & Triển Khai — Ứng Dụng Chấm Công GPS

## 1. Tổng quan kiến trúc và công nghệ
- **Framework:** Next.js 15 (App Router), React 19, TypeScript.
- **Giao diện:** Tailwind CSS (tối ưu Mobile-First cho màn hình điện thoại), biểu tượng từ `lucide-react`.
- **Cơ sở dữ liệu:** Supabase (PostgreSQL) kết nối ở phía Server thông qua `@supabase/supabase-js`.
- **Xác thực người dùng:** Không yêu cầu đăng nhập/tài khoản cho nhân viên. Nhân viên nhập trực tiếp **Họ tên / Mã nhân viên** và được trình duyệt tự động lưu vào `localStorage` (`attendance_employee_name`). Trang quản trị (`/admin`) được bảo vệ bằng mật khẩu cấu hình qua biến `ADMIN_PASSWORD`.

## 2. Cấu trúc thư mục dự án

```text
cham-cong-gps/
├── app/
│   ├── admin/
│   │   └── page.tsx              # Trang quản trị: lọc, thống kê, xuất CSV, xóa bản ghi
│   ├── api/
│   │   ├── admin/
│   │   │   └── attendance/
│   │   │       └── route.ts      # API quản trị GET (lọc/thống kê) & DELETE
│   │   └── attendance/
│   │       └── route.ts          # API GET (50 bản ghi mới nhất) & POST (chấm công)
│   ├── globals.css               # Cấu hình Tailwind CSS
│   ├── layout.tsx                # Layout gốc, cấu hình viewport di động
│   └── page.tsx                  # Giao diện chấm công Mobile-First
├── docs/
│   └── TAI_LIEU_KY_THUAT.md      # Tài liệu kỹ thuật và hướng dẫn triển khai
├── lib/
│   └── supabase.ts               # Khởi tạo Supabase client phía Server & TypeScript types
├── supabase/
│   └── schema.sql                # SQL tạo bảng attendance, index và Row Level Security
├── .env.local.example            # Mẫu biến môi trường
├── .gitignore
├── next.config.ts
├── package.json
├── postcss.config.mjs
├── README.md
├── tailwind.config.ts
└── tsconfig.json
```

## 3. Thiết kế cơ sở dữ liệu (Supabase PostgreSQL)

Chạy tệp `supabase/schema.sql` trong **Supabase Dashboard → SQL Editor**.

### Bảng `public.attendance`
| Cột | Kiểu dữ liệu | Ràng buộc / Ghi chú |
| :--- | :--- | :--- |
| `id` | `uuid` | Khóa chính, tự sinh `gen_random_uuid()` |
| `employee_name` | `text` | `NOT NULL` — Tên đã chuẩn hóa (bỏ khoảng trắng thừa) |
| `employee_name_normalized` | `text` | `NOT NULL` — Dạng chữ thường để đối chiếu chống bấm đúp |
| `action` | `text` | `CHECK (action IN ('CHECK_IN', 'CHECK_OUT'))` |
| `latitude` | `double precision` | `NOT NULL` — Vĩ độ GPS |
| `longitude` | `double precision` | `NOT NULL` — Kinh độ GPS |
| `accuracy` | `double precision` | Sai số GPS tính theo mét (`±m`) |
| `distance_meters` | `integer` | `NOT NULL` — Khoảng cách Haversine đến văn phòng (m) |
| `server_time_iso` | `timestamptz` | `NOT NULL` — Thời gian chuẩn Server (ISO UTC) |
| `server_time_vn` | `text` | `NOT NULL` — Thời gian hiển thị theo `Asia/Ho_Chi_Minh` |
| `user_agent` | `text` | Thông tin thiết bị từ header `User-Agent` |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

### Index & Row Level Security (RLS)
- `idx_attendance_created_at`: Tối ưu truy vấn 50 bản ghi mới nhất theo `created_at DESC`.
- `idx_attendance_anti_duplicate`: Tối ưu truy vấn chống bấm đúp theo `(employee_name_normalized, action, created_at DESC)`.
- **RLS:** Đã bật RLS kèm 2 policy cơ bản (`Allow read attendance`, `Allow insert attendance`) cho phép API chạy với `anon` key. Khi triển khai thực tế (đặc biệt để dùng chức năng xóa bản ghi trong `/admin`), khuyến nghị dùng `SUPABASE_SERVICE_ROLE_KEY` ở phía Server và xóa 2 policy công khai để tránh người dùng gọi thẳng Supabase REST API.

## 4. Đặc tả API chấm công (`app/api/attendance/route.ts`)

Cả hai endpoint đều cấu hình `export const dynamic = "force-dynamic"` để tránh cache dữ liệu cũ.

### `GET /api/attendance`
- Đã đóng truy vấn công khai (trả về `403`) để bảo mật dữ liệu nhân viên. Trang chấm công (`/`) tự lưu lịch sử cá nhân ngay vào `localStorage` (`attendance_local_history`) sau mỗi lần `POST` thành công; dữ liệu tổng hợp toàn công ty chỉ truy cập qua `/admin`.

### `POST /api/attendance`
- **Payload yêu cầu:**
  ```json
  {
    "employee_name": "Nguyễn Văn A - NV01",
    "action": "CHECK_IN",
    "latitude": 10.776889,
    "longitude": 106.700806,
    "accuracy": 18
  }
  ```
- **Quy trình kiểm tra phía Server:**
  1. **Chuẩn hóa tên:** `trim()` và gom nhiều khoảng trắng liên tiếp thành 1 khoảng trắng (`/\s+/g`). Từ chối (`400`) nếu dưới 2 ký tự hoặc vượt quá 100 ký tự.
  2. **Xác thực tọa độ & loại thao tác:** Chỉ chấp nhận `CHECK_IN` hoặc `CHECK_OUT`, vĩ độ `[-90, 90]`, kinh độ `[-180, 180]`.
  3. **Geofencing (Haversine):** Tính khoảng cách từ tọa độ nhân viên đến `(OFFICE_LAT, OFFICE_LNG)` với bán kính Trái Đất `6.371.000m`. Nếu lớn hơn `MAX_DISTANCE_METERS` (mặc định `150m`), trả về lỗi `403` kèm khoảng cách thực tế.
  4. **Thời gian chuẩn Server:** Khởi tạo `new Date()` trực tiếp trên Server, lưu song song `server_time_iso` (UTC) và `server_time_vn` (`Asia/Ho_Chi_Minh`). Không tin tưởng đồng hồ từ trình duyệt.
  5. **Chống bấm đúp (Anti-duplicate):** Kiểm tra nếu cùng `employee_name_normalized` và cùng `action` đã tồn tại trong vòng **2 phút** gần nhất thì từ chối với mã `429`.
  6. **Ghi nhận thiết bị:** Lưu header `user-agent` vào cột `user_agent`.

### Bảng mã trạng thái HTTP
| Mã | Ý nghĩa |
| :--- | :--- |
| `201` | Ghi nhận chấm công thành công |
| `400` | Dữ liệu đầu vào không hợp lệ (tên quá ngắn, sai JSON, sai tọa độ/thao tác) |
| `401` | Sai hoặc thiếu mật khẩu quản trị (`x-admin-password`) |
| `403` | Đứng ngoài phạm vi bán kính văn phòng (`MAX_DISTANCE_METERS`) |
| `429` | Bấm đúp cùng thao tác trong vòng 2 phút gần nhất |
| `500` | Thiếu biến môi trường hoặc lỗi kết nối Supabase |

## 5. Giao diện người dùng Mobile-First (`app/page.tsx`)
- **Đồng hồ thời gian thực:** Hiển thị giờ/phút/giây và ngày tháng theo múi giờ `Asia/Ho_Chi_Minh`, cập nhật mỗi giây.
- **Tự động lưu tên:** Lưu ngay vào `localStorage` mỗi khi người dùng gõ và tự điền sẵn ở những lần mở sau.
- **Thao tác một chạm:** Hai nút lớn **CHECK IN (Vào ca)** (xanh lá) và **CHECK OUT (Tan ca)** (cam), tự động vô hiệu hóa và hiển thị thông báo `"Đang lấy tọa độ GPS..."` trong khi xử lý.
- **Cấu hình GPS:** Bắt buộc gọi `navigator.geolocation.getCurrentPosition` với `enableHighAccuracy: true`, `timeout: 15000`, `maximumAge: 0`.
- **Xử lý lỗi tiếng Việt chi tiết:** Phân tách rõ lỗi từ chối quyền GPS (`PERMISSION_DENIED`), tắt định vị/mất tín hiệu (`POSITION_UNAVAILABLE`), hết thời gian chờ 15 giây (`TIMEOUT`), và lỗi từ Server (`403`, `429`, `400`).
- **Lịch sử chấm công:** Hiển thị tên nhân viên, nhãn `CHECK_IN`/`CHECK_OUT`, thời gian chuẩn từ Server, khoảng cách (m), sai số GPS (`±m`), và liên kết mở thẳng Google Maps (`https://www.google.com/maps?q=LAT,LNG`).

## 6. Trang Quản trị (`/admin`) & API Quản trị (`app/api/admin/attendance/route.ts`)
- **Bảo mật:** Yêu cầu header `x-admin-password` đối chiếu an toàn (constant-time SHA-256) với biến môi trường `ADMIN_PASSWORD`.
- **`GET /api/admin/attendance`:** Hỗ trợ lọc theo `search` (tên/mã NV), `from`/`to` (`YYYY-MM-DD` theo múi giờ `+07:00`), `action` (`CHECK_IN` / `CHECK_OUT`), trả về tối đa 1.000 bản ghi cùng thống kê tổng lượt, số lần vào/ra và số nhân viên.
- **`DELETE /api/admin/attendance?id=<uuid>`:** Xóa bản ghi chấm công nhầm (yêu cầu máy chủ dùng `SUPABASE_SERVICE_ROLE_KEY`).
- **Xuất báo cáo Excel (CSV):** Tạo file CSV có BOM UTF-8 (`\uFEFF`) để hiển thị đúng tiếng Việt khi mở bằng Microsoft Excel.

## 7. Cấu hình biến môi trường (`.env.local`)

Sao chép từ `.env.local.example` sang `.env.local`:

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key
OFFICE_LAT=10.776889
OFFICE_LNG=106.700806
MAX_DISTANCE_METERS=150
ADMIN_PASSWORD=thay-bang-mat-khau-manh
```

## 8. Cài đặt cục bộ và Triển khai HTTPS trên Vercel

### Chạy cục bộ (Development)
```bash
cd cham-cong-gps
npm install
cp .env.local.example .env.local
# Điền thông tin Supabase, tọa độ văn phòng & ADMIN_PASSWORD vào .env.local
npm run dev
```
Mở `http://localhost:3000` (nhân viên) hoặc `http://localhost:3000/admin` (quản trị).

### Triển khai lên Vercel để có HTTPS cho điện thoại
Trình duyệt di động (iOS Safari, Android Chrome) **yêu cầu HTTPS** mới cho phép gọi API định vị GPS.
1. Đẩy thư mục `cham-cong-gps` lên repository GitHub hoặc GitLab.
2. Đăng nhập [Vercel](https://vercel.com), chọn **Add New… → Project** và import repository.
3. Trong mục **Environment Variables**, thêm đầy đủ các biến từ `.env.local` (`NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `OFFICE_LAT`, `OFFICE_LNG`, `MAX_DISTANCE_METERS`, `ADMIN_PASSWORD`).
4. Bấm **Deploy** và mở đường link `https://<ten-du-an>.vercel.app` trên điện thoại để kiểm tra chấm công thực tế.
