# Mùa Lúa

Game trồng lúa 3D trên web (Three.js + Vite + TypeScript), phong cách bán tả thực cách điệu.

## Bản đầu có gì
- Cánh đồng lúa theo hàng, 5 giai đoạn (mạ, mới cấy, đẻ nhánh, trổ bông, chín), đung đưa theo gió bằng shader + instancing; lúa rẽ ra khi nhân vật lội qua.
- Ruộng ngập nước (chưa chín) và ruộng đã rút nước (chín), bờ ruộng, lối đi, kênh lớn có nước chảy, cầu ván.
- Trời, mặt trời/mặt trăng, sao, mây vẽ tay, cò bay, đom đóm ban đêm.
- Chu kỳ ngày đêm theo World Palette 4 buổi trong Figma Style Guide (sáng sớm, trưa, chiều, đêm).
- Nhân vật "Anh Hai Lúa" trên khung xương KayKit (CC0) với hoạt ảnh đứng, đi, chạy, đào; quần áo tô màu theo xương, nón lá, khăn rằn, liềm gắn vào xương. Đi/chạy bằng bàn phím, camera xoay bằng chuột.
- HUD HTML theo màn HUD trên Figma: thẻ ngày giờ, tài nguyên, bản đồ nhỏ, thanh công cụ, việc hôm nay, gợi ý "giữ E".

## Điều khiển
WASD đi · Shift chạy · kéo chuột xoay camera · lăn chuột zoom · 1–5 công cụ · T tua giờ · H ẩn/hiện HUD

## Chạy
```bash
npm install
npm run dev
```

## Cấu trúc
- `src/palette.ts` bảng màu 4 buổi + màu lúa theo giai đoạn
- `src/layout.ts` bố cục thửa ruộng, lối đi, kênh
- `src/rice.ts` shader lúa (gió, sóng gió, đẩy lúa quanh nhân vật, LOD theo khoảng cách)
- `src/sky.ts` bầu trời và mây
- `src/world.ts` mặt đất, nước, bờ, cây cau, nhà, chim, đom đóm
- `src/player.ts` điều khiển nhân vật (khối tạm khi mô hình chưa tải xong)
- `src/farmer.ts` mô hình nông dân có xương, tô màu, gắn đồ, chuyển hoạt ảnh
- `src/hud.ts` lớp HUD

## Bản quyền asset
- `public/models/nong-dan.glb` (Mannequin_Medium) và các file `anim-*.glb`: KayKit Character Animations 1.1 của Kay Lousberg (www.kaylousberg.com), giấy phép CC0. Xem `licenses/kaykit-character-animations.txt`.
- Icon trong `public/icons`: tự vẽ cho dự án.
