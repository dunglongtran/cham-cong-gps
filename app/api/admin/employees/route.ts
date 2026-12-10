import { NextRequest, NextResponse } from "next/server";
import { verifyAdminPassword } from "@/lib/admin-auth";
import { EmployeeRecord, getSupabaseServerClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";

function normalizeText(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}

async function ensureDepartmentRecord(
  departmentName: string
): Promise<{ id: string | null; name: string }> {
  const supabase = getSupabaseServerClient();
  const cleaned = normalizeText(departmentName);

  const { data: existing } = await supabase
    .from("departments")
    .select("id, name")
    .ilike("name", cleaned)
    .maybeSingle();

  if (existing) {
    return { id: existing.id, name: existing.name };
  }

  const { data: created } = await supabase
    .from("departments")
    .insert({ name: cleaned, sort_order: 100, is_active: true })
    .select("id, name")
    .single();

  return created
    ? { id: created.id, name: created.name }
    : { id: null, name: cleaned };
}

export async function GET(request: NextRequest) {
  const authError = verifyAdminPassword(request);
  if (authError) return authError;

  try {
    const { searchParams } = new URL(request.url);
    const search = (searchParams.get("search") || "").trim();
    const department = (searchParams.get("department") || "ALL").trim();

    const supabase = getSupabaseServerClient();

    let query = supabase
      .from("employees")
      .select(
        "id, employee_code, full_name, full_name_normalized, department_id, department, is_active, created_at, updated_at"
      )
      .order("is_active", { ascending: false })
      .order("full_name", { ascending: true });

    if (search) {
      const escaped = search.replace(/[%_]/g, "\\$&");
      query = query.or(
        `full_name.ilike.%${escaped}%,employee_code.ilike.%${escaped}%,department.ilike.%${escaped}%`
      );
    }

    if (department && department !== "ALL") {
      query = query.eq("department", department);
    }

    const [empRes, deptRes] = await Promise.all([
      query,
      supabase
        .from("departments")
        .select("name")
        .order("sort_order", { ascending: true })
        .order("name", { ascending: true }),
    ]);

    if (empRes.error) {
      console.error("GET /api/admin/employees error:", empRes.error);
      return NextResponse.json(
        { error: "Không thể tải danh sách nhân viên." },
        { status: 500 }
      );
    }

    const employees = (empRes.data as EmployeeRecord[]) ?? [];
    const departments = (deptRes.data ?? []).map((d: { name: string }) => d.name);

    return NextResponse.json({
      data: employees,
      departments,
    });
  } catch (err) {
    console.error("GET /api/admin/employees unexpected error:", err);
    return NextResponse.json(
      { error: "Lỗi máy chủ khi tải danh sách nhân viên." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const authError = verifyAdminPassword(request);
  if (authError) return authError;

  try {
    const body = (await request.json()) as {
      employee_code?: unknown;
      full_name?: unknown;
      department?: unknown;
      sync_attendance?: unknown;
    };

    const fullName =
      typeof body.full_name === "string" ? normalizeText(body.full_name) : "";
    const departmentInput =
      typeof body.department === "string" ? normalizeText(body.department) : "";
    const employeeCode =
      typeof body.employee_code === "string" && body.employee_code.trim()
        ? normalizeText(body.employee_code)
        : null;

    if (fullName.length < 2) {
      return NextResponse.json(
        { error: "Họ tên nhân viên phải có ít nhất 2 ký tự." },
        { status: 400 }
      );
    }

    if (!departmentInput) {
      return NextResponse.json(
        { error: "Vui lòng chọn hoặc nhập phòng ban." },
        { status: 400 }
      );
    }

    const deptRecord = await ensureDepartmentRecord(departmentInput);
    const normalizedLowerName = fullName.toLowerCase();
    const supabase = getSupabaseServerClient();

    const { data: inserted, error } = await supabase
      .from("employees")
      .insert({
        employee_code: employeeCode,
        full_name: fullName,
        full_name_normalized: normalizedLowerName,
        department_id: deptRecord.id,
        department: deptRecord.name,
        is_active: true,
      })
      .select(
        "id, employee_code, full_name, full_name_normalized, department_id, department, is_active, created_at, updated_at"
      )
      .single();

    if (error) {
      console.error("POST /api/admin/employees error:", error);
      const isDuplicateCode =
        error.code === "23505" || /duplicate key/i.test(error.message);
      return NextResponse.json(
        {
          error: isDuplicateCode
            ? "Mã nhân viên đã tồn tại trong hệ thống."
            : "Không thể thêm nhân viên mới.",
        },
        { status: isDuplicateCode ? 409 : 500 }
      );
    }

    const employee = inserted as EmployeeRecord;

    if (body.sync_attendance === true) {
      await supabase
        .from("attendance")
        .update({
          employee_id: employee.id,
          employee_code: employee.employee_code,
          department_id: employee.department_id,
          department: employee.department,
        })
        .is("employee_id", null)
        .eq("employee_name_normalized", normalizedLowerName);
    }

    return NextResponse.json(
      {
        message: `Đã thêm nhân viên "${employee.full_name}" vào phòng "${employee.department}".`,
        data: employee,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/admin/employees unexpected error:", err);
    return NextResponse.json(
      { error: "Lỗi máy chủ khi thêm nhân viên." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  const authError = verifyAdminPassword(request);
  if (authError) return authError;

  try {
    const body = (await request.json()) as {
      id?: unknown;
      employee_code?: unknown;
      full_name?: unknown;
      department?: unknown;
      is_active?: unknown;
      sync_attendance?: unknown;
    };

    const id = typeof body.id === "string" ? body.id.trim() : "";
    if (!id) {
      return NextResponse.json(
        { error: "Thiếu mã ID nhân viên cần cập nhật." },
        { status: 400 }
      );
    }

    const updates: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };

    if (typeof body.full_name === "string") {
      const cleaned = normalizeText(body.full_name);
      if (cleaned.length < 2) {
        return NextResponse.json(
          { error: "Họ tên nhân viên phải có ít nhất 2 ký tự." },
          { status: 400 }
        );
      }
      updates.full_name = cleaned;
      updates.full_name_normalized = cleaned.toLowerCase();
    }

    if (body.employee_code !== undefined) {
      updates.employee_code =
        typeof body.employee_code === "string" && body.employee_code.trim()
          ? normalizeText(body.employee_code)
          : null;
    }

    if (typeof body.department === "string" && body.department.trim()) {
      const deptRecord = await ensureDepartmentRecord(body.department);
      updates.department_id = deptRecord.id;
      updates.department = deptRecord.name;
    }

    if (typeof body.is_active === "boolean") {
      updates.is_active = body.is_active;
    }

    const supabase = getSupabaseServerClient();

    const { data: updated, error } = await supabase
      .from("employees")
      .update(updates)
      .eq("id", id)
      .select(
        "id, employee_code, full_name, full_name_normalized, department_id, department, is_active, created_at, updated_at"
      )
      .single();

    if (error) {
      console.error("PATCH /api/admin/employees error:", error);
      const isDuplicateCode =
        error.code === "23505" || /duplicate key/i.test(error.message);
      return NextResponse.json(
        {
          error: isDuplicateCode
            ? "Mã nhân viên bị trùng với nhân viên khác."
            : "Không thể cập nhật thông tin nhân viên.",
        },
        { status: isDuplicateCode ? 409 : 500 }
      );
    }

    const employee = updated as EmployeeRecord;

    if (body.sync_attendance === true) {
      await supabase
        .from("attendance")
        .update({
          employee_code: employee.employee_code,
          employee_name: employee.full_name,
          employee_name_normalized: employee.full_name_normalized,
          department_id: employee.department_id,
          department: employee.department,
        })
        .eq("employee_id", employee.id);
    }

    return NextResponse.json({
      message: `Đã cập nhật nhân viên "${employee.full_name}".`,
      data: employee,
    });
  } catch (err) {
    console.error("PATCH /api/admin/employees unexpected error:", err);
    return NextResponse.json(
      { error: "Lỗi máy chủ khi cập nhật nhân viên." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const authError = verifyAdminPassword(request);
  if (authError) return authError;

  try {
    const { searchParams } = new URL(request.url);
    const id = (searchParams.get("id") || "").trim();

    if (!id) {
      return NextResponse.json(
        { error: "Thiếu ID nhân viên cần xóa." },
        { status: 400 }
      );
    }

    const supabase = getSupabaseServerClient();
    const { error } = await supabase.from("employees").delete().eq("id", id);

    if (error) {
      console.error("DELETE /api/admin/employees error:", error);
      return NextResponse.json(
        { error: "Không thể xóa nhân viên." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      message: "Đã xóa nhân viên khỏi danh sách.",
      deletedId: id,
    });
  } catch (err) {
    console.error("DELETE /api/admin/employees unexpected error:", err);
    return NextResponse.json(
      { error: "Lỗi máy chủ khi xóa nhân viên." },
      { status: 500 }
    );
  }
}
