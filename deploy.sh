#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

if [ ! -f ".env.local" ]; then
  echo "Lỗi: Không tìm thấy file .env.local. Hãy tạo từ .env.local.example trước."
  exit 1
fi

echo "==> 1. Kiểm tra đăng nhập & liên kết dự án Vercel..."
npx --yes vercel link --yes

echo "==> 2. Đồng bộ biến môi trường từ .env.local lên Vercel (production)..."
while IFS= read -r line || [ -n "$line" ]; do
  # Bỏ qua dòng trống và comment
  [[ -z "$line" || "$line" =~ ^[[:space:]]*# ]] && continue

  key="${line%%=*}"
  value="${line#*=}"

  # Xóa khoảng trắng thừa ở key và dấu ngoặc bao quanh value (nếu có)
  key="$(echo "$key" | xargs)"
  value="${value%\"}"
  value="${value#\"}"
  value="${value%\'}"
  value="${value#\'}"

  [ -z "$key" ] && continue

  echo "   - Đang cập nhật $key..."
  printf "%s" "$value" | npx --yes vercel env add "$key" production --force >/dev/null
done < ".env.local"

echo "==> 3. Đang deploy lên Vercel Production..."
npx --yes vercel --prod --yes

echo "==> Hoàn tất! Mở đường link Production HTTPS ở trên để sử dụng trên điện thoại."
