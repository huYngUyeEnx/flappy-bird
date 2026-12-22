# 03 — Multiplayer Online với Supabase Realtime

> Dùng khi **nâng cấp chế độ Online (tạo phòng / vào phòng bằng mã)** cho game trong Portal mà không cần Backend Server riêng, vẫn deploy tĩnh trên Vercel.

## 1. Cấu hình Supabase chuẩn Vite
- Chỉ dùng đúng 2 biến môi trường của Vite:
  - `import.meta.env.VITE_SUPABASE_URL`
  - `import.meta.env.VITE_SUPABASE_ANON_KEY`
- **Cấm tuyệt đối:**
  - Không dùng tiền tố `NEXT_PUBLIC_*` và không sửa `vite.config.ts` để mở tiền tố khác.
  - Không cài lại hay giữ import của `peerjs` (chỉ chạy thuần `@supabase/supabase-js`).
  - Không commit file `.env` / `.env.local` lên Git (kiểm tra đã nằm trong `.gitignore`).
- Khởi tạo singleton trong `engine/supabaseClient.ts`:
  - Trả về `null` nếu thiếu 1 trong 2 biến, đồng thời hiển thị thông báo rõ trên UI Online (không làm sập chế độ Offline).
  - Bật cấu hình nhẹ cho game thời gian thực: `auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }` và `realtime: { params: { eventsPerSecond: 20 } }`.

## 2. Kiến trúc Host-Authority
- **Phân vai rạch ròi để không bao giờ lệch trạng thái:**
  - **Máy Host (chủ phòng):** là nguồn sự thật duy nhất (`authoritative`). Chỉ Host chạy `gameReducer` / physics simulation, chạy `botAI`, sinh giá trị ngẫu nhiên (xúc xắc, xáo bài) và giữ mọi timer chuyển pha (`ROLLING`, `MOVING`, đếm giờ). Sau mỗi thay đổi, Host broadcast gói `SYNC_LOBBY` hoặc `SYNC_STATE`.
  - **Máy Client:** chỉ hiển thị state nhận từ Host và gửi yêu cầu `PLAYER_ACTION` (hoặc `INPUT_FRAME`) kèm `senderClientId` / `senderPlayerId`. Client không tự chạy reducer, không chạy bot, không chạy timer kết thúc pha.
- **Bảo vệ & Validate tại Host (không bao giờ tin Client):**
  - Chỉ chấp nhận danh sách action nằm trong `ALLOWED_CLIENT_ACTION_TYPES`.
  - Kiểm tra đúng người tới lượt (`senderPlayerId === currentPlayer.id`), không phải slot Bot, dữ liệu payload hợp lệ và trong giới hạn.
  - Kiểm tra sĩ số `slots.length < maxPlayers` trước khi nhận `JOIN_REQUEST`; nếu phòng đầy hoặc ván đã bắt đầu, gửi `JOIN_REJECTED` kèm lý do rõ để Client không bị treo trạng thái đang kết nối.
  - Xử lý `JOIN_REQUEST` theo kiểu **idempotent** (nếu cùng `senderClientId` gửi lại do mạng chậm thì trả về `JOIN_ACCEPTED` hiện tại, không tạo slot trùng).
- **Mã phòng & Tên kênh:**
  - Sinh mã 6 ký tự dễ đọc (loại bỏ `0/O`, `1/I`), đặt tên kênh theo prefix riêng từng game (`<ten-game>-room-<CODE>`).

## 3. Presence, Xử lý Rớt mạng & Cô lập Dữ liệu
- **Theo dõi kết nối bằng Supabase Presence:**
  - Đăng ký channel với `config: { broadcast: { self: false }, presence: { key: clientId } }` và gọi `channel.track({ role, name })` ngay khi `SUBSCRIBED`.
  - Lắng nghe sự kiện Presence `leave` / `sync` để phát hiện người thoát hoặc rớt mạng đáng tin cậy.
- **2 kịch bản mất kết nối bắt buộc phải xử lý:**
  1. **Host rời phòng / rớt mạng:** hiện modal thông báo rõ cho mọi Client và cung cấp nút thoát sạch về Lobby.
  2. **Client rời giữa ván:** đánh dấu slot mất kết nối trên HUD, ghi log rõ, và cho phép Host bấm chuyển slot đó sang **Bot AI** (hoặc dừng an toàn) để ván đấu không bị kẹt lượt.
- **Cô lập save Offline:** chế độ Online tuyệt đối không đọc hoặc ghi đè khóa `localStorage` của chế độ Offline.
- **Khóa điều khiển khi chưa tới lượt** (với game theo lượt): vô hiệu hóa nút hành động và phím tắt (`Space`), nhưng vẫn cho phép xem thông tin tham khảo (Sổ Đỏ, Hướng dẫn).

## 4. Cleanup React 19 StrictMode & Giới hạn Kiểm thử
- **Cleanup đầy đủ khi rời phòng hoặc unmount:**
  - Hủy toàn bộ `clearTimeout` / `clearInterval` (kể cả timer retry join và timeout join).
  - Xóa map ánh xạ `clientId → playerId` trong `useRef`.
  - Gọi `supabase.removeChannel(channel)` (fallback `channel.unsubscribe()` nếu client null) để tránh rò rỉ kết nối hoặc nhận sự kiện trùng khi StrictMode mount lại.
- **Lưu ý trung thực khi bàn giao:**
  - Chơi thử 1 máy hoặc test cùng Bot chỉ xác nhận luồng logic/UI chạy đúng, **không chứng minh** độ ổn định dưới độ trễ mạng thật hay khác Wi-Fi/4G — luôn ghi rõ điểm này trong mục chưa kiểm chứng khi bàn giao.
