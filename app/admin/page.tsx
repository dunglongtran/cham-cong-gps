"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Download,
  ExternalLink,
  Filter,
  Loader2,
  Lock,
  LogOut,
  MapPin,
  RefreshCw,
  Search,
  ShieldCheck,
  Smartphone,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import AdminDepartmentsTab from "@/components/AdminDepartmentsTab";
import AdminEmployeesTab from "@/components/AdminEmployeesTab";
import { DEFAULT_DEPARTMENTS, FALLBACK_DEPARTMENT } from "@/lib/departments";
import type { AttendanceRecord, DepartmentRecord, EmployeeRecord } from "@/lib/supabase";

const ADMIN_SESSION_KEY = "attendance_admin_password";
type AdminTab = "attendance" | "employees" | "departments";

interface AdminSummary {
  total: number;
  checkIns: number;
  checkOuts: number;
  uniqueEmployees: number;
}

function getVietnamDateString(offsetDays = 0): string {
  const date = new Date(Date.now() + offsetDays * 24 * 60 * 60 * 1000);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function getVietnamMonthStartString(): string {
  return `${getVietnamDateString(0).slice(0, 7)}-01`;
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const text = value === null || value === undefined ? "" : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function summarizeDevice(userAgent: string | null): string {
  if (!userAgent) return "Không rõ";
  if (/iPhone/i.test(userAgent)) return "iPhone (iOS)";
  if (/iPad/i.test(userAgent)) return "iPad (iPadOS)";
  if (/Android/i.test(userAgent)) return "Android";
  if (/Macintosh|Mac OS/i.test(userAgent)) return "macOS";
  if (/Windows/i.test(userAgent)) return "Windows";
  return userAgent.slice(0, 32);
}

export default function AdminPage() {
  const [passwordInput, setPasswordInput] = useState<string>("");
  const [adminPassword, setAdminPassword] = useState<string>("");
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string>("");
  const [isLoggingIn, setIsLoggingIn] = useState<boolean>(false);

  const [activeTab, setActiveTab] = useState<AdminTab>("attendance");
  const [departments, setDepartments] = useState<string[]>(DEFAULT_DEPARTMENTS);

  const [search, setSearch] = useState<string>("");
  const [actionFilter, setActionFilter] = useState<string>("ALL");
  const [departmentFilter, setDepartmentFilter] = useState<string>("ALL");
  const [fromDate, setFromDate] = useState<string>(() => getVietnamDateString(-6));
  const [toDate, setToDate] = useState<string>(() => getVietnamDateString(0));

  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [summary, setSummary] = useState<AdminSummary>({
    total: 0,
    checkIns: 0,
    checkOuts: 0,
    uniqueEmployees: 0,
  });
  const [page, setPage] = useState<number>(1);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [totalRecords, setTotalRecords] = useState<number>(0);
  const PAGE_SIZE = 50;
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [promotingId, setPromotingId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string>("");
  const [successMessage, setSuccessMessage] = useState<string>("");

  const [employees, setEmployees] = useState<EmployeeRecord[]>([]);
  const [empSearch, setEmpSearch] = useState<string>("");
  const [empDeptFilter, setEmpDeptFilter] = useState<string>("ALL");
  const [isLoadingEmployees, setIsLoadingEmployees] = useState<boolean>(false);

  const [departmentRecords, setDepartmentRecords] = useState<DepartmentRecord[]>([]);
  const [isLoadingDepartments, setIsLoadingDepartments] = useState<boolean>(false);

  const handleUnauthorized = useCallback((message?: string) => {
    setIsAuthenticated(false);
    setAdminPassword("");
    try {
      sessionStorage.removeItem(ADMIN_SESSION_KEY);
    } catch {
      // Bỏ qua lỗi sessionStorage
    }
    setAuthError(message || "Mật khẩu quản trị không đúng.");
  }, []);

  const fetchAdminData = useCallback(
    async (
      password: string,
      filters?: {
        search?: string;
        action?: string;
        department?: string;
        from?: string;
        to?: string;
        page?: number;
      }
    ): Promise<boolean> => {
      setIsLoading(true);
      setErrorMessage("");

      try {
        const params = new URLSearchParams();
        const qSearch = filters?.search ?? search;
        const qAction = filters?.action ?? actionFilter;
        const qDept = filters?.department ?? departmentFilter;
        const qFrom = filters?.from ?? fromDate;
        const qTo = filters?.to ?? toDate;
        const qPage = filters?.page ?? page;

        if (qSearch.trim()) params.set("search", qSearch.trim());
        if (qAction && qAction !== "ALL") params.set("action", qAction);
        if (qDept && qDept !== "ALL") params.set("department", qDept);
        if (qFrom) params.set("from", qFrom);
        if (qTo) params.set("to", qTo);
        params.set("page", String(qPage));
        params.set("pageSize", String(PAGE_SIZE));

        const response = await fetch(`/api/admin/attendance?${params.toString()}`, {
          method: "GET",
          headers: { "x-admin-password": password },
          cache: "no-store",
        });

        const result = (await response.json()) as {
          data?: AttendanceRecord[];
          departments?: string[];
          summary?: AdminSummary;
          pagination?: {
            page: number;
            pageSize: number;
            total: number;
            totalPages: number;
          };
          error?: string;
        };

        if (response.status === 401) {
          handleUnauthorized(result.error);
          return false;
        }
        if (!response.ok) throw new Error(result.error || "Không thể tải dữ liệu quản trị.");

        setRecords(result.data ?? []);
        if (result.departments && result.departments.length > 0) {
          setDepartments(result.departments);
        }
        setSummary(
          result.summary ?? { total: 0, checkIns: 0, checkOuts: 0, uniqueEmployees: 0 }
        );
        if (result.pagination) {
          setPage(result.pagination.page);
          setTotalPages(result.pagination.totalPages);
          setTotalRecords(result.pagination.total);
        } else {
          const fallbackTotal = (result.data ?? []).length;
          setPage(1);
          setTotalPages(1);
          setTotalRecords(fallbackTotal);
        }
        return true;
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : "Lỗi kết nối khi tải dữ liệu quản trị."
        );
        return false;
      } finally {
        setIsLoading(false);
      }
    },
    [search, actionFilter, departmentFilter, fromDate, toDate, page, handleUnauthorized]
  );

  const fetchEmployeesData = useCallback(
    async (password: string, filters?: { search?: string; department?: string }) => {
      setIsLoadingEmployees(true);
      setErrorMessage("");

      try {
        const params = new URLSearchParams();
        const qSearch = filters?.search ?? empSearch;
        const qDept = filters?.department ?? empDeptFilter;
        if (qSearch.trim()) params.set("search", qSearch.trim());
        if (qDept && qDept !== "ALL") params.set("department", qDept);

        const response = await fetch(`/api/admin/employees?${params.toString()}`, {
          method: "GET",
          headers: { "x-admin-password": password },
          cache: "no-store",
        });

        const result = (await response.json()) as {
          data?: EmployeeRecord[];
          departments?: string[];
          error?: string;
        };

        if (response.status === 401) {
          handleUnauthorized(result.error);
          return;
        }
        if (!response.ok) throw new Error(result.error || "Không thể tải danh sách nhân viên.");

        setEmployees(result.data ?? []);
        if (result.departments && result.departments.length > 0) {
          setDepartments(result.departments);
        }
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : "Lỗi kết nối khi tải danh sách nhân viên."
        );
      } finally {
        setIsLoadingEmployees(false);
      }
    },
    [empSearch, empDeptFilter, handleUnauthorized]
  );

  const fetchDepartmentsData = useCallback(
    async (password: string) => {
      setIsLoadingDepartments(true);
      setErrorMessage("");
      try {
        const response = await fetch("/api/admin/departments", {
          method: "GET",
          headers: { "x-admin-password": password },
          cache: "no-store",
        });
        const result = (await response.json()) as {
          data?: DepartmentRecord[];
          error?: string;
        };
        if (response.status === 401) {
          handleUnauthorized(result.error);
          return;
        }
        if (!response.ok) {
          throw new Error(result.error || "Không thể tải danh sách phòng ban.");
        }
        const list = result.data ?? [];
        setDepartmentRecords(list);
        const activeNames = list.filter((d) => d.is_active).map((d) => d.name);
        if (activeNames.length > 0) {
          setDepartments(activeNames);
        }
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : "Lỗi kết nối khi tải danh sách phòng ban."
        );
      } finally {
        setIsLoadingDepartments(false);
      }
    },
    [handleUnauthorized]
  );

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(ADMIN_SESSION_KEY);
      if (saved) {
        setAdminPassword(saved);
        setIsAuthenticated(true);
        void fetchAdminData(saved);
        void fetchEmployeesData(saved);
        void fetchDepartmentsData(saved);
      }
    } catch {
      // Bỏ qua lỗi sessionStorage
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError("");
    if (!passwordInput.trim()) {
      setAuthError("Vui lòng nhập mật khẩu quản trị.");
      return;
    }

    setIsLoggingIn(true);
    const ok = await fetchAdminData(passwordInput);
    setIsLoggingIn(false);

    if (ok) {
      setAdminPassword(passwordInput);
      setIsAuthenticated(true);
      void fetchEmployeesData(passwordInput);
      void fetchDepartmentsData(passwordInput);
      setPasswordInput("");
      try {
        sessionStorage.setItem(ADMIN_SESSION_KEY, passwordInput);
      } catch {
        // Bỏ qua lỗi sessionStorage
      }
    }
  };

  const handleLogout = () => {
    setIsAuthenticated(false);
    setAdminPassword("");
    setRecords([]);
    setEmployees([]);
    setDepartmentRecords([]);
    setAuthError("");
    try {
      sessionStorage.removeItem(ADMIN_SESSION_KEY);
    } catch {
      // Bỏ qua lỗi sessionStorage
    }
  };

  const handleApplyFilter = (e: FormEvent) => {
    e.preventDefault();
    setSuccessMessage("");
    setPage(1);
    void fetchAdminData(adminPassword, { page: 1 });
  };

  const applyQuickRange = (from: string, to: string) => {
    setFromDate(from);
    setToDate(to);
    setSuccessMessage("");
    setPage(1);
    void fetchAdminData(adminPassword, { from, to, page: 1 });
  };

  const handleDeleteAttendance = async (record: AttendanceRecord) => {
    if (
      !window.confirm(
        `Bạn có chắc muốn xóa lượt ${record.action} của "${record.employee_name}" lúc ${record.server_time_vn}?`
      )
    ) {
      return;
    }

    setDeletingId(record.id);
    setErrorMessage("");
    setSuccessMessage("");
    try {
      const response = await fetch(
        `/api/admin/attendance?id=${encodeURIComponent(record.id)}`,
        { method: "DELETE", headers: { "x-admin-password": adminPassword } }
      );
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || "Không thể xóa bản ghi.");
      await fetchAdminData(adminPassword);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Đã xảy ra lỗi khi xóa bản ghi.");
    } finally {
      setDeletingId(null);
    }
  };

  const handlePromoteToEmployeeList = async (record: AttendanceRecord) => {
    setPromotingId(record.id);
    setErrorMessage("");
    setSuccessMessage("");
    try {
      const response = await fetch("/api/admin/employees", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-admin-password": adminPassword,
        },
        body: JSON.stringify({
          full_name: record.employee_name,
          employee_code: record.employee_code,
          department: record.department || FALLBACK_DEPARTMENT,
          sync_attendance: true,
        }),
      });

      const result = (await response.json()) as { message?: string; error?: string };
      if (!response.ok) throw new Error(result.error || "Không thể thêm nhân viên vào danh sách.");

      setSuccessMessage(
        result.message || `Đã thêm "${record.employee_name}" vào danh sách nhân viên.`
      );
      await Promise.all([fetchAdminData(adminPassword), fetchEmployeesData(adminPassword)]);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Lỗi khi thêm nhân viên.");
    } finally {
      setPromotingId(null);
    }
  };

  const handleExportCsv = async () => {
    if (records.length === 0 || isExporting) return;

    setIsExporting(true);
    setErrorMessage("");

    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      if (actionFilter && actionFilter !== "ALL") params.set("action", actionFilter);
      if (departmentFilter && departmentFilter !== "ALL") params.set("department", departmentFilter);
      if (fromDate) params.set("from", fromDate);
      if (toDate) params.set("to", toDate);
      params.set("all", "1");

      const response = await fetch(`/api/admin/attendance?${params.toString()}`, {
        method: "GET",
        headers: { "x-admin-password": adminPassword },
        cache: "no-store",
      });

      const result = (await response.json()) as {
        data?: AttendanceRecord[];
        error?: string;
      };

      if (response.status === 401) {
        handleUnauthorized(result.error);
        return;
      }
      if (!response.ok) {
        throw new Error(result.error || "Không thể tải toàn bộ dữ liệu để xuất CSV.");
      }

      const exportRecords = result.data ?? [];
      if (exportRecords.length === 0) return;

      const headers = [
        "Mã NV",
        "Họ tên",
        "Phòng ban",
        "Trạng thái",
        "Thời gian (VN)",
        "Thời gian (ISO)",
        "Khoảng cách (m)",
        "Sai số GPS (m)",
        "Vĩ độ",
        "Kinh độ",
        "Google Maps",
        "Thiết bị (User-Agent)",
      ];

      const rows = exportRecords.map((r) => [
        escapeCsvCell(r.employee_code ?? ""),
        escapeCsvCell(r.employee_name),
        escapeCsvCell(r.department ?? "Chưa phân loại"),
        escapeCsvCell(r.action),
        escapeCsvCell(r.server_time_vn),
        escapeCsvCell(r.server_time_iso),
        escapeCsvCell(r.distance_meters),
        escapeCsvCell(r.accuracy ?? ""),
        escapeCsvCell(r.latitude),
        escapeCsvCell(r.longitude),
        escapeCsvCell(`https://www.google.com/maps?q=${r.latitude},${r.longitude}`),
        escapeCsvCell(r.user_agent ?? ""),
      ]);

      const csvContent =
        "\uFEFF" +
        [headers.map(escapeCsvCell).join(","), ...rows.map((r) => r.join(","))].join("\n");

      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `cham-cong-${fromDate || "start"}_to_${toDate || "end"}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Lỗi khi xuất dữ liệu CSV."
      );
    } finally {
      setIsExporting(false);
    }
  };

  if (!isAuthenticated) {
    return (
      <main className="min-h-screen bg-slate-50 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-sm border border-slate-200 space-y-5">
          <div className="text-center space-y-1.5">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-slate-900 text-white">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <h1 className="text-xl font-bold text-slate-900">Quản trị Chấm Công</h1>
            <p className="text-xs text-slate-500">
              Nhập mật khẩu quản trị (ADMIN_PASSWORD) để xem báo cáo và quản lý nhân sự.
            </p>
          </div>

          <form onSubmit={(e) => void handleLogin(e)} className="space-y-4">
            <div>
              <label htmlFor="admin-password" className="block text-sm font-medium text-slate-700 mb-1.5">
                Mật khẩu quản trị
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="admin-password"
                  type="password"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  disabled={isLoggingIn}
                  placeholder="Nhập mật khẩu..."
                  autoFocus
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 py-3 pl-10 pr-4 text-sm text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            {authError && (
              <div className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{authError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isLoggingIn}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {isLoggingIn && <Loader2 className="h-4 w-4 animate-spin" />}
              Đăng nhập
            </button>
          </form>

          <div className="pt-2 text-center border-t border-slate-100">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Quay lại trang chấm công nhân viên
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900 pb-12">
      <div className="mx-auto max-w-6xl px-4 pt-5 space-y-5">
        <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl bg-slate-900 text-white p-5 shadow-md">
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-emerald-400" />
              <h1 className="text-lg font-bold">Quản trị Chấm Công GPS</h1>
            </div>
            <p className="mt-0.5 text-xs text-slate-300">
              Lọc lịch sử theo phòng ban/nhân viên, quản lý danh sách nhân sự và xuất Excel (CSV).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Trang chấm công
            </Link>
            {activeTab === "attendance" && (
              <button
                type="button"
                onClick={() => void handleExportCsv()}
                disabled={records.length === 0 || isExporting}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                {isExporting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                {isExporting
                  ? "Đang xuất CSV..."
                  : `Xuất CSV (${totalRecords || records.length})`}
              </button>
            )}
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-red-600"
            >
              <LogOut className="h-3.5 w-3.5" />
              Đăng xuất
            </button>
          </div>
        </header>

        <div className="flex items-center gap-2 border-b border-slate-200 pb-1">
          <button
            type="button"
            onClick={() => {
              setActiveTab("attendance");
              setErrorMessage("");
              setSuccessMessage("");
            }}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
              activeTab === "attendance"
                ? "bg-slate-900 text-white shadow-sm"
                : "text-slate-600 hover:bg-slate-200/70"
            }`}
          >
            <ClipboardList className="h-4 w-4" />
            Lịch sử chấm công
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab("employees");
              setErrorMessage("");
              setSuccessMessage("");
              void fetchEmployeesData(adminPassword);
            }}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
              activeTab === "employees"
                ? "bg-slate-900 text-white shadow-sm"
                : "text-slate-600 hover:bg-slate-200/70"
            }`}
          >
            <Users className="h-4 w-4" />
            Danh sách nhân viên ({employees.length})
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab("departments");
              setErrorMessage("");
              setSuccessMessage("");
              void fetchDepartmentsData(adminPassword);
            }}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
              activeTab === "departments"
                ? "bg-slate-900 text-white shadow-sm"
                : "text-slate-600 hover:bg-slate-200/70"
            }`}
          >
            <Building2 className="h-4 w-4" />
            Phòng ban ({departmentRecords.length})
          </button>
        </div>

        {errorMessage && (
          <div className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        {successMessage && (
          <div className="flex items-start gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600" />
            <span>{successMessage}</span>
          </div>
        )}

        {activeTab === "attendance" ? (
          <>
            <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-2xl bg-white p-4 border border-slate-200 shadow-sm">
                <p className="text-xs text-slate-500">Tổng lượt chấm</p>
                <p className="mt-1 text-2xl font-bold text-slate-900">{summary.total}</p>
              </div>
              <div className="rounded-2xl bg-white p-4 border border-slate-200 shadow-sm">
                <p className="text-xs text-emerald-600 font-medium">Vào ca (CHECK_IN)</p>
                <p className="mt-1 text-2xl font-bold text-emerald-700">{summary.checkIns}</p>
              </div>
              <div className="rounded-2xl bg-white p-4 border border-slate-200 shadow-sm">
                <p className="text-xs text-orange-600 font-medium">Tan ca (CHECK_OUT)</p>
                <p className="mt-1 text-2xl font-bold text-orange-600">{summary.checkOuts}</p>
              </div>
              <div className="rounded-2xl bg-white p-4 border border-slate-200 shadow-sm">
                <p className="text-xs text-slate-500 flex items-center gap-1">
                  <Users className="h-3.5 w-3.5" />
                  Nhân viên
                </p>
                <p className="mt-1 text-2xl font-bold text-slate-900">{summary.uniqueEmployees}</p>
              </div>
            </section>

            <section className="rounded-2xl bg-white p-4 shadow-sm border border-slate-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-800">
                  <Filter className="h-4 w-4 text-slate-500" />
                  Bộ lọc lịch sử
                </span>

                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <button type="button" onClick={() => applyQuickRange(getVietnamDateString(0), getVietnamDateString(0))} className="rounded-lg bg-slate-100 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-200">Hôm nay</button>
                  <button type="button" onClick={() => applyQuickRange(getVietnamDateString(-6), getVietnamDateString(0))} className="rounded-lg bg-slate-100 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-200">7 ngày</button>
                  <button type="button" onClick={() => applyQuickRange(getVietnamMonthStartString(), getVietnamDateString(0))} className="rounded-lg bg-slate-100 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-200">Tháng này</button>
                  <button type="button" onClick={() => applyQuickRange("", "")} className="rounded-lg bg-slate-100 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-200">Tất cả ngày</button>
                </div>
              </div>

              <form onSubmit={handleApplyFilter} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Tên, mã NV, phòng..." className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 pl-9 pr-3 text-sm focus:border-slate-900 focus:bg-white focus:outline-none" />
                </div>

                <div className="relative">
                  <Building2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <select value={departmentFilter} onChange={(e) => setDepartmentFilter(e.target.value)} aria-label="Lọc phòng ban" className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 pl-9 pr-3 text-sm focus:border-slate-900 focus:bg-white focus:outline-none">
                    <option value="ALL">Tất cả phòng ban</option>
                    {departments.map((dept) => <option key={dept} value={dept}>{dept}</option>)}
                    <option value="__UNASSIGNED__">Chưa có phòng ban (Dữ liệu cũ)</option>
                  </select>
                </div>

                <div className="relative">
                  <Calendar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} aria-label="Từ ngày" className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 pl-9 pr-3 text-sm focus:border-slate-900 focus:bg-white focus:outline-none" />
                </div>

                <div className="relative">
                  <Calendar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} aria-label="Đến ngày" className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 pl-9 pr-3 text-sm focus:border-slate-900 focus:bg-white focus:outline-none" />
                </div>

                <select value={actionFilter} onChange={(e) => setActionFilter(e.target.value)} aria-label="Loại chấm công" className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm focus:border-slate-900 focus:bg-white focus:outline-none">
                  <option value="ALL">Tất cả trạng thái</option>
                  <option value="CHECK_IN">Chỉ CHECK_IN</option>
                  <option value="CHECK_OUT">Chỉ CHECK_OUT</option>
                </select>

                <button type="submit" disabled={isLoading} className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60">
                  <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
                  Lọc dữ liệu
                </button>
              </form>
            </section>

            <section className="rounded-2xl bg-white shadow-sm border border-slate-200 overflow-hidden">
              {isLoading && records.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-500">
                  <Loader2 className="mx-auto h-6 w-6 animate-spin text-slate-400 mb-2" />
                  Đang tải dữ liệu chấm công...
                </div>
              ) : records.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-500">
                  Không có bản ghi nào khớp với bộ lọc hiện tại.
                </div>
              ) : (
                <>
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                        <tr>
                          <th className="px-4 py-3 font-semibold">Nhân viên</th>
                          <th className="px-4 py-3 font-semibold">Phòng ban</th>
                          <th className="px-4 py-3 font-semibold">Trạng thái</th>
                          <th className="px-4 py-3 font-semibold">Thời gian (Server)</th>
                          <th className="px-4 py-3 font-semibold">Khoảng cách / GPS</th>
                          <th className="px-4 py-3 font-semibold">Thiết bị</th>
                          <th className="px-4 py-3 font-semibold text-right">Thao tác</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {records.map((record) => {
                          const isCheckIn = record.action === "CHECK_IN";
                          const mapsUrl = `https://www.google.com/maps?q=${record.latitude},${record.longitude}`;
                          return (
                            <tr key={record.id} className="hover:bg-slate-50/80">
                              <td className="px-4 py-3">
                                <div className="font-semibold text-slate-900">
                                  {record.employee_name}
                                  {record.employee_code && (
                                    <span className="ml-1.5 text-xs font-normal text-slate-500">({record.employee_code})</span>
                                  )}
                                </div>
                                {!record.employee_id && (
                                  <button type="button" disabled={promotingId === record.id} onClick={() => void handlePromoteToEmployeeList(record)} className="mt-1 inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700 hover:bg-blue-100 disabled:opacity-50">
                                    {promotingId === record.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <UserPlus className="h-3 w-3" />}
                                    Thêm vào DS NV
                                  </button>
                                )}
                              </td>
                              <td className="px-4 py-3 text-xs text-slate-700">
                                {record.department ? (
                                  <span className="rounded-md bg-slate-100 px-2 py-1 font-medium">{record.department}</span>
                                ) : (
                                  <span className="text-slate-400 italic">Chưa phân loại</span>
                                )}
                              </td>
                              <td className="px-4 py-3">
                                <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${isCheckIn ? "bg-emerald-100 text-emerald-700" : "bg-orange-100 text-orange-700"}`}>
                                  {record.action}
                                </span>
                              </td>
                              <td className="px-4 py-3 font-mono text-xs text-slate-700">{record.server_time_vn}</td>
                              <td className="px-4 py-3 text-xs text-slate-600">
                                <div className="flex items-center gap-2">
                                  <span><strong>{record.distance_meters}m</strong> ({record.accuracy !== null ? `±${record.accuracy}m` : "N/A"})</span>
                                  <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:underline">Bản đồ<ExternalLink className="h-3 w-3" /></a>
                                </div>
                              </td>
                              <td className="px-4 py-3 text-xs text-slate-500 max-w-[180px] truncate" title={record.user_agent || ""}>{summarizeDevice(record.user_agent)}</td>
                              <td className="px-4 py-3 text-right">
                                <button type="button" disabled={deletingId === record.id} onClick={() => void handleDeleteAttendance(record)} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50">
                                  {deletingId === record.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}Xóa
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <ul className="divide-y divide-slate-100 md:hidden">
                    {records.map((record) => {
                      const isCheckIn = record.action === "CHECK_IN";
                      const mapsUrl = `https://www.google.com/maps?q=${record.latitude},${record.longitude}`;
                      return (
                        <li key={record.id} className="p-4 space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="font-semibold text-slate-900">
                                {record.employee_name}{record.employee_code ? ` (${record.employee_code})` : ""}
                              </p>
                              <p className="text-xs text-slate-500 font-mono">{record.server_time_vn}</p>
                            </div>
                            <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${isCheckIn ? "bg-emerald-100 text-emerald-700" : "bg-orange-100 text-orange-700"}`}>
                              {record.action}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                            <span className="inline-flex items-center gap-1"><Building2 className="h-3.5 w-3.5 text-slate-400" />{record.department || "Chưa phân loại"}</span>
                            <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5 text-slate-400" />{record.distance_meters}m ({record.accuracy !== null ? `±${record.accuracy}m` : "N/A"})</span>
                            <span className="inline-flex items-center gap-1"><Smartphone className="h-3.5 w-3.5 text-slate-400" />{summarizeDevice(record.user_agent)}</span>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline">Xem trên Google Maps<ExternalLink className="h-3.5 w-3.5" /></a>
                            <div className="flex items-center gap-2">
                              {!record.employee_id && (
                                <button type="button" disabled={promotingId === record.id} onClick={() => void handlePromoteToEmployeeList(record)} className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2 py-1 text-xs font-medium text-blue-700">
                                  <UserPlus className="h-3.5 w-3.5" />Thêm vào DS
                                </button>
                              )}
                              <button type="button" disabled={deletingId === record.id} onClick={() => void handleDeleteAttendance(record)} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50">
                                <Trash2 className="h-3.5 w-3.5" />Xóa
                              </button>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>

                  {totalPages > 1 && (
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
                      <div>
                        Hiển thị{" "}
                        <strong className="text-slate-900">
                          {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, totalRecords)}
                        </strong>{" "}
                        trên tổng <strong className="text-slate-900">{totalRecords}</strong> lượt
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isLoading || page <= 1}
                          onClick={() => {
                            const next = Math.max(1, page - 1);
                            setPage(next);
                            void fetchAdminData(adminPassword, { page: next });
                          }}
                          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                        >
                          Trang trước
                        </button>
                        <span className="font-medium text-slate-700">
                          Trang {page} / {totalPages}
                        </span>
                        <button
                          type="button"
                          disabled={isLoading || page >= totalPages}
                          onClick={() => {
                            const next = Math.min(totalPages, page + 1);
                            setPage(next);
                            void fetchAdminData(adminPassword, { page: next });
                          }}
                          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                        >
                          Trang sau
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </section>
          </>
        ) : activeTab === "employees" ? (
          <AdminEmployeesTab
            adminPassword={adminPassword}
            departments={departments}
            employees={employees}
            isLoading={isLoadingEmployees}
            search={empSearch}
            deptFilter={empDeptFilter}
            onSearchChange={setEmpSearch}
            onDeptFilterChange={setEmpDeptFilter}
            onRefresh={() => fetchEmployeesData(adminPassword)}
            onSyncAll={async () => {
              await Promise.all([
                fetchEmployeesData(adminPassword),
                fetchAdminData(adminPassword),
              ]);
            }}
            onError={setErrorMessage}
            onSuccess={setSuccessMessage}
          />
        ) : (
          <AdminDepartmentsTab
            adminPassword={adminPassword}
            departmentRecords={departmentRecords}
            isLoading={isLoadingDepartments}
            onRefresh={() => fetchDepartmentsData(adminPassword)}
            onSyncAll={async () => {
              await Promise.all([
                fetchDepartmentsData(adminPassword),
                fetchEmployeesData(adminPassword),
                fetchAdminData(adminPassword),
              ]);
            }}
            onError={setErrorMessage}
            onSuccess={setSuccessMessage}
          />
        )}
      </div>
    </main>
  );
}
