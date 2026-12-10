export const FALLBACK_DEPARTMENT = "Thử việc / CTV / Khác";

/**
 * Danh sách fallback tối thiểu khi chưa tải được từ bảng `public.departments`.
 * Danh sách phòng ban chính thức được quản lý động trong bảng `departments` trên Supabase.
 */
export const DEFAULT_DEPARTMENTS: string[] = [FALLBACK_DEPARTMENT];
