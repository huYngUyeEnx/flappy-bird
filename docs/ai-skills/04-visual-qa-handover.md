# 04 — Kiểm Tra Trực Quan (Visual QA) & Thẻ Bàn Giao

> Dùng **trước khi chốt bất kỳ task nào có thay đổi giao diện, màn chơi hoặc tương tác** trong React Game Portal.

## 1. Nguyên tắc trung thực
- **Build pass ≠ game hiển thị đúng:** `tsc` và `vite build` chỉ chứng minh code biên dịch được; chúng không phát hiện chữ bị cắt, nút chồng nhau, canvas đen hay quân cờ chồng đè.
- **Không có bằng chứng ≠ không có lỗi:** mọi hạng mục chưa chạy hoặc chưa quan sát được phải ghi rõ **`CHƯA KIỂM CHỨNG (NOT ASSESSED)` + lý do cụ thể**, tuyệt đối không đánh dấu "đạt" theo suy đoán.

## 2. Kiểm tra kỹ thuật bắt buộc (trước khi nhìn UI)
1. **TypeScript sạch cho phạm vi thay đổi:**
   - Chạy `npx tsc --noEmit` và lọc theo `src/games/<TenGame>/`, `App.tsx`, `games.ts` → yêu cầu **0 lỗi mới** (không tính lỗi cũ có sẵn ở game chưa đụng tới).
2. **Kiểm tra ràng buộc kiến trúc:**
   - Không có import `framer-motion` trong code mới (chỉ dùng `motion/react`).
   - Không có `any` trong `src/games/<TenGame>/`.
   - File trong `engine/` không import `react` hay `three`.
3. **Production Build:** chạy `npm run build` (`vite build`) thành công (exit code `0`).

## 3. Kiểm tra trực quan (Run & Observe)
Thực hiện khi môi trường có công cụ trình duyệt / chụp ảnh màn hình (nếu không có hoặc bị chặn, ghi `CHƯA KIỂM CHỨNG` + lý do, không bỏ qua trong im lặng):

1. **Mở đúng route thực tế** (ví dụ `http://localhost:5173/monopoly` hoặc `/street-duel`) — không chỉ dừng ở trang chủ Portal.
2. **Quan sát ít nhất 2 trạng thái:**
   - Màn hình **Lobby / Cài đặt** (chọn chế độ, độ khó, luật chơi).
   - Màn hình **Đang chơi thực tế** sau vài thao tác điều khiển (kể cả kịch bản biên: **6–8 người cùng đứng 1 ô**, xoay camera **360°**, mở modal tài sản/hướng dẫn, hoặc hết ván).
3. **Checklist soi trực quan:**
   - **Console:** 0 lỗi uncaught, 0 lỗi WebGL context, 0 request 404/CORS (đảm bảo không còn request `peerjs` hay ảnh hỏng).
   - **Bố cục & Độ đọc:** không tràn khung, không chồng chữ/chồng nút (overlap), đủ tương phản, số liệu (tiền, HP, đồng hồ) hiển thị bằng `tabular-nums` rõ ràng.
   - **Responsive:** kiểm tra ở Desktop (`1280×720`) và màn hình hẹp (`< 768px`), không phát sinh thanh cuộn ngang ngoài ý muốn.
   - **Tương tác thật:** bấm phím điều hướng / `Space` / nút hành động có thay đổi trạng thái rõ ràng; click nút trên UI không cướp phím tắt; đóng modal được bằng `X`, click ngoài và `Esc`.
4. **Giới hạn của ảnh chụp tĩnh:** ảnh chụp chỉ kiểm chứng được *bố cục, màu sắc, tràn/chồng khung*; **không đánh giá được** cảm giác tay (timing, độ đầm đòn đánh, âm thanh, độ vui, lag mạng thật) — những mục này thuộc về người chơi thật.

## 4. Thẻ Bàn Giao (Handover Card)
Mỗi khi hoàn thành một tính năng hoặc giai đoạn, chốt ngắn gọn theo đúng mẫu sau:

```text
- Route & Cách thử: http://localhost:5173/<slug> (hoặc vào Portal chọn <Tên game>)
- Điều khiển chính: <tóm tắt phím / thao tác quan trọng>
- Kỹ thuật: tsc (0 lỗi mới) · build (pass) · engine thuần / cleanup (đã kiểm)
- Quan sát trực quan:
  • ĐÃ QUAN SÁT — <những màn hình/trạng thái đã nhìn thực tế>
  (hoặc: CHƯA KIỂM CHỨNG — <lý do, vd: phiên này không mở browser chụp màn hình>)
- Đã sửa / Giới hạn còn lại: <ghi ngắn gọn nếu có; bỏ trống nếu không>
- Chưa được người chơi kiểm thử thực tế: <cảm giác chơi / độ khó / âm thanh / test 2 máy khác mạng...>
```

Luôn giữ dòng cuối cùng về **phần chưa được người chơi test thật** để người dùng biết chính xác cần tự chơi thử điểm nào tiếp theo.
