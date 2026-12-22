# 🎮 React Game Portal (Micro-Games Collection)

Nền tảng web tổng hợp các mini-game được xây dựng bằng **React 19, TypeScript, Vite, Tailwind CSS và Motion**. Dự án được thiết kế theo kiến trúc **Multi-game Architecture** cô lập hoàn toàn từng trò chơi, giúp người mới dễ cài đặt/sử dụng và giúp lập trình viên hoặc AI Agent nhanh chóng đọc hiểu, bảo trì và mở rộng thêm game mới.

---

## 📑 Mục lục
1. [Công nghệ sử dụng](#-công-nghệ-sử-dụng)
2. [Danh sách trò chơi & Hướng dẫn chơi](#-danh-sách-trò-chơi--hướng-dẫn-chơi)
3. [Cài đặt & Chạy dự án (Dành cho người dùng / Dev)](#-cài-đặt--chạy-dự-án-dành-cho-người-dùng--dev)
4. [Cấu trúc thư mục toàn dự án](#-cấu-trúc-thư-mục-toàn-dự-án)
5. [Hướng dẫn cho AI Agent (Architecture & Conventions)](#-hướng-dẫn-cho-ai-agent-architecture--conventions)
6. [Lưu ý kỹ thuật & Deploy](#-lưu-ý-kỹ-thuật--deploy)

---

## 🛠 Công nghệ sử dụng

| Hạng mục | Thư viện / Công cụ |
| :--- | :--- |
| **Core** | React `19.2`, TypeScript `6.0`, Vite `5.4` |
| **Routing** | `react-router-dom` `7.16` |
| **Styling** | Tailwind CSS `3.4` (`postcss`, `autoprefixer`) |
| **Animation** | `motion` (`motion/react` `12.40`) |
| **Icons** | `@phosphor-icons/react` `2.1` |
| **Code Quality** | ESLint `9`, Prettier `3.8` |
| **Deploy** | Vercel (`vercel.json` cấu hình SPA rewrite) |

---

## 🕹 Danh sách trò chơi & Hướng dẫn chơi

Truy cập trang chủ `/` để xem giao diện **Portal Bento Grid** và chọn trò chơi:

### 1. Flappy Bird — *Space Odyssey* (`/flappy-bird`)
Phiên bản Flappy Bird phong cách không gian với cơ chế **Khiên Năng Lượng (Energy Shield)** và húc vỡ cột.
- **Điều khiển:**
  - `Click chuột` / `Chạm màn hình` / `Space`: Nhảy lên.
  - **Giữ** `Click chuột` / `Chạm màn hình` / `Space`: Bật **Khiên Năng Lượng** (tiêu hao thanh `Energy`).
- **Cơ chế nổi bật:**
  - Lách qua cột nguyên vẹn sẽ cộng `+1` điểm và hồi `+14%` thanh `Energy`.
  - Khi đang bật khiên và còn năng lượng, chạm vào cột sẽ **húc vỡ cột** kèm hiệu ứng rung màn hình thay vì thua.
  - Tự động scale khung hình (`400x600`) để tương thích cả Desktop lẫn Mobile.

### 2. Block Blast — *Arcade* (`/block-blast`)
Game xếp khối rơi tốc độ cao trên bảng `10x20` với 9 loại khối (`I, J, L, O, S, T, Z, DOT, MINI_L`), bóng dự đoán vị trí rơi (**Ghost Piece**), hệ thống **Combo**, **Level** tăng tốc dần và lưu **High Score** vào `localStorage` (`block_blast_high_score`).
- **Điều khiển bàn phím:**
  - `←` / `→` hoặc `A` / `D`: Di chuyển trái / phải.
  - `↑` hoặc `W`: Xoay khối (hỗ trợ wall-kick).
  - `↓` hoặc `S`: Rơi nhanh từng ô (Soft Drop, `+1` điểm/ô).
  - `Space`: Thả thẳng xuống đáy (Hard Drop, `+2` điểm/ô).
  - `P`: Tạm dừng / Tiếp tục (Pause / Resume).
  - `R`: Chơi lại từ đầu (Restart).
- **Điều khiển cảm ứng / chuột:** Hỗ trợ thanh nút bấm trực quan ngay trên màn hình (Trái, Phải, Xoay, Soft Drop, Hard Drop).

### 3. Snake (`#` — Coming Soon)
Đang là thẻ placeholder trong `src/data/games.ts`, sẵn sàng để phát triển tiếp.

---

## 🚀 Cài đặt & Chạy dự án (Dành cho người dùng / Dev)

### Yêu cầu môi trường
- **Node.js** `18+` (khuyến nghị `20+`)
- **npm** đi kèm Node.js

### Các bước khởi chạy
1. **Cài đặt dependencies:**
   ```bash
   npm install
   ```

2. **Chạy môi trường phát triển (Development):**
   ```bash
   npm run dev
   ```
   Mở trình duyệt tại `http://localhost:5173`.

3. **Các script có sẵn trong `package.json`:**
   | Lệnh | Mô tả |
   | :--- | :--- |
   | `npm run dev` | Chạy Vite dev server tại cổng mặc định `5173` |
   | `npm run build` | Build production vào thư mục `dist/` |
   | `npm run preview` | Xem trước bản build production cục bộ |
   | `npm run lint` | Kiểm tra lỗi code bằng ESLint |
   | `npm run prettier:fix` | Tự động format toàn bộ mã nguồn bằng Prettier |

---

## 📂 Cấu trúc thư mục toàn dự án

```text
flappy-bird/
├── public/                             # Tài nguyên tĩnh phục vụ trực tiếp từ root URL
│   ├── flappy-bird-bg.png              # Ảnh nền thẻ game Flappy Bird trên trang Portal
│   └── vite.svg
├── src/
│   ├── assets/                         # Tài nguyên tĩnh import trong module
│   ├── icon/                           # Ảnh nền & sprite cục bộ (ví dụ: spaceBg của Flappy Bird)
│   ├── data/
│   │   └── games.ts                    # Danh sách cấu hình tất cả game hiển thị trên trang Home
│   ├── pages/
│   │   └── Home.tsx                    # Trang chủ Game Portal (Bento Grid + Motion)
│   ├── games/                          # Thư mục cô lập toàn bộ mã nguồn từng game
│   │   ├── FlappyBird/
│   │   │   ├── FlappyBird.tsx          # Entry point: game loop, va chạm AABB, Energy Shield, input
│   │   │   ├── constants.ts            # Hằng số vật lý (GRAVITY, JUMP_STRENGTH, PIPE_GAP, kích thước)
│   │   │   ├── components/
│   │   │   │   ├── Bird.tsx            # Render nhân vật & hiệu ứng khiên
│   │   │   │   ├── Pipe.tsx            # Render cột trên/dưới & trạng thái vỡ (shattered)
│   │   │   │   └── GameOver.tsx        # Modal kết thúc & nút chơi lại
│   │   │   └── hooks/
│   │   │       ├── useBird.ts          # State vị trí Y, vận tốc, nhảy
│   │   │       ├── usePipes.ts         # Sinh cột, di chuyển cột, shatterPipe
│   │   │       ├── useBackground.ts    # Parallax offset cho nền
│   │   │       └── useGameLoop.ts      # Vòng lặp requestAnimationFrame theo delta time
│   │   └── BlockBlast/
│   │       ├── BlockBlast.tsx          # Entry point: layout, keyboard listener, pause/gameover UI
│   │       ├── constants.ts            # Kích thước bảng 10x20, 9 TETROMINOES, tốc độ & điểm số
│   │       ├── components/
│   │       │   ├── Board.tsx           # Render lưới, khối hiện tại, ghost piece, hiệu ứng xóa hàng
│   │       │   ├── NextPiece.tsx       # Panel hiển thị khối tiếp theo, điểm, high score, level, combo
│   │       │   ├── Controls.tsx        # Cụm nút điều khiển touch/click & gợi ý phím tắt
│   │       │   └── GameOver.tsx        # Modal kết thúc & nút Restart
│   │       └── hooks/
│   │           └── useBlockBlast.ts    # Toàn bộ logic game: spawn, collision, lock, line clear, hardDrop
│   ├── App.tsx                         # Khai báo React Router cho các trang & game
│   ├── main.tsx                        # Mount React App vào DOM
│   ├── index.css                       # Tailwind directives & global styles
│   ├── App.css
│   └── images.d.ts                     # Type declarations cho file ảnh
├── .agents/skills/                     # Bộ skill thiết kế & coding hỗ trợ AI Agent
├── index.html                          # HTML template của Vite
├── package.json                        # Dependencies & scripts
├── tsconfig.json / tsconfig.node.json  # Cấu hình TypeScript
├── tailwind.config.js / postcss.config.js
├── eslint.config.js                    # Cấu hình ESLint flat config
├── vite.config.ts                      # Cấu hình Vite
└── vercel.json                         # Rewrite mọi route SPA về `/` khi deploy Vercel
```

---

## 🤖 Hướng dẫn cho AI Agent (Architecture & Conventions)

Phần này giúp các AI Agent đọc hiểu nhanh bối cảnh dự án và tuân thủ đúng chuẩn khi chỉnh sửa hoặc mở rộng tính năng.

### 1. Kiến trúc cốt lõi & Tính cô lập (Isolation)
- **Mỗi game là một module độc lập** nằm trong `src/games/<GameName>/`.
- Mọi state, custom hook, UI component, hằng số và logic game phải nằm gọn trong thư mục của game đó. Không đẩy logic đặc thù của một game ra thư mục dùng chung.
- **Routing tập trung** tại `src/App.tsx`:
  - `/` -> `Home`
  - `/flappy-bird` -> `FlappyBird`
  - `/block-blast` -> `BlockBlast`
- **Metadata tập trung** tại `src/data/games.ts` qua interface `Game`:
  ```ts
  export interface Game {
    id: string;
    name: string;
    path: string;        // Dùng "#" cho game Coming Soon
    description: string;
    category: string;
    colSpan: string;     // Tailwind grid span cho Bento Grid ở Home.tsx
    image?: string;      // Đường dẫn ảnh trong public/ (tùy chọn)
  }
  ```

### 2. Quy trình 4 bước để thêm một Game mới
1. **Tạo thư mục game:** Tạo `src/games/<TenGame>/` gồm `components/`, `hooks/`, `constants.ts` và entry point `src/games/<TenGame>/<TenGame>.tsx`.
2. **Xây dựng Entry Point:** Component chính export default, tự quản lý vòng lặp game, input bàn phím/cảm ứng, trạng thái pause/gameover và có nút quay về trang chủ (`<Link to="/">`).
3. **Đăng ký dữ liệu Portal:** Thêm object mới vào mảng `games` trong `src/data/games.ts` (hoặc cập nhật thẻ `snake` nếu triển khai game Snake).
4. **Khai báo Route:** Import entry point vào `src/App.tsx` và thêm `<Route path="/<duong-dan>" element={<TenGame />} />`.

### 3. Nguyên tắc Thiết kế UI (Design System)
- **Bảng màu nền:** Dark Monochrome (`bg-[#0a0a0a]` hoặc `bg-zinc-950`), viền mỏng tương phản thấp (`border-zinc-800`).
- **Trang Portal (`Home.tsx`):** Lưới Bento bất đối xứng (`grid-cols-1 md:grid-cols-3 gap-px bg-zinc-800`), hiệu ứng stagger/hover dùng `motion/react`.
- **Icons:** Ưu tiên dùng bộ icon từ `@phosphor-icons/react` để giữ sự đồng nhất.
- **Responsive:** Mọi game cần chơi được bằng cả bàn phím (Desktop) và chuột/cảm ứng (Mobile).

### 4. Nguyên tắc Code & React State cần lưu ý
- **Tránh Stale Closure trong game loop / action nhanh:** Khi thực hiện hành động thay đổi vị trí rồi khóa khối ngay (ví dụ `hardDrop` trong `useBlockBlast.ts`), truyền trực tiếp state mới (`droppedPiece`) vào hàm `lockPiece(pieceToLock)` thay vì `setState` rồi gọi `setTimeout` đọc state cũ.
- **Không đặt side-effects trong state updater:** Không gọi `setScore`, `setLines`, `setTimeout` bên trong callback `setBoard(prev => ...)` để tránh chạy nhân đôi trong React StrictMode.
- **Truyền board mới nhất khi spawn:** Khi khóa khối hoặc `restart()`, truyền trực tiếp `newBoard` / `emptyBoard` vào `spawnPiece(..., boardOverride)` để kiểm tra Game Over chính xác.
- **Xử lý phím & focus nút bấm:** Dùng `e.preventDefault()` cho các phím điều hướng/Space, chặn `e.repeat` với thao tác tức thì như Hard Drop, và dùng `onMouseDown={(e) => e.preventDefault()}` trên nút bấm game để tránh focus nút làm xung đột phím `Space`.

### 5. AI Skills có sẵn trong workspace
Thư mục `.agents/skills/` chứa các skill hỗ trợ thiết kế và sinh code UI (như `design-taste-frontend`, `high-end-visual-design`, `minimalist-ui`, `redesign-existing-projects`, `full-output-enforcement`, ...). AI có thể tham khảo khi thiết kế giao diện game mới hoặc nâng cấp UI.

---

## 📌 Lưu ý kỹ thuật & Deploy

- **Deploy Vercel:** File `vercel.json` đã cấu hình rewrite mọi đường dẫn `(.*)` về `/`, đảm bảo reload trực tiếp tại `/flappy-bird` hoặc `/block-blast` không bị lỗi 404.
- **Kiểm tra Build vs TypeScript:**
  - `npm run build` chạy `vite build` (không chạy `tsc`).
  - Khi chạy `npx tsc --noEmit`, hiện còn một số cảnh báo/lỗi TypeScript cũ (unused imports và implicit `any`) trong `src/games/FlappyBird/`, `src/pages/Home.tsx` và `src/main.tsx`. Khi chỉnh sửa các file mới hoặc thư mục `BlockBlast`, cần đảm bảo không phát sinh thêm lỗi TypeScript.

---

## AI Skills nội bộ

Thư mục `docs/ai-skills/` chứa 4 hướng dẫn ngắn gọn chuẩn hóa quy trình làm game cho dự án này. **AI Agent chỉ đọc đúng file tương ứng với loại công việc đang làm (không load cả 4 file cùng lúc):**

| Loại công việc | File cần đọc |
| :--- | :--- |
| Lên ý tưởng, chốt brief, dựng khung game mới chuẩn Portal | `docs/ai-skills/01-new-game-brief.md` |
| Code logic engine, cân bằng thông số, VFX/Audio/Game Feel, sửa lỗi `motion`/phím | `docs/ai-skills/02-gameplay-and-feel.md` |
| Xây hoặc sửa chế độ Online Multiplayer với Supabase Realtime | `docs/ai-skills/03-multiplayer-supabase.md` |
| Kiểm tra trực quan (Visual QA), kiểm lỗi build/console và viết thẻ bàn giao | `docs/ai-skills/04-visual-qa-handover.md` |
