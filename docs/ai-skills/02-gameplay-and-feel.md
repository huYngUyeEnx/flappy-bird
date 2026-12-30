# 02 — Kiến Trúc Gameplay, Cân Bằng & Game Feel

> Dùng khi **code logic game**, **nâng cấp cảm giác chơi (VFX/Audio/Animation)**, **tinh chỉnh độ khó/cân bằng**, hoặc **sửa bug hiển thị/vật lý**.

## 1. Tách Engine thuần khỏi UI & Three.js
- Mọi logic cốt lõi đặt trong `src/games/<TenGame>/engine/` (`gameReducer.ts`, `combatEngine.ts`, `botAI.ts`):
  - **Thuần TypeScript:** tuyệt đối không import `react`, `three`, không gọi `setTimeout`, không đọc DOM.
  - **Tất định (Deterministic):** xúc xắc, thứ tự bài hoặc seed RNG truyền từ ngoài vào qua tham số/payload để dễ tái hiện bug và mở rộng Online sau này.
  - **Giao tiếp 1 chiều qua Events:** Engine trả về `{ state, events }`. Lớp Scene/VFX, Sound và HUD lắng nghe `events` để phản ứng — UI không tự sửa trực tiếp state của Engine.
- **Game 3D dùng Three.js thuần qua `useRef`** (không cài `@react-three/fiber` để tránh xung đột React 19 / TS 6):
  - Vòng lặp render chạy trong `requestAnimationFrame` ở ngoài React.
  - Chỉ đẩy `snapshot` nhẹ vào `useState` với tần suất thấp (~15–20Hz) hoặc ngay khi đổi HP / Phase / Điểm / Lượt.
  - Cleanup `dispose()` đầy đủ mọi `geometry`, `material`, `texture`, `renderer` và `removeEventListener` khi unmount (an toàn cho React 19 StrictMode).

## 2. Data-Driven (`constants.ts`) & Cân bằng
- **Không hardcode số gameplay rải rác:** tốc độ, trọng lực, bán kính đấu trường, frame data (`startup / active / recovery`), sát thương, giá đất, tỷ lệ thuê đều nằm tập trung trong `constants.ts` kèm đơn vị rõ ràng (giây, mét, phần trăm).
- **Checklist kiểm tra cân bằng nhanh:**
  - *Chiến thuật áp đảo tuyệt đối:* có đòn/lựa chọn nào vừa nhanh vừa an toàn vừa sát thương cao hơn mọi lựa chọn khác không?
  - *Damage scaling:* chuỗi combo từ đòn thứ 2–3 trở đi nên giảm dần hệ số sát thương để vui tay nhưng không kết liễu trong 1 lần chạm.
  - *Nguồn tạo & điểm tiêu tài nguyên (Faucet/Sink):* tiền, stamina, năng lượng hoặc thanh Nộ phải có cách tiêu rõ ràng, tránh tích vô hạn hoặc kẹt phòng thủ mãi không vỡ.
  - *Bot AI công bằng:* luôn có độ trễ phản xạ tự nhiên (không đọc phím người chơi trước khi đòn ra), phân bậc rõ (Dễ / Vừa / Khó) bằng bảng tham số thay vì viết nhiều hàm lặp lại.

## 3. Vòng lặp thời gian & 4 lớp Game Feel
- **Giới hạn `dt` bắt buộc:** luôn kẹp `const dt = Math.min(0.05, Math.max(0.0001, rawDt))` để không vỡ vật lý hay xuyên biên khi người chơi chuyển tab rồi quay lại.
- **4 lớp tạo cảm giác chơi "đã tay":**
  1. **Input Buffer:** ghi nhận phím tấn công/nhảy bấm sớm ngay trước khi animation trước kết thúc để nối đòn mượt.
  2. **Hitstop & Slow-Motion:** đóng băng khung hình ngắn phân cấp theo lực va chạm (`40ms` đòn nhẹ → `85–130ms` đòn nặng/Parry/Special); slow-mo ngắn khi KO.
  3. **VFX dùng Object Pool:** khởi tạo sẵn pool mesh/material (tia lửa, sóng xung kích, vệt quét, bụi chân) và tái sử dụng bằng `.visible` thay vì tạo/xóa `Mesh` mỗi đòn gây giật FPS.
  4. **Âm thanh tổng hợp Web Audio API (`audio/soundEngine.ts`):** tự tổng hợp tiếng vút gió, va chạm, parry, chuông hiệp bằng Oscillator + Noise Buffer (không phụ thuộc file `.mp3` ngoài tránh 404/CORS), mở khóa `AudioContext` ở tương tác đầu tiên và có nút Mute lưu `localStorage`.

## 4. Quy tắc React 19, `motion/react` & Phím tắt
- **Tách 2 lớp DOM khi vừa định vị vừa có animation:**
  - *Lớp ngoài (Position Wrapper):* thẻ `<div>` thường, chỉ chịu trách nhiệm `position: absolute`, `left/top`, `translate(-50%, -50%)` và `z-index`. **Không gắn `motion`** hay `rotateX`/`scaleX` lên lớp này.
  - *Lớp trong (Sprite / Card):* gắn `motion/react`, counter-rotation 2.5D (`rotateX`), lật hướng (`scaleX`), hiệu ứng nhún nhảy. Làm vậy tránh việc `motion/react` ghi đè `transform` gây chồng khít các đối tượng lên tâm ô.
- **An toàn State trong React 19 StrictMode:**
  - Không đặt side-effects (`setScore`, `setTimeout`, `dispatch`, audio) bên trong callback updater `setState(prev => ...)`.
  - Tránh stale closure ở thao tác chuỗi nhanh: truyền trực tiếp state mới tính toán vào bước tiếp theo thay vì chờ state render lại.
- **Xử lý Input chuẩn:**
  - Đọc phím bằng `e.code` (ổn định với CapsLock và bộ gõ tiếng Việt Telex).
  - Gọi `e.preventDefault()` cho phím điều hướng/`Space` khi đang chơi; chặn `e.repeat` với thao tác một lần (đấm, đá, hard drop, nhảy).
  - Xóa sạch tập phím đang giữ khi `window.blur` để không kẹt nút di chuyển.
  - Mọi `<button>` trong màn chơi đều có `onMouseDown={(e) => e.preventDefault()}`.

## 5. Tiêu chuẩn Đồ họa 3D — Thuần Mesh Toán Học & GLSL Shader
- **Cấm dựng hình khối nguyên thủy thô:** Không dùng hình nón chồng làm cây, không ghép khối cầu bóng làm bụi cây/đá, không dùng vật liệu bệt cùng sương mù một màu. Mặc định dựng đẹp ngay bằng TypeScript + GLSL, không phụ thuộc hay chờ file `.glb`/`.hdr` ngoài.
- **Tách riêng module hình học & shader trong `scene/`:**
  - `scene/shaders/`: Hệ chiếu sáng nghệ thuật thống nhất (`sunlit(paint, light)` với bóng đổ sắc mát thay vì đen/nâu bùn, `hash21`/`noise2`/`fbm2`, Triplanar, Fresnel rim, height fog khớp đường chân trời).
  - **Cây & Bụi lá:** Cấm render lõi cầu/ellipsoid đặc lộ bên trong; dựng thân uốn cong/nhánh bằng toán học và rải 2 lớp thẻ cụm lá alpha-cutout (`InstancedMesh`, atlas `CanvasTexture` phủ 70–80%, radial canopy normals + gió rung).
  - **Đá & Địa hình:** Gọt mặt đa diện + displace + vân Voronoi dịu + rêu/đất hòa trộn bằng fBM mượt (cấm đường cắt phẳng). Cỏ 3D cong bậc 2 rải theo xoắn Phyllotaxis tạo thảm liền mạch.
  - **Bầu trời & Hạt GPU:** Sky dome shader có mây fBM, mặt trời/trăng/sao; hạt VFX dùng GPU shader bo tròn mềm (cấm `PointsMaterial` vuông thô) kèm fade gần camera.
- **Hiệu năng & Bóng đổ:** Tối đa **1 `DirectionalLight`** đổ bóng mềm (`PCFSoftShadowMap`), **cấm `castShadow = true` trên mọi `PointLight`**; ánh sáng lửa/đuốc truyền qua uniform shader hoặc `PointLight` không shadow; Bloom hậu kỳ đặt `threshold > 1.0` chỉ kích hoạt trên nguồn sáng HDR.
