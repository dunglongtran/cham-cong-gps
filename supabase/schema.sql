-- Tạo bảng lưu lịch sử chấm công
create table if not exists public.attendance (
  id uuid primary key default gen_random_uuid(),
  employee_name text not null,
  employee_name_normalized text not null,
  action text not null check (action in ('CHECK_IN', 'CHECK_OUT')),
  latitude double precision not null,
  longitude double precision not null,
  accuracy double precision,
  distance_meters integer not null,
  server_time_iso timestamptz not null default now(),
  server_time_vn text not null,
  user_agent text,
  created_at timestamptz not null default now()
);

-- Index tối ưu truy vấn 50 bản ghi mới nhất
create index if not exists idx_attendance_created_at
  on public.attendance (created_at desc);

-- Index tối ưu kiểm tra chống bấm đúp theo tên + loại thao tác trong 2 phút
create index if not exists idx_attendance_anti_duplicate
  on public.attendance (employee_name_normalized, action, created_at desc);

-- Bật Row Level Security (RLS)
alter table public.attendance enable row level security;

-- Policy cơ bản cho phép API dùng anon key có thể đọc/ghi
-- Lưu ý bảo mật: Khuyến nghị dùng SUPABASE_SERVICE_ROLE_KEY ở phía Server API
-- (service_role tự động vượt qua RLS), khi đó bạn có thể xóa 2 policy bên dưới
-- để chặn người dùng gọi thẳng Supabase REST API nhằm qua mặt Geofencing.
drop policy if exists "Allow read attendance" on public.attendance;
create policy "Allow read attendance"
  on public.attendance
  for select
  to anon, authenticated
  using (true);

drop policy if exists "Allow insert attendance" on public.attendance;
create policy "Allow insert attendance"
  on public.attendance
  for insert
  to anon, authenticated
  with check (true);

-- Cấp quyền cho service_role (Server API dùng SUPABASE_SERVICE_ROLE_KEY / sb_secret_*)
grant usage on schema public to service_role;
grant select, insert, update, delete on table public.attendance to service_role;
