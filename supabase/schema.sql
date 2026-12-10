-- Tạo bảng danh mục phòng ban độc lập
create table if not exists public.departments (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  sort_order integer not null default 100,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_departments_active_order
  on public.departments (is_active, sort_order, name);

-- Tạo bảng danh mục nhân viên (kèm phòng ban)
create table if not exists public.employees (
  id uuid primary key default gen_random_uuid(),
  employee_code text unique,
  full_name text not null,
  full_name_normalized text not null,
  department_id uuid references public.departments(id) on delete set null,
  department text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_employees_department
  on public.employees (department);

create index if not exists idx_employees_department_id
  on public.employees (department_id);

create index if not exists idx_employees_active_name
  on public.employees (is_active, full_name);

-- Tạo bảng lưu lịch sử chấm công
create table if not exists public.attendance (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid references public.employees(id) on delete set null,
  employee_code text,
  employee_name text not null,
  employee_name_normalized text not null,
  department_id uuid references public.departments(id) on delete set null,
  department text,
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

create index if not exists idx_attendance_created_at
  on public.attendance (created_at desc);

create index if not exists idx_attendance_department
  on public.attendance (department);

create index if not exists idx_attendance_department_id
  on public.attendance (department_id);

create index if not exists idx_attendance_employee_id
  on public.attendance (employee_id);

create index if not exists idx_attendance_anti_duplicate
  on public.attendance (employee_name_normalized, action, created_at desc);

-- Bật Row Level Security (RLS)
alter table public.departments enable row level security;
alter table public.employees enable row level security;
alter table public.attendance enable row level security;

drop policy if exists "Allow read active departments" on public.departments;
create policy "Allow read active departments"
  on public.departments
  for select
  to anon, authenticated
  using (is_active = true);

drop policy if exists "Allow read active employees" on public.employees;
create policy "Allow read active employees"
  on public.employees
  for select
  to anon, authenticated
  using (is_active = true);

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

-- Cấp quyền cho service_role
grant usage on schema public to service_role;
grant select, insert, update, delete on table public.departments to service_role;
grant select, insert, update, delete on table public.employees to service_role;
grant select, insert, update, delete on table public.attendance to service_role;

-- Khởi tạo phòng ban mặc định cho nhân viên mới / thử việc
insert into public.departments (name, sort_order, is_active)
values ('Thử việc / CTV / Khác', 999, true)
on conflict (name) do nothing;
