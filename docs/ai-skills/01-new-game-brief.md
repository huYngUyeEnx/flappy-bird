# 01 — Lên Brief & Dựng Khung Game Mới

> Dùng khi người dùng muốn **tạo một game mới** hoặc **thử ý tưởng game mới** trong React Game Portal.

## 1. Nguyên tắc ưu tiên thông tin
- Thứ tự quyết định khi có mâu thuẫn: **Điều cần tránh (Avoid)** → **Lời người dùng** → **Ảnh/tham khảo người dùng gửi** → **Mặc định theo thể loại**.
- Mọi câu phủ định ("không có bắn súng", "không cần cửa hàng") tự động trở thành quy tắc **Tránh (Avoid)**.
- Không sao chép tên, nhân vật, logo hay UI nguyên bản của game thương mại; chỉ mượn nhịp chơi, góc nhìn hoặc cảm giác.

## 2. Quy trình 3 bước

### Bước 1: Hỏi đúng 1 lượt (tối đa 5–7 câu)
- Gộp toàn bộ câu hỏi vào **1 tin nhắn duy nhất**, đánh số rõ ràng và ghi sẵn **`(mặc định)`** cho từng câu để người dùng có thể trả lời nhanh hoặc nói *"tự chọn"*.
- Nếu yêu cầu quá chung chung ("làm game đối kháng đi"), mở đầu bằng **2–3 pitch 1 dòng** khác nhau (làm gì · thua thế nào · góc nhìn gì · cảm giác gì) để người dùng chọn số.
- **Không hỏi vòng 2** cho các mục người dùng bỏ qua — tự lấy mặc định và đánh dấu *(tạm định)* trong Brief.
- Nếu người dùng nhắc tới **Online / nhiều người**, chốt rõ ngay: làm **Offline (Bot / Pass & Play) ở bản đầu**, chỉ thêm Supabase Realtime ở giai đoạn sau để kiểm chứng Core Loop trước.

Các câu hỏi cốt lõi (chỉ hỏi mục còn bỏ ngỏ):
1. **Chế độ chơi:** 1 người đấu Bot `(mặc định)`, 2 người chung máy, hay chơi đơn tính điểm?
2. **Cảm giác chơi (Feel):** nhanh tay phản xạ, tính toán chiến thuật, hay thư giãn nhẹ?
3. **Góc nhìn & Hình ảnh:** 2D phẳng, 2.5D tabletop, hay 3D Three.js? Bảng màu chủ đạo?
4. **Độ khó & Kết thúc:** thắng/thua theo điều kiện nào, một ván kéo dài khoảng bao lâu?
5. **Phạm vi bản đầu:** chơi trọn 1 ván hoàn chỉnh `(mặc định)` hay chỉ thử 1 cơ chế cốt lõi?

### Bước 2: Chốt Brief 1 trang (trước khi viết code)
Trình bày gọn trên 1 màn hình theo cấu trúc sau và xác nhận với người dùng trước khi dựng code:

```markdown
- **Tên & Pitch:** <Tên game> — <1 câu mô tả người chơi làm gì và vui ở đâu>
- **Vòng lặp cốt lõi (Core Loop):** Hành động → Phản hồi → Phần thưởng/Rủi ro → Lặp lại / Thắng-Thua
- **60 giây đầu tiên:** Vào trận làm gì ngay, cách người chơi hiểu luật không cần đọc văn bản dài
- **Hướng hình ảnh (Art Direction):**
  - Góc nhìn / Camera · Hình khối & bóng đổ · Bảng màu (nền / nhân vật / điểm nhấn / nguy hiểm)
  - 1 chi tiết đặc trưng riêng của game · Cấm dùng emoji làm đồ họa/UI
  - Nếu là game 3D: mặc định dựng thuần bằng **Mesh toán học + GLSL Shader** theo mục 5 của `02-gameplay-and-feel.md` (cấm dựng khối nón/cầu thô hoặc chờ `.glb`)
- **Điều khiển:** Phím Desktop + nút/chạm Mobile (nếu áp dụng)
- **Trong bản đầu (MVP):** 3–5 tính năng bắt buộc để chơi trọn ván
- **Để sau (Out of Scope / Cut):** Các tính năng nâng cao (Online, nhiều map, cửa hàng, xếp hạng...)
- **Tránh (Avoid):** Những thứ người dùng loại trừ hoặc không hợp phong cách Portal
```

**Nguyên tắc cắt phạm vi (Cut):** Mọi hệ thống không phục vụ trực tiếp Vòng lặp cốt lõi hoặc 60 giây đầu tiên đều đẩy sang mục *Để sau*. Không cắt những điểm người dùng đã nhấn mạnh thích giữ lại.

### Bước 3: Dựng khung chuẩn React Game Portal
- **Stack cố định:** React `19.2`, TypeScript `6.0` (strict, **không `any`**), Vite `5.4`, Tailwind CSS `3.4`, `motion/react` (**tuyệt đối không import `framer-motion`**), `@phosphor-icons/react`.
- **Cô lập tuyệt đối** trong `src/games/<TenGame>/` (không sửa code các game cũ):

```text
src/games/<TenGame>/
├── types.ts             # Interface strict, state & action/event
├── constants.ts         # Toàn bộ thông số gameplay & cân bằng
├── engine/              # Logic thuần TypeScript (gameReducer / sim / botAI)
├── hooks/               # Vòng lặp game, input bàn phím, đồng bộ state nhẹ
├── components/          # Lobby, HUD, màn chơi, modal hướng dẫn
└── <TenGame>.tsx        # Entry point có <Link to="/"> quay về Portal
```

- **Tích hợp vào Portal:**
  1. Thêm metadata vào `src/data/games.ts` (kiểm tra tổng `colSpan` mỗi hàng trên `md:grid-cols-3` bằng 3 để không hở ô trống Bento Grid).
  2. Thêm `<Route path="/<slug>" element={<TenGame />} />` trong `src/App.tsx`.
  3. Mọi nút bấm trong màn chơi gắn `onMouseDown={(e) => e.preventDefault()}` để không cướp focus phím `Space`.
