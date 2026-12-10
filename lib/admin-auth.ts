import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";

export function verifyAdminPassword(request: NextRequest): NextResponse | null {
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
