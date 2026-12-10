"use client";

import { FormEvent, useState } from "react";
import { Loader2, Pencil, Plus, RefreshCw, Search, Trash2, X } from "lucide-react";
import { FALLBACK_DEPARTMENT } from "@/lib/departments";
import type { EmployeeRecord } from "@/lib/supabase";

interface Props {
  adminPassword: string;
  departments: string[];
  employees: EmployeeRecord[];
  isLoading: boolean;
  search: string;
  deptFilter: string;
  onSearchChange: (val: string) => void;
  onDeptFilterChange: (val: string) => void;
  onRefresh: () => Promise<void>;
  onSyncAll: () => Promise<void>;
  onError: (msg: string) => void;
  onSuccess: (msg: string) => void;
}

export default function AdminEmployeesTab({
  adminPassword,
  departments,
  employees,
  isLoading,
  search,
  deptFilter,
  onSearchChange,
  onDeptFilterChange,
  onRefresh,
  onSyncAll,
  onError,
  onSuccess,
}: Props) {
  const [editingEmployee, setEditingEmployee] = useState<EmployeeRecord | null>(null);
  const [formFullName, setFormFullName] = useState<string>("");
  const [formEmployeeCode, setFormEmployeeCode] = useState<string>("");
  const [formDepartment, setFormDepartment] = useState<string>(departments[0] || FALLBACK_DEPARTMENT);
  const [formCustomDepartment, setFormCustomDepartment] = useState<string>("");
  const [formSyncAttendance, setFormSyncAttendance] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  const resetForm = () => {
    setEditingEmployee(null);
    setFormFullName("");
    setFormEmployeeCode("");
    setFormDepartment(departments[0] || FALLBACK_DEPARTMENT);
    setFormCustomDepartment("");
    setFormSyncAttendance(true);
  };

  const startEdit = (emp: EmployeeRecord) => {
    setEditingEmployee(emp);
    setFormFullName(emp.full_name);
    setFormEmployeeCode(emp.employee_code ?? "");
    if (departments.includes(emp.department)) {
      setFormDepartment(emp.department);
      setFormCustomDepartment("");
    } else {
      setFormDepartment("__CUSTOM__");
      setFormCustomDepartment(emp.department);
    }
    setFormSyncAttendance(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    onError("");
    onSuccess("");

    const finalDepartment = formDepartment === "__CUSTOM__" ? formCustomDepartment.trim() : formDepartment;
    if (formFullName.trim().length < 2) {
      onError("Họ tên nhân viên phải có ít nhất 2 ký tự.");
      return;
    }
    if (!finalDepartment) {
      onError("Vui lòng chọn hoặc nhập tên phòng ban.");
      return;
    }

    setIsSaving(true);
    try {
      const isEdit = Boolean(editingEmployee);
      const response = await fetch("/api/admin/employees", {
        method: isEdit ? "PATCH" : "POST",
        headers: {
          "Content-Type": "application/json",
          "x-admin-password": adminPassword,
        },
        body: JSON.stringify({
          ...(isEdit ? { id: editingEmployee?.id } : {}),
          full_name: formFullName.trim(),
          employee_code: formEmployeeCode.trim() || null,
          department: finalDepartment,
          sync_attendance: formSyncAttendance,
        }),
      });
      const result = (await response.json()) as { message?: string; error?: string };
      if (!response.ok) throw new Error(result.error || "Không thể lưu thông tin nhân viên.");
      onSuccess(result.message || "Đã lưu thông tin nhân viên.");
      resetForm();
      await onSyncAll();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Lỗi khi lưu nhân viên.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleActive = async (emp: EmployeeRecord) => {
    onError("");
    onSuccess("");
    try {
      const response = await fetch("/api/admin/employees", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-admin-password": adminPassword,
        },
        body: JSON.stringify({ id: emp.id, is_active: !emp.is_active }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || "Không thể cập nhật trạng thái.");
      onSuccess(`${emp.full_name}: ${!emp.is_active ? "Đã kích hoạt lại" : "Đã chuyển sang Đã nghỉ"}.`);
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Lỗi cập nhật trạng thái.");
    }
  };

  const handleDelete = async (emp: EmployeeRecord) => {
    if (!window.confirm(`Xóa "${emp.full_name}" khỏi danh sách nhân viên? (Lịch sử chấm công cũ vẫn được giữ lại.)`)) return;
    onError("");
    onSuccess("");
    try {
      const response = await fetch(`/api/admin/employees?id=${encodeURIComponent(emp.id)}`, {
        method: "DELETE",
        headers: { "x-admin-password": adminPassword },
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || "Không thể xóa nhân viên.");
      onSuccess(`Đã xóa "${emp.full_name}" khỏi danh sách.`);
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Lỗi khi xóa nhân viên.");
    }
  };

  return (
    <div className="space-y-5">
      <section className="rounded-2xl bg-white p-5 shadow-sm border border-slate-200 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-800 flex items-center gap-2">
            {editingEmployee ? <><Pencil className="h-4 w-4 text-blue-600" />Cập nhật: {editingEmployee.full_name}</> : <><Plus className="h-4 w-4 text-emerald-600" />Thêm nhân viên mới</>}
          </h2>
          {editingEmployee && (
            <button type="button" onClick={resetForm} className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800">
              <X className="h-3.5 w-3.5" />Hủy sửa
            </button>
          )}
        </div>

        <form onSubmit={(e) => void handleSave(e)} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Họ và tên *</label>
            <input type="text" value={formFullName} onChange={(e) => setFormFullName(e.target.value)} placeholder="VD: Nguyễn Văn A" className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm focus:border-slate-900 focus:bg-white focus:outline-none" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Mã nhân viên (tùy chọn)</label>
            <input type="text" value={formEmployeeCode} onChange={(e) => setFormEmployeeCode(e.target.value)} placeholder="VD: LR-001" className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm focus:border-slate-900 focus:bg-white focus:outline-none" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Phòng ban *</label>
            <select value={formDepartment} onChange={(e) => setFormDepartment(e.target.value)} className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm focus:border-slate-900 focus:bg-white focus:outline-none">
              {departments.map((dept) => <option key={dept} value={dept}>{dept}</option>)}
              <option value="__CUSTOM__">+ Nhập phòng ban mới...</option>
            </select>
          </div>
          {formDepartment === "__CUSTOM__" && (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Tên phòng ban mới *</label>
              <input type="text" value={formCustomDepartment} onChange={(e) => setFormCustomDepartment(e.target.value)} placeholder="VD: Chẩn đoán hình ảnh" className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm focus:border-slate-900 focus:bg-white focus:outline-none" />
            </div>
          )}
          <div className="flex items-end">
            <button type="submit" disabled={isSaving} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60">
              {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
              {editingEmployee ? "Lưu cập nhật" : "Thêm nhân viên"}
            </button>
          </div>
        </form>

        <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
          <input type="checkbox" checked={formSyncAttendance} onChange={(e) => setFormSyncAttendance(e.target.checked)} className="rounded border-slate-300" />
          <span>{editingEmployee ? "Cập nhật lại tên, mã NV và phòng ban cho lịch sử chấm công cũ của nhân viên này" : "Tự động liên kết và điền phòng ban cho các lượt chấm công cũ trùng tên"}</span>
        </label>
      </section>

      <section className="rounded-2xl bg-white p-4 shadow-sm border border-slate-200">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input type="text" value={search} onChange={(e) => onSearchChange(e.target.value)} placeholder="Tìm tên hoặc mã NV..." className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 pl-9 pr-3 text-sm focus:border-slate-900 focus:bg-white focus:outline-none" />
          </div>
          <select value={deptFilter} onChange={(e) => onDeptFilterChange(e.target.value)} className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm focus:border-slate-900 focus:bg-white focus:outline-none">
            <option value="ALL">Tất cả phòng ban</option>
            {departments.map((dept) => <option key={dept} value={dept}>{dept}</option>)}
          </select>
          <button type="button" disabled={isLoading} onClick={() => void onRefresh()} className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60">
            <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />Tìm / Làm mới
          </button>
        </div>
      </section>

      <section className="rounded-2xl bg-white shadow-sm border border-slate-200 overflow-hidden">
        {isLoading && employees.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500"><Loader2 className="mx-auto h-6 w-6 animate-spin text-slate-400 mb-2" />Đang tải danh sách nhân viên...</div>
        ) : employees.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">Chưa có nhân viên nào trong bảng `employees`. Hãy thêm mới ở trên hoặc import từ file CSV vào Supabase.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Mã NV</th>
                  <th className="px-4 py-3 font-semibold">Họ và tên</th>
                  <th className="px-4 py-3 font-semibold">Phòng ban</th>
                  <th className="px-4 py-3 font-semibold">Trạng thái</th>
                  <th className="px-4 py-3 font-semibold text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {employees.map((emp) => (
                  <tr key={emp.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">{emp.employee_code || "—"}</td>
                    <td className="px-4 py-3 font-semibold text-slate-900">{emp.full_name}</td>
                    <td className="px-4 py-3 text-xs text-slate-700"><span className="rounded-md bg-slate-100 px-2 py-1 font-medium">{emp.department}</span></td>
                    <td className="px-4 py-3">
                      <button type="button" onClick={() => void handleToggleActive(emp)} className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${emp.is_active ? "bg-emerald-100 text-emerald-700 hover:bg-emerald-200" : "bg-slate-200 text-slate-600 hover:bg-slate-300"}`}>
                        {emp.is_active ? "Đang làm" : "Đã nghỉ"}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right space-x-1">
                      <button type="button" onClick={() => startEdit(emp)} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-blue-600 hover:bg-blue-50"><Pencil className="h-3.5 w-3.5" />Sửa</button>
                      <button type="button" onClick={() => void handleDelete(emp)} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50"><Trash2 className="h-3.5 w-3.5" />Xóa</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
