"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  LogIn,
  LogOut,
  MapPin,
  RefreshCw,
  User,
} from "lucide-react";
import type { AttendanceAction, AttendanceRecord } from "@/lib/supabase";

const STORAGE_KEY = "attendance_employee_name";

interface ClockDisplay {
  time: string;
  date: string;
}

interface FeedbackState {
  type: "success" | "error";
  message: string;
}

function getVietnamClock(): ClockDisplay {
  const now = new Date();
  const time = new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(now);

  const date = new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(now);

  return { time, date };
}

function getGeolocationErrorMessage(error: GeolocationPositionError): string {
  switch (error.code) {
    case error.PERMISSION_DENIED:
      return "Bạn đã từ chối quyền truy cập vị trí GPS. Hãy vào Cài đặt trình duyệt để cho phép định vị rồi thử lại.";
    case error.POSITION_UNAVAILABLE:
      return "Không thể xác định tọa độ GPS. Vui lòng bật Dịch vụ định vị (Location) trên điện thoại và thử lại.";
    case error.TIMEOUT:
      return "Quá thời gian chờ lấy tọa độ GPS (15 giây). Vui lòng di chuyển ra nơi thoáng sóng hơn và thử lại.";
    default:
      return "Không thể lấy vị trí GPS do lỗi không xác định. Vui lòng thử lại.";
  }
}

export default function AttendancePage() {
  const [clock, setClock] = useState<ClockDisplay | null>(null);
  const [employeeName, setEmployeeName] = useState<string>("");
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState<boolean>(true);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [loadingMessage, setLoadingMessage] = useState<string>("");
  const [activeAction, setActiveAction] = useState<AttendanceAction | null>(
    null
  );
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);

  // Cập nhật đồng hồ thời gian thực theo múi giờ Việt Nam mỗi giây
  useEffect(() => {
    setClock(getVietnamClock());
    const timer = setInterval(() => {
      setClock(getVietnamClock());
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  // Tự động đọc tên nhân viên đã lưu từ localStorage khi mở trang
  useEffect(() => {
    try {
      const savedName = localStorage.getItem(STORAGE_KEY);
      if (savedName) {
        setEmployeeName(savedName);
      }
    } catch {
      // Bỏ qua nếu trình duyệt chặn truy cập localStorage
    }
  }, []);

  // Tải danh sách 50 bản ghi chấm công gần nhất
  const fetchHistory = useCallback(async () => {
    setIsLoadingHistory(true);
    try {
      const response = await fetch("/api/attendance", {
        method: "GET",
        cache: "no-store",
      });
      const result = (await response.json()) as {
        data?: AttendanceRecord[];
        error?: string;
      };

      if (!response.ok) {
        throw new Error(result.error || "Không thể tải lịch sử chấm công.");
      }

      setRecords(result.data ?? []);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Lỗi kết nối khi tải lịch sử chấm công.";
      setFeedback({ type: "error", message });
    } finally {
      setIsLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    void fetchHistory();
  }, [fetchHistory]);

  // Lưu tên ngay lập tức vào localStorage khi người dùng nhập
  const handleNameChange = (value: string) => {
    setEmployeeName(value);
    try {
      localStorage.setItem(STORAGE_KEY, value);
    } catch {
      // Bỏ qua nếu không thể ghi localStorage
    }
  };

  const getCurrentPositionAsync = (): Promise<GeolocationPosition> => {
    return new Promise((resolve, reject) => {
      if (typeof window === "undefined" || !("geolocation" in navigator)) {
        reject(
          new Error(
            "Trình duyệt hoặc thiết bị của bạn không hỗ trợ định vị GPS."
          )
        );
        return;
      }

      navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 0,
      });
    });
  };

  const handleAttendance = async (action: AttendanceAction) => {
    setFeedback(null);

    const cleanedName = employeeName.trim().replace(/\s+/g, " ");
    if (cleanedName.length < 2) {
      setFeedback({
        type: "error",
        message:
          "Vui lòng nhập Họ tên hoặc Mã nhân viên (tối thiểu 2 ký tự) trước khi chấm công.",
      });
      return;
    }

    setIsSubmitting(true);
    setActiveAction(action);
    setLoadingMessage("Đang lấy tọa độ GPS...");

    try {
      const position = await getCurrentPositionAsync();
      const { latitude, longitude, accuracy } = position.coords;

      setLoadingMessage("Đang xác thực vị trí và lưu chấm công...");

      const response = await fetch("/api/attendance", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          employee_name: cleanedName,
          action,
          latitude,
          longitude,
          accuracy,
        }),
      });

      const result = (await response.json()) as {
        message?: string;
        error?: string;
        data?: AttendanceRecord;
      };

      if (!response.ok) {
        setFeedback({
          type: "error",
          message: result.error || "Chấm công thất bại. Vui lòng thử lại.",
        });
        return;
      }

      // Chuẩn hóa lại tên hiển thị trong ô nhập & localStorage sau khi thành công
      handleNameChange(cleanedName);

      setFeedback({
        type: "success",
        message: result.message || "Chấm công thành công!",
      });

      await fetchHistory();
    } catch (err) {
      if (
        typeof err === "object" &&
        err !== null &&
        "code" in err &&
        typeof (err as GeolocationPositionError).code === "number"
      ) {
        setFeedback({
          type: "error",
          message: getGeolocationErrorMessage(err as GeolocationPositionError),
        });
      } else if (err instanceof Error) {
        setFeedback({
          type: "error",
          message: err.message,
        });
      } else {
        setFeedback({
          type: "error",
          message:
            "Không thể kết nối đến máy chủ. Vui lòng kiểm tra mạng và thử lại.",
        });
      }
    } finally {
      setIsSubmitting(false);
      setActiveAction(null);
      setLoadingMessage("");
    }
  };

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900 pb-12">
      <div className="mx-auto max-w-md px-4 pt-5 space-y-5">
        {/* Header & Đồng hồ thời gian thực */}
        <section className="rounded-2xl bg-slate-900 text-white p-5 shadow-md">
          <div className="flex items-center justify-between text-xs text-slate-300 mb-2">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <Clock className="h-4 w-4 text-emerald-400" />
              Chấm Công GPS
            </span>
            <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-[11px]">
              GMT+7 • Việt Nam
            </span>
          </div>

          <div className="text-center py-2">
            <div className="font-mono text-4xl font-bold tracking-wider tabular-nums">
              {clock ? clock.time : "--:--:--"}
            </div>
            <p className="mt-1 text-sm text-slate-300 capitalize">
              {clock ? clock.date : "Đang đồng bộ thời gian..."}
            </p>
          </div>
        </section>

        {/* Form nhập tên và 2 nút chấm công */}
        <section className="rounded-2xl bg-white p-5 shadow-sm border border-slate-200 space-y-4">
          <div>
            <label
              htmlFor="employee-name"
              className="block text-sm font-semibold text-slate-700 mb-1.5"
            >
              Họ tên / Mã nhân viên
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
              <input
                id="employee-name"
                type="text"
                value={employeeName}
                onChange={(e) => handleNameChange(e.target.value)}
                disabled={isSubmitting}
                placeholder="VD: Nguyễn Văn A - NV01"
                autoComplete="name"
                className="w-full rounded-xl border border-slate-300 bg-slate-50 py-3.5 pl-11 pr-4 text-base text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 disabled:opacity-60"
              />
            </div>
            <p className="mt-1.5 text-xs text-slate-500">
              Tên của bạn sẽ được tự động lưu trên thiết bị cho các lần chấm
              công sau.
            </p>
          </div>

          {/* Hai nút bấm lớn tối ưu cho ngón tay trên điện thoại */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => void handleAttendance("CHECK_IN")}
              className="flex min-h-[64px] w-full items-center justify-center gap-2.5 rounded-xl bg-emerald-600 px-4 py-4 text-base font-bold text-white shadow-sm transition active:scale-[0.98] hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting && activeAction === "CHECK_IN" ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <LogIn className="h-5 w-5" />
              )}
              <span>CHECK IN (Vào ca)</span>
            </button>

            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => void handleAttendance("CHECK_OUT")}
              className="flex min-h-[64px] w-full items-center justify-center gap-2.5 rounded-xl bg-orange-500 px-4 py-4 text-base font-bold text-white shadow-sm transition active:scale-[0.98] hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting && activeAction === "CHECK_OUT" ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <LogOut className="h-5 w-5" />
              )}
              <span>CHECK OUT (Tan ca)</span>
            </button>
          </div>

          {/* Trạng thái loading rõ ràng */}
          {isSubmitting && (
            <div
              role="status"
              className="flex items-center justify-center gap-2 rounded-xl bg-blue-50 border border-blue-200 px-4 py-3 text-sm font-medium text-blue-700"
            >
              <Loader2 className="h-4 w-4 animate-spin shrink-0" />
              <span>{loadingMessage || "Đang xử lý..."}</span>
            </div>
          )}

          {/* Thông báo kết quả / lỗi */}
          {feedback && !isSubmitting && (
            <div
              role="alert"
              className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm ${
                feedback.type === "success"
                  ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                  : "bg-red-50 border-red-200 text-red-800"
              }`}
            >
              {feedback.type === "success" ? (
                <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 mt-0.5" />
              ) : (
                <AlertCircle className="h-5 w-5 shrink-0 text-red-600 mt-0.5" />
              )}
              <span className="leading-relaxed">{feedback.message}</span>
            </div>
          )}
        </section>

        {/* Danh sách lịch sử chấm công gần đây */}
        <section className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-base font-bold text-slate-800">
              Lịch sử chấm công gần đây
            </h2>
            <button
              type="button"
              onClick={() => void fetchHistory()}
              disabled={isLoadingHistory}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-200/70 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${
                  isLoadingHistory ? "animate-spin" : ""
                }`}
              />
              Làm mới
            </button>
          </div>

          {isLoadingHistory && records.length === 0 ? (
            <div className="rounded-2xl bg-white p-6 text-center text-sm text-slate-500 border border-slate-200">
              <Loader2 className="mx-auto h-5 w-5 animate-spin text-slate-400 mb-2" />
              Đang tải dữ liệu...
            </div>
          ) : records.length === 0 ? (
            <div className="rounded-2xl bg-white p-6 text-center text-sm text-slate-500 border border-slate-200">
              Chưa có lượt chấm công nào được ghi nhận.
            </div>
          ) : (
            <ul className="space-y-2.5">
              {records.map((record) => {
                const isCheckIn = record.action === "CHECK_IN";
                const mapsUrl = `https://www.google.com/maps?q=${record.latitude},${record.longitude}`;

                return (
                  <li
                    key={record.id}
                    className="rounded-2xl bg-white p-4 shadow-sm border border-slate-200"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">
                          {record.employee_name}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500 flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 shrink-0" />
                          <span>{record.server_time_vn}</span>
                        </p>
                      </div>

                      <span
                        className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${
                          isCheckIn
                            ? "bg-emerald-100 text-emerald-700"
                            : "bg-orange-100 text-orange-700"
                        }`}
                      >
                        {record.action}
                      </span>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs text-slate-600">
                      <div className="flex items-center gap-3">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5 text-slate-400" />
                          Cách VP: <strong>{record.distance_meters}m</strong>
                        </span>
                        <span>
                          Sai số:{" "}
                          <strong>
                            {record.accuracy !== null
                              ? `±${record.accuracy}m`
                              : "N/A"}
                          </strong>
                        </span>
                      </div>

                      <a
                        href={mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:text-blue-700 hover:underline"
                      >
                        Xem bản đồ
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}
