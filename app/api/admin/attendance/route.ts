import { NextRequest, NextResponse } from "next/server";
import { verifyAdminPassword } from "@/lib/admin-auth";
import { AttendanceRecord, getSupabaseServerClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 200;
const BATCH_SIZE = 1000;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const ATTENDANCE_COLUMNS =
  "id, employee_id, employee_code, employee_name, employee_name_normalized, department_id, department, action, latitude, longitude, accuracy, distance_meters, server_time_iso, server_time_vn, user_agent, created_at";

export async function GET(request: NextRequest) {
  const authError = verifyAdminPassword(request);
  if (authError) return authError;

  try {
    const { searchParams } = new URL(request.url);
    const search = (searchParams.get("search") || "").trim();
    const action = (searchParams.get("action") || "ALL").toUpperCase();
    const department = (searchParams.get("department") || "ALL").trim();
    const from = (searchParams.get("from") || "").trim();
    const to = (searchParams.get("to") || "").trim();
    const fetchAll = searchParams.get("all") === "1" || searchParams.get("all") === "true";

    const rawPage = Number(searchParams.get("page") || 1);
    const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;

    const rawPageSize = Number(
      searchParams.get("pageSize") || searchParams.get("limit") || DEFAULT_PAGE_SIZE
    );
    const pageSize =
      Number.isFinite(rawPageSize) && rawPageSize > 0
        ? Math.min(Math.floor(rawPageSize), MAX_PAGE_SIZE)
        : DEFAULT_PAGE_SIZE;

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

    const buildFilteredQuery = (
      columns = ATTENDANCE_COLUMNS,
      options?: { count?: "exact" }
    ) => {
      let q = supabase
        .from("attendance")
        .select(columns, options)
        .order("created_at", { ascending: false });

      if (search) {
        const escapedSearch = search.replace(/[%_]/g, "\\$&");
        q = q.or(
          `employee_name.ilike.%${escapedSearch}%,employee_code.ilike.%${escapedSearch}%,department.ilike.%${escapedSearch}%`
        );
      }

      if (action === "CHECK_IN" || action === "CHECK_OUT") {
        q = q.eq("action", action);
      }

      if (department === "__UNASSIGNED__") {
        q = q.or("department.is.null,department.eq.");
      } else if (department && department !== "ALL") {
        q = q.eq("department", department);
      }

      if (from) {
        const fromIso = new Date(`${from}T00:00:00+07:00`).toISOString();
        q = q.gte("created_at", fromIso);
      }

      if (to) {
        const toIso = new Date(`${to}T23:59:59.999+07:00`).toISOString();
        q = q.lte("created_at", toIso);
      }

      return q;
    };

    const deptPromise = supabase
      .from("departments")
      .select("name")
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true });

    let records: AttendanceRecord[] = [];
    let totalCount = 0;
    let checkIns = 0;
    let checkOuts = 0;
    let uniqueEmployees = 0;
    let deptRes;

    if (fetchAll) {
      deptRes = await deptPromise;
      let offset = 0;
      while (true) {
        const { data: batch, error: batchError } = await buildFilteredQuery().range(
          offset,
          offset + BATCH_SIZE - 1
        );
        if (batchError) {
          console.error("Supabase Admin GET (all) error:", batchError);
          return NextResponse.json(
            { error: "Không thể truy vấn dữ liệu chấm công từ cơ sở dữ liệu." },
            { status: 500 }
          );
        }
        const rows = (batch as unknown as AttendanceRecord[]) ?? [];
        records.push(...rows);
        if (rows.length < BATCH_SIZE) break;
        offset += BATCH_SIZE;
      }
      totalCount = records.length;
      checkIns = records.filter((r) => r.action === "CHECK_IN").length;
      checkOuts = records.filter((r) => r.action === "CHECK_OUT").length;
      uniqueEmployees = new Set(records.map((r) => r.employee_name_normalized)).size;
    } else {
      const fromIdx = (page - 1) * pageSize;
      const toIdx = fromIdx + pageSize - 1;

      const [attRes, dRes] = await Promise.all([
        buildFilteredQuery(ATTENDANCE_COLUMNS, { count: "exact" }).range(
          fromIdx,
          toIdx
        ),
        deptPromise,
      ]);
      deptRes = dRes;

      if (attRes.error) {
        console.error("Supabase Admin GET error:", attRes.error);
        return NextResponse.json(
          { error: "Không thể truy vấn dữ liệu chấm công từ cơ sở dữ liệu." },
          { status: 500 }
        );
      }

      records = (attRes.data as unknown as AttendanceRecord[]) ?? [];
      totalCount = attRes.count ?? records.length;

      // Tính thống kê chính xác trên toàn bộ dữ liệu khớp bộ lọc
      const uniqueSet = new Set<string>();
      let summaryOffset = 0;
      while (true) {
        const { data: statBatch, error: statError } = await buildFilteredQuery(
          "action, employee_name_normalized"
        ).range(summaryOffset, summaryOffset + BATCH_SIZE - 1);

        if (statError) {
          console.error("Supabase Admin summary error:", statError);
          break;
        }
        const statRows =
          (statBatch as unknown as Array<{
            action: string;
            employee_name_normalized: string;
          }>) ?? [];
        for (const row of statRows) {
          if (row.action === "CHECK_IN") checkIns += 1;
          else if (row.action === "CHECK_OUT") checkOuts += 1;
          if (row.employee_name_normalized) {
            uniqueSet.add(row.employee_name_normalized);
          }
        }
        if (statRows.length < BATCH_SIZE) break;
        summaryOffset += BATCH_SIZE;
      }
      uniqueEmployees = uniqueSet.size;
    }

    const deptSet = new Set<string>(
      (deptRes.data ?? []).map((d: { name: string }) => d.name)
    );
    for (const r of records) {
      if (r.department && r.department.trim()) {
        deptSet.add(r.department.trim());
      }
    }

    return NextResponse.json({
      data: records,
      departments: Array.from(deptSet),
      summary: {
        total: totalCount,
        checkIns,
        checkOuts,
        uniqueEmployees,
      },
      pagination: {
        page: fetchAll ? 1 : page,
        pageSize: fetchAll ? totalCount : pageSize,
        total: totalCount,
        totalPages: fetchAll ? 1 : Math.max(1, Math.ceil(totalCount / pageSize)),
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
