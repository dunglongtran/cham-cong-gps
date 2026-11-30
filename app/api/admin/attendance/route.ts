import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { AttendanceRecord, getSupabaseServerClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const MAX_LIMIT = 1000;
const DEFAULT_LIMIT = 500;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function verifyAdminPassword(request: NextRequest): NextResponse | null {
  const expectedPassword = process.env.ADMIN_PASSWORD;

  if (!expectedPassword) {
    return NextResponse.json(
      {
        error:
          "Hệ thống chưa cấu hình biến môi trường ADMIN_PASSWORD trên máy chủ.",
      },
      { status: 500 }
    );
  }

  const providedPassword = request.headers.get("x-admin-password") || "";
  if (!providedPassword) {
    return NextResponse.json(
      { error: "Vui lòng nhập mật khẩu quản trị." },
      { status: 401 }
    );
  }

  const expectedHash = crypto
    .createHash("sha256")
    .update(expectedPassword)
    .digest();
  const providedHash = crypto
    .createHash("sha256")
    .update(providedPassword)
    .digest();

  if (!crypto.timingSafeEqual(expectedHash, providedHash)) {
    return NextResponse.json(
      { error: "Mật khẩu quản trị không đúng." },
      { status: 401 }
    );
  }

  return null;
}

/**
 * GET /api/admin/attendance - Lọc và thống kê dữ liệu chấm công cho Admin
 */
export async function GET(request: NextRequest) {
  const authError = verifyAdminPassword(request);
  if (authError) return authError;

  try {
    const { searchParams } = new URL(request.url);
    const search = (searchParams.get("search") || "").trim();
    const action = (searchParams.get("action") || "ALL").toUpperCase();
    const from = (searchParams.get("from") || "").trim();
    const to = (searchParams.get("to") || "").trim();
    const rawLimit = Number(searchParams.get("limit") || DEFAULT_LIMIT);
    const limit =
      Number.isFinite(rawLimit) && rawLimit > 0
        ? Math.min(Math.floor(rawLimit), MAX_LIMIT)
        : DEFAULT_LIMIT;

    if (from && !DATE_PATTERN.test(from)) {
      return NextResponse.json(
        { error: "Định dạng ngày bắt đầu không hợp lệ (YYYY-MM-DD)." },
        { status: 400 }
      );
    }

    if (to && !DATE_PATTERN.test(to)) {
      return NextResponse.json(
        { error: "Định dạng ngày kết thúc không hợp lệ (YYYY-MM-DD)." },
        { status: 400 }
      );
    }

    const supabase = getSupabaseServerClient();

    let query = supabase
      .from("attendance")
      .select(
        "id, employee_name, employee_name_normalized, action, latitude, longitude, accuracy, distance_meters, server_time_iso, server_time_vn, user_agent, created_at"
      )
      .order("created_at", { ascending: false })
      .limit(limit);

    if (search) {
      const escapedSearch = search.replace(/[%_]/g, "\\$&");
      query = query.ilike("employee_name", `%${escapedSearch}%`);
    }

    if (action === "CHECK_IN" || action === "CHECK_OUT") {
      query = query.eq("action", action);
    }

    if (from) {
      const fromIso = new Date(`${from}T00:00:00+07:00`).toISOString();
      query = query.gte("created_at", fromIso);
    }

    if (to) {
      const toIso = new Date(`${to}T23:59:59.999+07:00`).toISOString();
      query = query.lte("created_at", toIso);
    }

    const { data, error } = await query;

    if (error) {
      console.error("Supabase Admin GET error:", error);
      return NextResponse.json(
        { error: "Không thể truy vấn dữ liệu chấm công từ cơ sở dữ liệu." },
        { status: 500 }
      );
    }

    const records = (data as AttendanceRecord[]) ?? [];
    const checkIns = records.filter((r) => r.action === "CHECK_IN").length;
    const checkOuts = records.filter((r) => r.action === "CHECK_OUT").length;
    const uniqueEmployees = new Set(
      records.map((r) => r.employee_name_normalized)
    ).size;

    return NextResponse.json({
      data: records,
      summary: {
        total: records.length,
        checkIns,
        checkOuts,
        uniqueEmployees,
      },
    });
  } catch (err) {
    console.error("GET /api/admin/attendance unexpected error:", err);
    return NextResponse.json(
      { error: "Lỗi máy chủ khi tải dữ liệu quản trị." },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/admin/attendance?id=<uuid> - Xóa bản ghi chấm công nhầm
 */
export async function DELETE(request: NextRequest) {
  const authError = verifyAdminPassword(request);
  if (authError) return authError;

  try {
    const { searchParams } = new URL(request.url);
    const id = (searchParams.get("id") || "").trim();

    if (!id) {
      return NextResponse.json(
        { error: "Thiếu mã bản ghi cần xóa." },
        { status: 400 }
      );
    }

    const supabase = getSupabaseServerClient();

    const { error } = await supabase.from("attendance").delete().eq("id", id);

    if (error) {
      console.error("Supabase Admin DELETE error:", error);
      return NextResponse.json(
        {
          error:
            "Không thể xóa bản ghi. Hãy đảm bảo máy chủ đang dùng SUPABASE_SERVICE_ROLE_KEY.",
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      message: "Đã xóa bản ghi chấm công.",
      deletedId: id,
    });
  } catch (err) {
    console.error("DELETE /api/admin/attendance unexpected error:", err);
    return NextResponse.json(
      { error: "Lỗi máy chủ khi xóa bản ghi." },
      { status: 500 }
    );
  }
}
