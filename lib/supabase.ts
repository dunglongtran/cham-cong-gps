import { createClient, SupabaseClient } from "@supabase/supabase-js";

export type AttendanceAction = "CHECK_IN" | "CHECK_OUT";

export interface DepartmentRecord {
  id: string;
  name: string;
  sort_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface EmployeeRecord {
  id: string;
  employee_code: string | null;
  full_name: string;
  full_name_normalized: string;
  department_id: string | null;
  department: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface AttendanceRecord {
  id: string;
  employee_id: string | null;
  employee_code: string | null;
  employee_name: string;
  employee_name_normalized: string;
  department_id: string | null;
  department: string | null;
  action: AttendanceAction;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  distance_meters: number;
  server_time_iso: string;
  server_time_vn: string;
  user_agent: string | null;
  created_at: string;
}

let supabaseInstance: SupabaseClient | null = null;

export function getSupabaseServerClient(): SupabaseClient {
  if (supabaseInstance) {
    return supabaseInstance;
  }

  const supabaseUrl =
    process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) {
    throw new Error(
      "Thiếu biến môi trường Supabase (NEXT_PUBLIC_SUPABASE_URL và SUPABASE_SERVICE_ROLE_KEY hoặc NEXT_PUBLIC_SUPABASE_ANON_KEY)."
    );
  }

  supabaseInstance = createClient(supabaseUrl, supabaseKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  return supabaseInstance;
}
