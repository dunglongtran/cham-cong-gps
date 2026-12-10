-- Migration: Tách bảng public.departments độc lập để quản lý phòng ban trực tiếp trong DB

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

alter table public.employees
  add column if not exists department_id uuid references public.departments(id) on delete set null;

alter table public.attendance
  add column if not exists department_id uuid references public.departments(id) on delete set null;

create index if not exists idx_employees_department_id
  on public.employees (department_id);

create index if not exists idx_attendance_department_id
  on public.attendance (department_id);

alter table public.departments enable row level security;

drop policy if exists "Allow read active departments" on public.departments;
create policy "Allow read active departments"
  on public.departments
  for select
  to anon, authenticated
  using (is_active = true);

grant usage on schema public to service_role;
grant select, insert, update, delete on table public.departments to service_role;

-- Khởi tạo mục mặc định cho nhân viên mới / thử việc
insert into public.departments (name, sort_order, is_active)
values ('Thử việc / CTV / Khác', 999, true)
on conflict (name) do nothing;

-- Đồng bộ các phòng ban hiện có từ bảng employees
insert into public.departments (name, sort_order, is_active)
select distinct trim(department), 100, true
from public.employees
where department is not null and trim(department) <> ''
on conflict (name) do nothing;

-- Liên kết department_id cho dữ liệu employees và attendance đã tồn tại
update public.employees e
set department_id = d.id
from public.departments d
where e.department_id is null
  and lower(trim(e.department)) = lower(trim(d.name));

update public.attendance a
set department_id = d.id
from public.departments d
where a.department_id is null
  and a.department is not null
  and lower(trim(a.department)) = lower(trim(d.name));
