import { NextRequest, NextResponse } from "next/server";
import { FALLBACK_DEPARTMENT } from "@/lib/departments";
import {
  AttendanceAction,
  AttendanceRecord,
  getSupabaseServerClient,
} from "@/lib/supabase";

export const dynamic = "force-dynamic";

const DUPLICATE_WINDOW_MS = 2 * 60 * 1000;
const DEFAULT_MAX_DISTANCE_METERS = 150;
const EARTH_RADIUS_METERS = 6371000;

interface AttendanceRequestBody {
  employee_id?: unknown;
  employee_code?: unknown;
  employee_name?: unknown;
  department?: unknown;
  action?: unknown;
  latitude?: unknown;
  longitude?: unknown;
  accuracy?: unknown;
}

function normalizeText(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

function calculateHaversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_METERS * c);
}

function formatVietnamTime(date: Date): string {
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour12: false,
  }).format(date);
}

export async function GET() {
  return NextResponse.json(
    {
      error:
        "Không hỗ trợ xem danh sách công khai. Vui lòng sử dụng trang quản trị /admin.",
    },
    { status: 403 }
  );
}

export async function POST(request: NextRequest) {
  try {
    let body: AttendanceRequestBody;
    try {
      body = (await request.json()) as AttendanceRequestBody;
    } catch {
      return NextResponse.json(
        { error: "Dữ liệu gửi lên không đúng định dạng JSON." },
        { status: 400 }
      );
    }

    const supabase = getSupabaseServerClient();

    if (typeof body.employee_id !== "string" || !body.employee_id.trim()) {
      return NextResponse.json(
        {
          error:
            "Vui lòng chọn nhân viên từ danh sách (chế độ tự nhập đã bị khóa).",
        },
        { status: 400 }
      );
    }

    const { data: matchedEmployee, error: empError } = await supabase
      .from("employees")
      .select("id, employee_code, full_name, department_id, department, is_active")
      .eq("id", body.employee_id.trim())
      .maybeSingle();

    if (empError) {
      console.error("Lookup employee error:", empError);
      return NextResponse.json(
        { error: "Không thể xác thực thông tin nhân viên trên máy chủ." },
        { status: 500 }
      );
    }

    if (!matchedEmployee || !matchedEmployee.is_active) {
      return NextResponse.json(
        {
          error:
            "Nhân viên không tồn tại hoặc đã ngừng hoạt động. Vui lòng chọn lại tên.",
        },
        { status: 400 }
      );
    }

    const submittedDepartment =
      typeof body.department === "string" ? normalizeText(body.department) : "";
    const employeeDepartment = normalizeText(matchedEmployee.department);

    if (
      submittedDepartment &&
      submittedDepartment.toLowerCase() !== employeeDepartment.toLowerCase()
    ) {
      return NextResponse.json(
        {
          error: `Nhân viên "${matchedEmployee.full_name}" thuộc phòng ban "${employeeDepartment}", không trùng khớp với phòng ban "${submittedDepartment}". Vui lòng kiểm tra và chọn lại.`,
        },
        { status: 400 }
      );
    }

    const submittedName =
      typeof body.employee_name === "string"
        ? normalizeText(body.employee_name)
        : "";
    const employeeFullName = normalizeText(matchedEmployee.full_name);

    if (
      submittedName &&
      submittedName.toLowerCase() !== employeeFullName.toLowerCase()
    ) {
      return NextResponse.json(
        {
          error:
            "Tên nhân viên không trùng khớp với danh sách. Vui lòng kiểm tra và chọn lại.",
        },
        { status: 400 }
      );
    }

    const resolvedEmployeeId: string = matchedEmployee.id;
    const resolvedEmployeeCode: string | null = matchedEmployee.employee_code;
    const cleanedName = employeeFullName;
    const resolvedDepartmentId: string | null = matchedEmployee.department_id ?? null;
    const resolvedDepartment = employeeDepartment || FALLBACK_DEPARTMENT;

    if (cleanedName.length < 2) {
      return NextResponse.json(
        { error: "Họ tên / Mã nhân viên phải có ít nhất 2 ký tự." },
        { status: 400 }
      );
    }

    if (cleanedName.length > 100) {
      return NextResponse.json(
        { error: "Họ tên / Mã nhân viên không được vượt quá 100 ký tự." },
        { status: 400 }
      );
    }

    if (body.action !== "CHECK_IN" && body.action !== "CHECK_OUT") {
      return NextResponse.json(
        {
          error:
            "Loại chấm công không hợp lệ (chỉ chấp nhận CHECK_IN hoặc CHECK_OUT).",
        },
        { status: 400 }
      );
    }
    const action: AttendanceAction = body.action;

    const latitude = Number(body.latitude);
    const longitude = Number(body.longitude);
    const rawAccuracy =
      body.accuracy !== undefined && body.accuracy !== null
        ? Number(body.accuracy)
        : null;

    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) {
      return NextResponse.json(
        { error: "Tọa độ GPS không hợp lệ. Vui lòng thử định vị lại." },
        { status: 400 }
      );
    }

    const accuracy =
      rawAccuracy !== null && Number.isFinite(rawAccuracy) && rawAccuracy >= 0
        ? Math.round(rawAccuracy)
        : null;

    const officeLat = Number(process.env.OFFICE_LAT);
    const officeLng = Number(process.env.OFFICE_LNG);
    const configuredMaxDistance = Number(process.env.MAX_DISTANCE_METERS);
    const maxDistanceMeters =
      Number.isFinite(configuredMaxDistance) && configuredMaxDistance > 0
        ? configuredMaxDistance
        : DEFAULT_MAX_DISTANCE_METERS;

    if (!Number.isFinite(officeLat) || !Number.isFinite(officeLng)) {
      console.error("Thiếu hoặc sai định dạng OFFICE_LAT / OFFICE_LNG trong .env");
      return NextResponse.json(
        {
          error:
            "Hệ thống chưa cấu hình tọa độ văn phòng. Vui lòng liên hệ quản trị viên.",
        },
        { status: 500 }
      );
    }

    const distanceMeters = calculateHaversineDistanceMeters(
      latitude,
      longitude,
      officeLat,
      officeLng
    );

    if (distanceMeters > maxDistanceMeters) {
      return NextResponse.json(
        {
          error: `Bạn đang đứng ngoài phạm vi văn phòng! Khoảng cách hiện tại là ${distanceMeters}m (tối đa cho phép ${maxDistanceMeters}m).`,
          distance_meters: distanceMeters,
          max_distance_meters: maxDistanceMeters,
        },
        { status: 403 }
      );
    }

    const serverNow = new Date();
    const serverTimeIso = serverNow.toISOString();
    const serverTimeVn = formatVietnamTime(serverNow);
    const normalizedLowerName = cleanedName.toLowerCase();

    const twoMinutesAgoIso = new Date(
      serverNow.getTime() - DUPLICATE_WINDOW_MS
    ).toISOString();

    const { data: recentDuplicates, error: duplicateCheckError } =
      await supabase
        .from("attendance")
        .select("id, created_at, server_time_vn")
        .eq("employee_id", resolvedEmployeeId)
        .eq("action", action)
        .gte("created_at", twoMinutesAgoIso)
        .order("created_at", { ascending: false })
        .limit(1);

    if (duplicateCheckError) {
      console.error("Supabase anti-duplicate check error:", duplicateCheckError);
      return NextResponse.json(
        { error: "Không thể kiểm tra lịch sử chấm công gần nhất." },
        { status: 500 }
      );
    }

    if (recentDuplicates && recentDuplicates.length > 0) {
      const actionLabel =
        action === "CHECK_IN" ? "Giờ Vào (CHECK IN)" : "Giờ Ra (CHECK OUT)";
      return NextResponse.json(
        {
          error: `Hệ thống đã ghi nhận lượt ${actionLabel} của bạn lúc ${recentDuplicates[0].server_time_vn}. Để tránh chấm trùng, vui lòng đợi 2 phút trước khi bấm lại.`,
        },
        { status: 429 }
      );
    }

    const userAgent = request.headers.get("user-agent") || "Unknown";

    const { data: insertedRecord, error: insertError } = await supabase
      .from("attendance")
      .insert({
        employee_id: resolvedEmployeeId,
        employee_code: resolvedEmployeeCode,
        employee_name: cleanedName,
        employee_name_normalized: normalizedLowerName,
        department_id: resolvedDepartmentId,
        department: resolvedDepartment,
        action,
        latitude,
        longitude,
        accuracy,
        distance_meters: distanceMeters,
        server_time_iso: serverTimeIso,
        server_time_vn: serverTimeVn,
        user_agent: userAgent,
        created_at: serverTimeIso,
      })
      .select(
        "id, employee_id, employee_code, employee_name, employee_name_normalized, department_id, department, action, latitude, longitude, accuracy, distance_meters, server_time_iso, server_time_vn, user_agent, created_at"
      )
      .single();

    if (insertError) {
      console.error("Supabase INSERT error:", insertError);
      return NextResponse.json(
        { error: "Không thể lưu dữ liệu chấm công. Vui lòng thử lại." },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        message: `Chấm ${action === "CHECK_IN" ? "Giờ Vào" : "Giờ Ra"} thành công lúc ${serverTimeVn} (cách văn phòng ${distanceMeters}m).`,
        data: insertedRecord as AttendanceRecord,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/attendance unexpected error:", err);
    return NextResponse.json(
      { error: "Đã xảy ra lỗi không mong muốn trên máy chủ." },
      { status: 500 }
    );
  }
}
