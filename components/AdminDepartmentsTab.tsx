"use client";

import { FormEvent, useState } from "react";
import { Loader2, Pencil, Plus, RefreshCw, Trash2, X } from "lucide-react";
import type { DepartmentRecord } from "@/lib/supabase";

interface Props {
  adminPassword: string;
  departmentRecords: DepartmentRecord[];
  isLoading: boolean;
  onRefresh: () => Promise<void>;
  onSyncAll: () => Promise<void>;
  onError: (msg: string) => void;
  onSuccess: (msg: string) => void;
}

export default function AdminDepartmentsTab({
  adminPassword,
  departmentRecords,
  isLoading,
  onRefresh,
  onSyncAll,
  onError,
  onSuccess,
}: Props) {
  const [editingDept, setEditingDept] = useState<DepartmentRecord | null>(null);
  const [formName, setFormName] = useState<string>("");
  const [formSortOrder, setFormSortOrder] = useState<string>("100");
  const [formSyncAttendance, setFormSyncAttendance] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  const resetForm = () => {
    setEditingDept(null);
    setFormName("");
    setFormSortOrder("100");
    setFormSyncAttendance(true);
  };

  const startEdit = (dept: DepartmentRecord) => {
    setEditingDept(dept);
    setFormName(dept.name);
    setFormSortOrder(String(dept.sort_order));
    setFormSyncAttendance(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    onError("");
    onSuccess("");

    if (formName.trim().length < 2) {
      onError("Tên phòng ban phải có ít nhất 2 ký tự.");
      return;
    }

    const parsedOrder = Number(formSortOrder);
    const sortOrder = Number.isFinite(parsedOrder) ? Math.round(parsedOrder) : 100;

    setIsSaving(true);
    try {
      const isEdit = Boolean(editingDept);
      const response = await fetch("/api/admin/departments", {
        method: isEdit ? "PATCH" : "POST",
        headers: {
          "Content-Type": "application/json",
          "x-admin-password": adminPassword,
        },
        body: JSON.stringify({
          ...(isEdit ? { id: editingDept?.id } : {}),
          name: formName.trim(),
          sort_order: sortOrder,
          sync_attendance: formSyncAttendance,
        }),
      });

      const result = (await response.json()) as {
        message?: string;
        error?: string;
      };

      if (!response.ok) {
        throw new Error(result.error || "Không thể lưu phòng ban.");
      }

      onSuccess(result.message || "Đã lưu phòng ban.");
      resetForm();
      await onSyncAll();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Lỗi khi lưu phòng ban.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleActive = async (dept: DepartmentRecord) => {
    onError("");
    onSuccess("");
    try {
      const response = await fetch("/api/admin/departments", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-admin-password": adminPassword,
        },
        body: JSON.stringify({
          id: dept.id,
          is_active: !dept.is_active,
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(result.error || "Không thể cập nhật trạng thái.");
      }
      onSuccess(
        `Phòng ban "${dept.name}": ${!dept.is_active ? "Đã hiển thị lại" : "Đã ẩn khỏi trang chấm công"}.`
      );
      await onSyncAll();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Lỗi cập nhật trạng thái.");
    }
  };

  const handleDelete = async (dept: DepartmentRecord) => {
    if (
      !window.confirm(
        `Xóa phòng ban "${dept.name}"? (Dữ liệu nhân viên và lịch sử chấm công cũ vẫn giữ nguyên tên phòng ban.)`
      )
    ) {
      return;
    }
    onError("");
    onSuccess("");
    try {
      const response = await fetch(
        `/api/admin/departments?id=${encodeURIComponent(dept.id)}`,
        {
          method: "DELETE",
          headers: { "x-admin-password": adminPassword },
        }
      );
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(result.error || "Không thể xóa phòng ban.");
      }
      onSuccess(`Đã xóa phòng ban "${dept.name}".`);
      await onSyncAll();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Lỗi khi xóa phòng ban.");
    }
  };

  return (
    <div className="space-y-5">
      <section className="rounded-2xl bg-white p-5 shadow-sm border border-slate-200 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-800 flex items-center gap-2">
            {editingDept ? (
              <>
                <Pencil className="h-4 w-4 text-blue-600" />
                Sửa phòng ban: {editingDept.name}
              </>
            ) : (
              <>
                <Plus className="h-4 w-4 text-emerald-600" />
                Thêm phòng ban mới
              </>
            )}
          </h2>
          {editingDept && (
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800"
            >
              <X className="h-3.5 w-3.5" />
              Hủy sửa
            </button>
          )}
        </div>

        <form
          onSubmit={(e) => void handleSave(e)}
          className="grid grid-cols-1 gap-3 sm:grid-cols-4"
        >
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Tên phòng ban *
            </label>
            <input
              type="text"
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              placeholder="VD: Chẩn đoán hình ảnh"
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm focus:border-slate-900 focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Thứ tự hiển thị (nhỏ xếp trước)
            </label>
            <input
              type="number"
              value={formSortOrder}
              onChange={(e) => setFormSortOrder(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm focus:border-slate-900 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
              {editingDept ? "Lưu cập nhật" : "Thêm phòng ban"}
            </button>
          </div>
        </form>

        {editingDept && (
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={formSyncAttendance}
              onChange={(e) => setFormSyncAttendance(e.target.checked)}
              className="rounded border-slate-300"
            />
            <span>
              Đồng bộ tên phòng ban mới sang cả lịch sử chấm công cũ (bảng nhân
              viên tự động cập nhật theo)
            </span>
          </label>
        )}
      </section>

      <section className="rounded-2xl bg-white shadow-sm border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 bg-slate-50">
          <span className="text-sm font-semibold text-slate-700">
            Danh sách phòng ban ({departmentRecords.length})
          </span>
          <button
            type="button"
            disabled={isLoading}
            onClick={() => void onRefresh()}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-200/70 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
            Làm mới
          </button>
        </div>

        {isLoading && departmentRecords.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            <Loader2 className="mx-auto h-6 w-6 animate-spin text-slate-400 mb-2" />
            Đang tải danh sách phòng ban...
          </div>
        ) : departmentRecords.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Chưa có phòng ban nào trong bảng `departments`. Hãy thêm mới ở trên.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Thứ tự</th>
                  <th className="px-4 py-3 font-semibold">Tên phòng ban</th>
                  <th className="px-4 py-3 font-semibold">Trạng thái</th>
                  <th className="px-4 py-3 font-semibold text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {departmentRecords.map((dept) => (
                  <tr key={dept.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">
                      {dept.sort_order}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      {dept.name}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => void handleToggleActive(dept)}
                        className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                          dept.is_active
                            ? "bg-emerald-100 text-emerald-700 hover:bg-emerald-200"
                            : "bg-slate-200 text-slate-600 hover:bg-slate-300"
                        }`}
                      >
                        {dept.is_active ? "Đang hiện" : "Đang ẩn"}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right space-x-1">
                      <button
                        type="button"
                        onClick={() => startEdit(dept)}
                        className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-blue-600 hover:bg-blue-50"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Sửa
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(dept)}
                        className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Xóa
                      </button>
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
