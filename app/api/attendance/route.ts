import { NextRequest, NextResponse } from "next/server";
import {
  AttendanceAction,
  AttendanceRecord,
  getSupabaseServerClient,
} from "@/lib/supabase";

// Đảm bảo API luôn trả dữ liệu mới nhất, không bị Next.js cache
export const dynamic = "force-dynamic";

const DUPLICATE_WINDOW_MS = 2 * 60 * 1000; // 2 phút
const DEFAULT_MAX_DISTANCE_METERS = 150;
const EARTH_RADIUS_METERS = 6371000;

interface AttendanceRequestBody {
  employee_name?: unknown;
  action?: unknown;
  latitude?: unknown;
  longitude?: unknown;
  accuracy?: unknown;
}

function normalizeEmployeeName(rawName: string): string {
  return rawName.trim().replace(/\s+/g, " ");
}

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/**
 * Tính khoảng cách giữa 2 tọa độ GPS bằng công thức Haversine (đơn vị: mét)
 */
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

/**
 * Định dạng thời gian theo múi giờ Việt Nam (Asia/Ho_Chi_Minh)
 */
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

/**
 * GET /api/attendance - Lấy 50 bản ghi chấm công mới nhất
 */
export async function GET() {
  try {
    const supabase = getSupabaseServerClient();

    const { data, error } = await supabase
      .from("attendance")
      .select(
        "id, employee_name, employee_name_normalized, action, latitude, longitude, accuracy, distance_meters, server_time_iso, server_time_vn, user_agent, created_at"
      )
      .order("created_at", { ascending: false })
      .limit(50);

    if (error) {
      console.error("Supabase GET error:", error);
      return NextResponse.json(
        { error: "Không thể tải lịch sử chấm công từ cơ sở dữ liệu." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      data: (data as AttendanceRecord[]) ?? [],
    });
  } catch (err) {
    console.error("GET /api/attendance unexpected error:", err);
    return NextResponse.json(
      { error: "Lỗi cấu hình máy chủ khi tải lịch sử chấm công." },
      { status: 500 }
    );
  }
}

/**
 * POST /api/attendance - Ghi nhận chấm công mới
 */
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

    // 1. Kiểm tra và chuẩn hóa tên nhân viên
    if (typeof body.employee_name !== "string") {
      return NextResponse.json(
        { error: "Vui lòng nhập Họ tên hoặc Mã nhân viên." },
        { status: 400 }
      );
    }

    const cleanedName = normalizeEmployeeName(body.employee_name);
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

    // 2. Kiểm tra loại thao tác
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

    // 3. Kiểm tra tọa độ GPS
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

    // 4. Đọc cấu hình tọa độ văn phòng & tính khoảng cách (Geofencing)
    const officeLat = Number(process.env.OFFICE_LAT);
    const officeLng = Number(process.env.OFFICE_LNG);
    const configuredMaxDistance = Number(process.env.MAX_DISTANCE_METERS);
    const maxDistanceMeters =
      Number.isFinite(configuredMaxDistance) && configuredMaxDistance > 0
        ? configuredMaxDistance
        : DEFAULT_MAX_DISTANCE_METERS;

    if (!Number.isFinite(officeLat) || !Number.isFinite(officeLng)) {
      console.error(
        "Thiếu hoặc sai định dạng OFFICE_LAT / OFFICE_LNG trong .env"
      );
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

    // 5. Lấy thời gian chuẩn trực tiếp từ Server
    const serverNow = new Date();
    const serverTimeIso = serverNow.toISOString();
    const serverTimeVn = formatVietnamTime(serverNow);
    const normalizedLowerName = cleanedName.toLowerCase();

    const supabase = getSupabaseServerClient();

    // 6. Chống bấm đúp (Anti-duplicate trong vòng 2 phút gần nhất)
    const twoMinutesAgoIso = new Date(
      serverNow.getTime() - DUPLICATE_WINDOW_MS
    ).toISOString();

    const { data: recentDuplicates, error: duplicateCheckError } =
      await supabase
        .from("attendance")
        .select("id, created_at, server_time_vn")
        .eq("employee_name_normalized", normalizedLowerName)
        .eq("action", action)
        .gte("created_at", twoMinutesAgoIso)
        .order("created_at", { ascending: false })
        .limit(1);

    if (duplicateCheckError) {
      console.error(
        "Supabase anti-duplicate check error:",
        duplicateCheckError
      );
      return NextResponse.json(
        { error: "Không thể kiểm tra lịch sử chấm công gần nhất." },
        { status: 500 }
      );
    }

    if (recentDuplicates && recentDuplicates.length > 0) {
      const actionLabel = action === "CHECK_IN" ? "CHECK IN" : "CHECK OUT";
      return NextResponse.json(
        {
          error: `Bạn vừa thực hiện ${actionLabel} lúc ${recentDuplicates[0].server_time_vn}. Vui lòng đợi ít nhất 2 phút trước khi bấm lại.`,
        },
        { status: 429 }
      );
    }

    // 7. Lấy User-Agent từ header để đối chiếu thiết bị
    const userAgent = request.headers.get("user-agent") || "Unknown";

    // 8. Lưu bản ghi vào Supabase
    const { data: insertedRecord, error: insertError } = await supabase
      .from("attendance")
      .insert({
        employee_name: cleanedName,
        employee_name_normalized: normalizedLowerName,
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
        "id, employee_name, employee_name_normalized, action, latitude, longitude, accuracy, distance_meters, server_time_iso, server_time_vn, user_agent, created_at"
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
        message: `${action === "CHECK_IN" ? "Vào ca" : "Tan ca"} thành công lúc ${serverTimeVn} (cách văn phòng ${distanceMeters}m).`,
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
