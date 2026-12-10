import { NextRequest, NextResponse } from "next/server";
import { verifyAdminPassword } from "@/lib/admin-auth";
import { DepartmentRecord, getSupabaseServerClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";

function normalizeText(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}

/**
 * GET /api/admin/departments - Lấy toàn bộ danh sách phòng ban
 */
export async function GET(request: NextRequest) {
  const authError = verifyAdminPassword(request);
  if (authError) return authError;

  try {
    const supabase = getSupabaseServerClient();
    const { data, error } = await supabase
      .from("departments")
      .select("id, name, sort_order, is_active, created_at, updated_at")
      .order("is_active", { ascending: false })
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true });

    if (error) {
      console.error("GET /api/admin/departments error:", error);
      return NextResponse.json(
        { error: "Không thể tải danh sách phòng ban." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      data: (data as DepartmentRecord[]) ?? [],
    });
  } catch (err) {
    console.error("GET /api/admin/departments unexpected error:", err);
    return NextResponse.json(
      { error: "Lỗi máy chủ khi tải danh sách phòng ban." },
      { status: 500 }
    );
  }
}

/**
 * POST /api/admin/departments - Thêm phòng ban mới
 */
export async function POST(request: NextRequest) {
  const authError = verifyAdminPassword(request);
  if (authError) return authError;

  try {
    const body = (await request.json()) as {
      name?: unknown;
      sort_order?: unknown;
    };

    const name = typeof body.name === "string" ? normalizeText(body.name) : "";
    const sortOrder =
      typeof body.sort_order === "number" && Number.isFinite(body.sort_order)
        ? Math.round(body.sort_order)
        : 100;

    if (name.length < 2) {
      return NextResponse.json(
        { error: "Tên phòng ban phải có ít nhất 2 ký tự." },
        { status: 400 }
      );
    }

    const supabase = getSupabaseServerClient();
    const { data, error } = await supabase
      .from("departments")
      .insert({
        name,
        sort_order: sortOrder,
        is_active: true,
      })
      .select("id, name, sort_order, is_active, created_at, updated_at")
      .single();

    if (error) {
      console.error("POST /api/admin/departments error:", error);
      const isDuplicate =
        error.code === "23505" || /duplicate key/i.test(error.message);
      return NextResponse.json(
        {
          error: isDuplicate
            ? `Phòng ban "${name}" đã tồn tại.`
            : "Không thể thêm phòng ban mới.",
        },
        { status: isDuplicate ? 409 : 500 }
      );
    }

    const dept = data as DepartmentRecord;
    return NextResponse.json(
      {
        message: `Đã thêm phòng ban "${dept.name}".`,
        data: dept,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/admin/departments unexpected error:", err);
    return NextResponse.json(
      { error: "Lỗi máy chủ khi thêm phòng ban." },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/admin/departments - Sửa tên, thứ tự, trạng thái phòng ban
 */
export async function PATCH(request: NextRequest) {
  const authError = verifyAdminPassword(request);
  if (authError) return authError;

  try {
    const body = (await request.json()) as {
      id?: unknown;
      name?: unknown;
      sort_order?: unknown;
      is_active?: unknown;
      sync_attendance?: unknown;
    };

    const id = typeof body.id === "string" ? body.id.trim() : "";
    if (!id) {
      return NextResponse.json(
        { error: "Thiếu ID phòng ban cần cập nhật." },
        { status: 400 }
      );
    }

    const updates: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };

    let newName: string | null = null;
    if (typeof body.name === "string") {
      const cleaned = normalizeText(body.name);
      if (cleaned.length < 2) {
        return NextResponse.json(
          { error: "Tên phòng ban phải có ít nhất 2 ký tự." },
          { status: 400 }
        );
      }
      newName = cleaned;
      updates.name = cleaned;
    }

    if (typeof body.sort_order === "number" && Number.isFinite(body.sort_order)) {
      updates.sort_order = Math.round(body.sort_order);
    }

    if (typeof body.is_active === "boolean") {
      updates.is_active = body.is_active;
    }

    const supabase = getSupabaseServerClient();
    const { data, error } = await supabase
      .from("departments")
      .update(updates)
      .eq("id", id)
      .select("id, name, sort_order, is_active, created_at, updated_at")
      .single();

    if (error) {
      console.error("PATCH /api/admin/departments error:", error);
      const isDuplicate =
        error.code === "23505" || /duplicate key/i.test(error.message);
      return NextResponse.json(
        {
          error: isDuplicate
            ? "Tên phòng ban bị trùng với phòng ban khác."
            : "Không thể cập nhật phòng ban.",
        },
        { status: isDuplicate ? 409 : 500 }
      );
    }

    const dept = data as DepartmentRecord;

    // Nếu đổi tên phòng ban, tự động đồng bộ tên mới sang bảng employees (và attendance nếu được chọn)
    if (newName) {
      await supabase
        .from("employees")
        .update({ department: newName })
        .eq("department_id", dept.id);

      if (body.sync_attendance === true) {
        await supabase
          .from("attendance")
          .update({ department: newName })
          .eq("department_id", dept.id);
      }
    }

    return NextResponse.json({
      message: `Đã cập nhật phòng ban "${dept.name}".`,
      data: dept,
    });
  } catch (err) {
    console.error("PATCH /api/admin/departments unexpected error:", err);
    return NextResponse.json(
      { error: "Lỗi máy chủ khi cập nhật phòng ban." },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/admin/departments?id=<uuid> - Xóa phòng ban
 */
export async function DELETE(request: NextRequest) {
  const authError = verifyAdminPassword(request);
  if (authError) return authError;

  try {
    const { searchParams } = new URL(request.url);
    const id = (searchParams.get("id") || "").trim();

    if (!id) {
      return NextResponse.json(
        { error: "Thiếu ID phòng ban cần xóa." },
        { status: 400 }
      );
    }

    const supabase = getSupabaseServerClient();
    const { error } = await supabase.from("departments").delete().eq("id", id);

    if (error) {
      console.error("DELETE /api/admin/departments error:", error);
      return NextResponse.json(
        { error: "Không thể xóa phòng ban." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      message: "Đã xóa phòng ban.",
      deletedId: id,
    });
  } catch (err) {
    console.error("DELETE /api/admin/departments unexpected error:", err);
    return NextResponse.json(
      { error: "Lỗi máy chủ khi xóa phòng ban." },
      { status: 500 }
    );
  }
}
