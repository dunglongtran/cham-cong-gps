import { NextResponse } from "next/server";
import { FALLBACK_DEPARTMENT } from "@/lib/departments";
import { getSupabaseServerClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export interface PublicEmployeeItem {
  id: string;
  employee_code: string | null;
  full_name: string;
  department_id: string | null;
  department: string;
}

/**
 * GET /api/employees - Lấy danh sách phòng ban (từ bảng departments) và nhân viên đang hoạt động
 */
export async function GET() {
  try {
    const supabase = getSupabaseServerClient();

    const [deptRes, empRes] = await Promise.all([
      supabase
        .from("departments")
        .select("id, name, sort_order")
        .eq("is_active", true)
        .order("sort_order", { ascending: true })
        .order("name", { ascending: true }),
      supabase
        .from("employees")
        .select("id, employee_code, full_name, department_id, department")
        .eq("is_active", true)
        .order("full_name", { ascending: true }),
    ]);

    const deptNames = (deptRes.data ?? [])
      .map((d: { name: string }) => d.name.trim())
      .filter((name: string) => {
        if (!name) return false;
        const lower = name.toLowerCase();
        return (
          lower !== FALLBACK_DEPARTMENT.toLowerCase() &&
          lower !== "thử việc" &&
          lower !== "khác" &&
          !lower.includes("thử việc")
        );
      });

    const employees = !empRes.error
      ? ((empRes.data as PublicEmployeeItem[]) ?? [])
      : [];

    return NextResponse.json({
      employees,
      departments: deptNames,
    });
  } catch (err) {
    console.error("GET /api/employees unexpected error:", err);
    return NextResponse.json({
      employees: [] as PublicEmployeeItem[],
      departments: [] as string[],
    });
  }
}
