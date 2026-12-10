-- Migration: Thêm bảng employees (kèm phòng ban) và cập nhật bảng attendance
-- An toàn cho dữ liệu cũ: các cột mới trên attendance đều cho phép NULL

-- 1. Tạo bảng danh mục nhân viên (có cột phòng ban)
create table if not exists public.employees (
  id uuid primary key default gen_random_uuid(),
  employee_code text unique,
  full_name text not null,
  full_name_normalized text not null,
  department text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_employees_department
  on public.employees (department);

create index if not exists idx_employees_active_name
  on public.employees (is_active, full_name);

-- 2. Mở rộng bảng attendance (dữ liệu cũ giữ NULL bình thường)
alter table public.attendance
  add column if not exists employee_id uuid references public.employees(id) on delete set null,
  add column if not exists employee_code text,
  add column if not exists department text;

create index if not exists idx_attendance_department
  on public.attendance (department);

create index if not exists idx_attendance_employee_id
  on public.attendance (employee_id);

-- 3. Bật RLS và cấu hình quyền cho bảng employees
alter table public.employees enable row level security;

drop policy if exists "Allow read active employees" on public.employees;
create policy "Allow read active employees"
  on public.employees
  for select
  to anon, authenticated
  using (is_active = true);

grant usage on schema public to service_role;
grant select, insert, update, delete on table public.employees to service_role;
grant select, insert, update, delete on table public.attendance to service_role;

-- 4. (Tùy chọn) Chạy sau khi đã import nhân viên vào public.employees
-- Tự động điền bù phòng ban & mã NV cho các bản ghi chấm công cũ khớp tên:
--
-- update public.attendance a
-- set
--   employee_id = e.id,
--   employee_code = coalesce(a.employee_code, e.employee_code),
--   department = coalesce(a.department, e.department)
-- from public.employees e
-- where a.employee_id is null
--   and a.employee_name_normalized = e.full_name_normalized;
