"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  LogIn,
  LogOut,
  MapPin,
  Search,
  Trash2,
  User,
  UserPlus,
  X,
} from "lucide-react";
import { DEFAULT_DEPARTMENTS, FALLBACK_DEPARTMENT } from "@/lib/departments";
import type { AttendanceAction, AttendanceRecord } from "@/lib/supabase";

const NAME_STORAGE_KEY = "attendance_employee_name";
const PROFILE_STORAGE_KEY = "attendance_employee_profile";
const HISTORY_STORAGE_KEY = "attendance_local_history";
const MAX_LOCAL_HISTORY = 20;

interface PublicEmployeeItem {
  id: string;
  employee_code: string | null;
  full_name: string;
  department: string;
}

interface StoredEmployeeProfile {
  employee_id: string | null;
  employee_code: string | null;
  employee_name: string;
  department: string;
  is_custom: boolean;
}

interface ClockDisplay {
  time: string;
  date: string;
}

interface FeedbackState {
  type: "success" | "error";
  message: string;
}

interface MismatchWarningState {
  action: AttendanceAction;
  selectedDepartment: string;
  enteredName: string;
  matchedEmployee: PublicEmployeeItem;
}

function normalizeCompare(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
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
  const [departments, setDepartments] = useState<string[]>(DEFAULT_DEPARTMENTS);
  const [employees, setEmployees] = useState<PublicEmployeeItem[]>([]);
  const [isLoadingDirectory, setIsLoadingDirectory] = useState<boolean>(true);

  const [selectedDepartment, setSelectedDepartment] = useState<string>("");
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string | null>(null);
  const [selectedEmployeeCode, setSelectedEmployeeCode] = useState<string | null>(null);
  const [employeeName, setEmployeeName] = useState<string>("");
  const [employeeSearch, setEmployeeSearch] = useState<string>("");
  const [isCustomEntry, setIsCustomEntry] = useState<boolean>(false);

  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [loadingMessage, setLoadingMessage] = useState<string>("");
  const [activeAction, setActiveAction] = useState<AttendanceAction | null>(null);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);
  const [mismatchWarning, setMismatchWarning] = useState<MismatchWarningState | null>(null);

  useEffect(() => {
    setClock(getVietnamClock());
    const timer = setInterval(() => setClock(getVietnamClock()), 1000);
    return () => clearInterval(timer);
  }, []);

  const persistProfile = (profile: StoredEmployeeProfile) => {
    try {
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
      localStorage.setItem(NAME_STORAGE_KEY, profile.employee_name);
    } catch {
      // Bỏ qua nếu không thể ghi localStorage
    }
  };

  useEffect(() => {
    let savedProfile: StoredEmployeeProfile | null = null;
    try {
      const rawProfile = localStorage.getItem(PROFILE_STORAGE_KEY);
      if (rawProfile) {
        savedProfile = JSON.parse(rawProfile) as StoredEmployeeProfile;
      } else {
        const legacyName = localStorage.getItem(NAME_STORAGE_KEY);
        if (legacyName) {
          savedProfile = {
            employee_id: null,
            employee_code: null,
            employee_name: legacyName,
            department: FALLBACK_DEPARTMENT,
            is_custom: true,
          };
        }
      }

      if (savedProfile) {
        setSelectedDepartment(savedProfile.department || FALLBACK_DEPARTMENT);
        setSelectedEmployeeId(savedProfile.employee_id ?? null);
        setSelectedEmployeeCode(savedProfile.employee_code ?? null);
        setEmployeeName(savedProfile.employee_name || "");
        setIsCustomEntry(Boolean(savedProfile.is_custom));
      }

      const savedHistory = localStorage.getItem(HISTORY_STORAGE_KEY);
      if (savedHistory) {
        const parsed = JSON.parse(savedHistory) as AttendanceRecord[];
        if (Array.isArray(parsed)) setRecords(parsed);
      }
    } catch {
      // Bỏ qua nếu trình duyệt chặn localStorage
    }

    const loadDirectory = async () => {
      setIsLoadingDirectory(true);
      try {
        const res = await fetch("/api/employees", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as {
          employees?: PublicEmployeeItem[];
          departments?: string[];
        };

        const loadedEmployees = data.employees ?? [];
        const loadedDepartments =
          data.departments && data.departments.length > 0
            ? data.departments
            : DEFAULT_DEPARTMENTS;

        setEmployees(loadedEmployees);
        setDepartments(loadedDepartments);

        if (savedProfile?.employee_id) {
          const fresh = loadedEmployees.find((e) => e.id === savedProfile?.employee_id);
          if (fresh) {
            setSelectedEmployeeId(fresh.id);
            setSelectedEmployeeCode(fresh.employee_code);
            setEmployeeName(fresh.full_name);
            setSelectedDepartment(fresh.department);
            setIsCustomEntry(false);
            persistProfile({
              employee_id: fresh.id,
              employee_code: fresh.employee_code,
              employee_name: fresh.full_name,
              department: fresh.department,
              is_custom: false,
            });
          } else {
            setSelectedEmployeeId(null);
            setIsCustomEntry(true);
          }
        } else if (!savedProfile && loadedEmployees.length === 0) {
          setIsCustomEntry(true);
        }
      } catch {
        // Fallback giữ danh sách phòng ban mặc định
      } finally {
        setIsLoadingDirectory(false);
      }
    };

    void loadDirectory();
  }, []);

  const filteredEmployees = useMemo(() => {
    const byDept = employees.filter((e) => e.department === selectedDepartment);
    const keyword = employeeSearch.trim().toLowerCase();
    if (!keyword) return byDept;
    return byDept.filter(
      (e) =>
        e.full_name.toLowerCase().includes(keyword) ||
        (e.employee_code && e.employee_code.toLowerCase().includes(keyword))
    );
  }, [employees, selectedDepartment, employeeSearch]);

  const hasEmployeesInDepartment = useMemo(
    () => employees.some((e) => e.department === selectedDepartment),
    [employees, selectedDepartment]
  );

  const handleDepartmentChange = (dept: string) => {
    setSelectedDepartment(dept);
    setEmployeeSearch("");
    setFeedback(null);

    if (!dept) {
      setSelectedEmployeeId(null);
      setSelectedEmployeeCode(null);
      setEmployeeName("");
      setIsCustomEntry(false);
      return;
    }

    const deptHasEmployees = employees.some((e) => e.department === dept);
    if (!deptHasEmployees) {
      setSelectedEmployeeId(null);
      setSelectedEmployeeCode(null);
      setIsCustomEntry(true);
      persistProfile({
        employee_id: null,
        employee_code: null,
        employee_name: employeeName,
        department: dept,
        is_custom: true,
      });
    } else {
      setSelectedEmployeeId(null);
      setSelectedEmployeeCode(null);
      setEmployeeName("");
      setIsCustomEntry(false);
      persistProfile({
        employee_id: null,
        employee_code: null,
        employee_name: "",
        department: dept,
        is_custom: false,
      });
    }
  };

  const handleSelectEmployee = (empId: string) => {
    const matched = employees.find((e) => e.id === empId);
    if (!matched) {
      setSelectedEmployeeId(null);
      setSelectedEmployeeCode(null);
      setEmployeeName("");
      return;
    }

    setSelectedEmployeeId(matched.id);
    setSelectedEmployeeCode(matched.employee_code);
    setEmployeeName(matched.full_name);
    setSelectedDepartment(matched.department);
    setIsCustomEntry(false);
    setFeedback(null);

    persistProfile({
      employee_id: matched.id,
      employee_code: matched.employee_code,
      employee_name: matched.full_name,
      department: matched.department,
      is_custom: false,
    });
  };

  const handleCustomNameChange = (value: string) => {
    setSelectedEmployeeId(null);
    setSelectedEmployeeCode(null);
    setEmployeeName(value);
    setIsCustomEntry(true);

    persistProfile({
      employee_id: null,
      employee_code: null,
      employee_name: value,
      department: selectedDepartment,
      is_custom: true,
    });
  };

  const toggleCustomMode = (custom: boolean) => {
    setSelectedEmployeeId(null);
    setSelectedEmployeeCode(null);
    setEmployeeName("");
    setIsCustomEntry(custom);
    persistProfile({
      employee_id: null,
      employee_code: null,
      employee_name: "",
      department: selectedDepartment,
      is_custom: custom,
    });
  };

  const saveRecordToLocalHistory = (newRecord: AttendanceRecord) => {
    setRecords((prev) => {
      const updated = [newRecord, ...prev.filter((item) => item.id !== newRecord.id)].slice(
        0,
        MAX_LOCAL_HISTORY
      );
      try {
        localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(updated));
      } catch {
        // Bỏ qua nếu bộ nhớ trình duyệt đầy
      }
      return updated;
    });
  };

  const handleClearLocalHistory = () => {
    setRecords([]);
    try {
      localStorage.removeItem(HISTORY_STORAGE_KEY);
    } catch {
      // Bỏ qua lỗi localStorage
    }
  };

  const getCurrentPositionAsync = (): Promise<GeolocationPosition> =>
    new Promise((resolve, reject) => {
      if (typeof window === "undefined" || !("geolocation" in navigator)) {
        reject(new Error("Trình duyệt hoặc thiết bị của bạn không hỗ trợ định vị GPS."));
        return;
      }
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 0,
      });
    });

  const submitAttendance = async (
    action: AttendanceAction,
    override?: {
      employeeId: string | null;
      employeeCode: string | null;
      employeeName: string;
      department: string;
      isCustom: boolean;
    }
  ) => {
    const targetEmployeeId = override ? override.employeeId : selectedEmployeeId;
    const targetEmployeeCode = override ? override.employeeCode : selectedEmployeeCode;
    const targetName = override ? override.employeeName : employeeName.trim().replace(/\s+/g, " ");
    const targetDepartment = override ? override.department : selectedDepartment;
    const targetIsCustom = override ? override.isCustom : isCustomEntry || !targetEmployeeId;

    setIsSubmitting(true);
    setActiveAction(action);
    setLoadingMessage("Đang lấy tọa độ GPS...");

    try {
      const position = await getCurrentPositionAsync();
      const { latitude, longitude, accuracy } = position.coords;

      setLoadingMessage("Đang xác thực vị trí và lưu chấm công...");
      const response = await fetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employee_id: targetEmployeeId,
          employee_code: targetEmployeeCode,
          employee_name: targetName,
          department: targetDepartment,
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

      persistProfile({
        employee_id: targetEmployeeId,
        employee_code: targetEmployeeCode,
        employee_name: targetName,
        department: targetDepartment,
        is_custom: targetIsCustom,
      });

      if (result.data) saveRecordToLocalHistory(result.data);
      setFeedback({ type: "success", message: result.message || "Chấm công thành công!" });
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
        setFeedback({ type: "error", message: err.message });
      } else {
        setFeedback({
          type: "error",
          message: "Không thể kết nối đến máy chủ. Vui lòng kiểm tra mạng và thử lại.",
        });
      }
    } finally {
      setIsSubmitting(false);
      setActiveAction(null);
      setLoadingMessage("");
    }
  };

  const handleAttendance = async (action: AttendanceAction) => {
    setFeedback(null);
    if (!selectedDepartment.trim()) {
      setFeedback({
        type: "error",
        message: "Vui lòng chọn Phòng ban / Bộ phận phù hợp trước khi chấm công.",
      });
      return;
    }

    const cleanedName = employeeName.trim().replace(/\s+/g, " ");
    if (cleanedName.length < 2) {
      setFeedback({
        type: "error",
        message: "Vui lòng chọn hoặc nhập Họ tên / Mã nhân viên (tối thiểu 2 ký tự) trước khi chấm công.",
      });
      return;
    }

    if (employees.length > 0) {
      const normDept = normalizeCompare(selectedDepartment);
      if (selectedEmployeeId) {
        const byId = employees.find((e) => e.id === selectedEmployeeId);
        if (byId && normalizeCompare(byId.department) !== normDept) {
          setMismatchWarning({
            action,
            selectedDepartment,
            enteredName: cleanedName,
            matchedEmployee: byId,
          });
          return;
        }
      } else {
        const normName = normalizeCompare(cleanedName);
        const nameMatches = employees.filter(
          (e) =>
            normalizeCompare(e.full_name) === normName ||
            (e.employee_code && normalizeCompare(e.employee_code) === normName)
        );
        if (
          nameMatches.length > 0 &&
          !nameMatches.some((e) => normalizeCompare(e.department) === normDept)
        ) {
          setMismatchWarning({
            action,
            selectedDepartment,
            enteredName: cleanedName,
            matchedEmployee: nameMatches[0],
          });
          return;
        }
      }
    }

    await submitAttendance(action);
  };

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900 pb-12">
      <div className="mx-auto max-w-md px-4 pt-5 space-y-5">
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

        <section className="rounded-2xl bg-white p-5 shadow-sm border border-slate-200 space-y-4">
          <div>
            <label htmlFor="department-select" className="block text-sm font-semibold text-slate-700 mb-1.5">
              Phòng ban / Bộ phận
            </label>
            <div className="relative">
              <Building2 className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
              <select
                id="department-select"
                value={selectedDepartment}
                onChange={(e) => handleDepartmentChange(e.target.value)}
                disabled={isSubmitting}
                className="w-full rounded-xl border border-slate-300 bg-slate-50 py-3.5 pl-11 pr-4 text-base text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 disabled:opacity-60"
              >
                <option value="">-- Chọn phòng ban / bộ phận --</option>
                {departments.map((dept) => (
                  <option key={dept} value={dept}>{dept}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor={!isCustomEntry && hasEmployeesInDepartment ? "employee-select" : "employee-name"}
                className="block text-sm font-semibold text-slate-700"
              >
                Họ tên / Mã nhân viên
              </label>
              {hasEmployeesInDepartment && (
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => toggleCustomMode(!isCustomEntry)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 hover:underline disabled:opacity-50"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  {isCustomEntry ? "Chọn từ danh sách" : "Chưa có tên? Tự nhập"}
                </button>
              )}
            </div>

            {!selectedDepartment ? (
              <div className="relative">
                <User className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                <select
                  id="employee-select"
                  value=""
                  disabled
                  className="w-full rounded-xl border border-slate-200 bg-slate-100 py-3.5 pl-11 pr-4 text-base text-slate-500 cursor-not-allowed"
                >
                  <option value="">-- Vui lòng chọn phòng ban trước --</option>
                </select>
              </div>
            ) : !isCustomEntry && hasEmployeesInDepartment ? (
              <div className="space-y-2">
                {employees.filter((e) => e.department === selectedDepartment).length > 8 && (
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={employeeSearch}
                      onChange={(e) => setEmployeeSearch(e.target.value)}
                      disabled={isSubmitting}
                      placeholder="Lọc nhanh theo tên hoặc mã NV..."
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:bg-white focus:outline-none"
                    />
                  </div>
                )}

                <div className="relative">
                  <User className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                  <select
                    id="employee-select"
                    value={selectedEmployeeId ?? ""}
                    onChange={(e) => handleSelectEmployee(e.target.value)}
                    disabled={isSubmitting || isLoadingDirectory}
                    className="w-full rounded-xl border border-slate-300 bg-slate-50 py-3.5 pl-11 pr-4 text-base text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 disabled:opacity-60"
                  >
                    <option value="">-- Chọn tên của bạn --</option>
                    {filteredEmployees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.employee_code ? `${emp.full_name} (${emp.employee_code})` : emp.full_name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ) : (
              <div className="relative">
                <User className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                <input
                  id="employee-name"
                  type="text"
                  value={employeeName}
                  onChange={(e) => handleCustomNameChange(e.target.value)}
                  disabled={isSubmitting}
                  placeholder="VD: Nguyễn Văn A"
                  autoComplete="name"
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 py-3.5 pl-11 pr-4 text-base text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 disabled:opacity-60"
                />
              </div>
            )}

            <p className="text-xs text-slate-500">
              {isLoadingDirectory
                ? "Đang đồng bộ danh sách nhân sự..."
                : "Thông tin của bạn được tự động lưu trên thiết bị cho các lần chấm công sau."}
            </p>
          </div>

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

          {isSubmitting && (
            <div role="status" className="flex items-center justify-center gap-2 rounded-xl bg-blue-50 border border-blue-200 px-4 py-3 text-sm font-medium text-blue-700">
              <Loader2 className="h-4 w-4 animate-spin shrink-0" />
              <span>{loadingMessage || "Đang xử lý..."}</span>
            </div>
          )}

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

        <section className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-base font-bold text-slate-800">
              Lịch sử chấm công trên thiết bị này
            </h2>
            {records.length > 0 && (
              <button
                type="button"
                onClick={handleClearLocalHistory}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-200/70 hover:text-slate-700"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Xóa hiển thị
              </button>
            )}
          </div>

          {records.length === 0 ? (
            <div className="rounded-2xl bg-white p-6 text-center text-sm text-slate-500 border border-slate-200">
              Chưa có lượt chấm công nào được lưu trên thiết bị này.
            </div>
          ) : (
            <ul className="space-y-2.5">
              {records.map((record) => {
                const isCheckIn = record.action === "CHECK_IN";
                const mapsUrl = `https://www.google.com/maps?q=${record.latitude},${record.longitude}`;

                return (
                  <li key={record.id} className="rounded-2xl bg-white p-4 shadow-sm border border-slate-200">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">
                          {record.employee_name}
                          {record.employee_code ? ` (${record.employee_code})` : ""}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-500">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5 shrink-0" />
                            {record.server_time_vn}
                          </span>
                          {record.department && (
                            <span className="inline-flex items-center gap-1">
                              <Building2 className="h-3.5 w-3.5 shrink-0" />
                              {record.department}
                            </span>
                          )}
                        </div>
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
                          <strong>{record.accuracy !== null ? `±${record.accuracy}m` : "N/A"}</strong>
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

      {mismatchWarning && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="mismatch-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl border border-slate-200 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-600">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <h3 id="mismatch-dialog-title" className="text-base font-bold text-slate-900">
                  Phòng ban chưa trùng khớp
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setMismatchWarning(null)}
                aria-label="Đóng cảnh báo"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-sm text-slate-600 leading-relaxed">
              Nhân viên <strong className="text-slate-900">{mismatchWarning.matchedEmployee.full_name}</strong> hiện thuộc <strong className="text-emerald-700">{mismatchWarning.matchedEmployee.department}</strong>, không trùng khớp với phòng ban bạn đang chọn (<strong className="text-amber-700">{mismatchWarning.selectedDepartment}</strong>).
            </p>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  const matched = mismatchWarning.matchedEmployee;
                  const targetAction = mismatchWarning.action;
                  setSelectedDepartment(matched.department);
                  setSelectedEmployeeId(matched.id);
                  setSelectedEmployeeCode(matched.employee_code);
                  setEmployeeName(matched.full_name);
                  setIsCustomEntry(false);
                  setMismatchWarning(null);
                  void submitAttendance(targetAction, {
                    employeeId: matched.id,
                    employeeCode: matched.employee_code,
                    employeeName: matched.full_name,
                    department: matched.department,
                    isCustom: false,
                  });
                }}
                className="w-full rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white hover:bg-slate-800"
              >
                Đổi sang {mismatchWarning.matchedEmployee.department} & {mismatchWarning.action === "CHECK_IN" ? "CHECK IN" : "CHECK OUT"}
              </button>

              <button
                type="button"
                onClick={() => setMismatchWarning(null)}
                className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Đóng, để tôi chọn lại
              </button>

              {!selectedEmployeeId && (
                <button
                  type="button"
                  onClick={() => {
                    const targetAction = mismatchWarning.action;
                    setMismatchWarning(null);
                    void submitAttendance(targetAction);
                  }}
                  className="w-full pt-1 text-center text-xs font-medium text-slate-500 hover:text-slate-700 hover:underline"
                >
                  Trùng tên người khác? Vẫn tiếp tục với phòng {mismatchWarning.selectedDepartment}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
