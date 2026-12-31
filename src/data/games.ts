export interface Game {
  id: string;
  name: string;
  path: string;
  description: string;
  category: string;
  colSpan: string;
  image?: string;
}

export const games: Game[] = [
  {
    id: "flappy-bird",
    name: "Flappy Bird",
    path: "/flappy-bird",
    description: "A classic test of patience and timing.",
    category: "Arcade",
    colSpan: "col-span-1 md:col-span-2 lg:col-span-2",
    image: "/flappy-bird-bg.png",
  },
  {
    id: "block-blast",
    name: "Block Blast",
    path: "/block-blast",
    description: "Falling blocks puzzle. Fit, drop, and clear lines!",
    category: "Puzzle",
    colSpan: "col-span-1",
  },
  {
    id: "monopoly",
    name: "Cờ Tỷ Phú",
    path: "/monopoly",
    description: "Board game bất động sản 40 ô địa danh Việt Nam. Chơi Pass & Play hoặc đấu Bot AI.",
    category: "Board",
    colSpan: "col-span-1 md:col-span-2",
  },
  {
    id: "street-duel",
    name: "Street Duel 3D",
    path: "/street-duel",
    description: "Đối kháng 3D góc phố khóa mục tiêu xoay vòng 360°. Đấu Bot AI hoặc 2 người chung bàn phím.",
    category: "3D FIGHTER",
    colSpan: "col-span-1",
  },
  {
    id: "chess",
    name: "Cờ Vua (Chess)",
    path: "/chess",
    description: "Cờ Vua chuẩn luật FIDE với Bot AI 4 cấp độ chạy Web Worker, đồng hồ thi đấu và chơi 2 người.",
    category: "STRATEGY",
    colSpan: "col-span-1",
  },
  {
    id: "misty-ridge",
    name: "Sương Rừng (Misty Ridge)",
    path: "/misty-ridge",
    description: "Sinh tồn 3D rừng thông sương mù nhìn xuống chân trời đô thị. Chặt gỗ dựng Lửa trại, hỗ trợ FPS/TPS.",
    category: "3D SURVIVAL",
    colSpan: "col-span-1",
  },
  {
    id: "beast-rush",
    name: "Linh Thú Tốc Chiến (Beast Rush)",
    path: "/beast-rush",
    description: "Đua linh thú 3D tốc độ cao qua 4 quần xã 2.600m: Đồi Rừng, Vực Nhảy, Hầm Anh Đào & Cầu Biển Ngọc. Tiến hóa & Bộc Phá 385 km/h.",
    category: "3D RACER",
    colSpan: "col-span-1 md:col-span-2",
  },
  {
    id: "snake",
    name: "Snake",
    path: "#",
    description: "Eat, grow, survive. (Coming Soon)",
    category: "Arcade",
    colSpan: "col-span-1",
  },
];
