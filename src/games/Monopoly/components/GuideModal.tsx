import React, { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowRight,
  BookOpen,
  Coins,
  CursorClick,
  DiceFive,
  Drop,
  Key,
  Lightning,
  LockSimple,
  Prohibit,
  Sparkle,
  Train,
  Warning,
  X,
} from "@phosphor-icons/react";

import { DEFAULT_GAME_SETTINGS } from "../constants";
import { GameSettings } from "../types";

type GuideTab = "basics" | "property" | "jail" | "controls";

interface GuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings?: GameSettings;
  activeRuleBadges?: string[];
}

const CHAPTERS: ReadonlyArray<{
  id: GuideTab;
  num: string;
  label: string;
}> = [
  { id: "basics", num: "01", label: "Vòng chơi & Xúc xắc" },
  { id: "property", num: "02", label: "Đất, Nhà & Tiền thuê" },
  { id: "jail", num: "03", label: "Tù, Cầm cố & Phá sản" },
  { id: "controls", num: "04", label: "Điều khiển & Mẹo" },
];

const PIP_MAP: Record<number, readonly number[]> = {
  2: [0, 8],
  4: [0, 2, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

/** Crisp miniature resin die face for rulebook diagrams */
function MiniDieFace({ value }: { value: 2 | 4 | 6 }) {
  const pips = PIP_MAP[value];
  return (
    <span className="inline-grid grid-cols-3 grid-rows-3 place-items-center w-7 h-7 p-1 rounded-[6px] bg-[#faf7ef] border border-[#c8bfab] border-b-[2.5px] border-b-[#a89e8a] shadow-sm shrink-0">
      {Array.from({ length: 9 }).map((_, idx) => (
        <span
          key={idx}
          className={`w-1.5 h-1.5 rounded-full ${
            pips.includes(idx) ? "bg-[#1c1917]" : "opacity-0"
          }`}
        />
      ))}
    </span>
  );
}

/** Raised physical 3D keycap badge */
function Keycap({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="inline-flex items-center justify-center min-w-[68px] px-2.5 py-1.5 rounded-lg bg-[#faf7ef] text-[#1c1917] border border-[#c7bfb0] border-b-[4px] border-b-[#a39884] shadow-[0_2px_4px_rgba(28,25,23,0.12)] font-mono text-xs font-extrabold tracking-tight shrink-0">
      {children}
    </kbd>
  );
}

export const GuideModal: React.FC<GuideModalProps> = ({
  isOpen,
  onClose,
  settings = DEFAULT_GAME_SETTINGS,
  activeRuleBadges = [],
}) => {
  const [activeTab, setActiveTab] = useState<GuideTab>("basics");

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="monopoly-rulebook-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={onClose}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 12 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Sổ tay luật chơi Cờ Tỷ Phú"
            className="relative w-full max-w-[780px] max-h-[88dvh] bg-[#f4f0e6] text-[#1c1917] rounded-2xl border-2 border-[#c8bfab] shadow-[0_8px_0_0_#a69c87,0_32px_80px_rgba(0,0,0,0.8)] flex flex-col md:flex-row overflow-hidden"
          >
            {/* Inner Classic Bronze/Gold Double Frame */}
            <div className="pointer-events-none absolute inset-2 rounded-xl border border-[#b89f6d]/55 z-20" />
            <div className="pointer-events-none absolute inset-[11px] rounded-[10px] border border-[#b89f6d]/25 z-20" />

            {/* LEFT COLUMN: BOOK SPINE SIDEBAR (~220px on Desktop) */}
            <aside className="relative z-10 w-full md:w-[228px] shrink-0 bg-[#eae2cf] border-b md:border-b-0 md:border-r border-[#cfc5b0] md:shadow-[inset_-10px_0_16px_-12px_rgba(28,25,23,0.22)] p-4 sm:p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-center justify-between md:block">
                  <div>
                    <div className="flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase tracking-[0.2em] text-[#78716c]">
                      <BookOpen size={13} weight="bold" className="text-[#1e2d24]" />
                      <span>Tabletop Edition</span>
                    </div>
                    <h2 className="text-base sm:text-lg font-extrabold tracking-tight text-[#1c1917] mt-1 leading-tight">
                      SỔ TAY LUẬT CHƠI
                    </h2>
                  </div>

                  {/* Mobile Close Button */}
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={onClose}
                    aria-label="Đóng sổ tay"
                    className="md:hidden p-1.5 rounded-lg text-[#57534e] hover:text-[#1c1917] hover:bg-[#ddd3bc] transition-colors"
                  >
                    <X size={18} weight="bold" />
                  </button>
                </div>

                {/* Vertical Chapter Nav (scrollable horizontal on tiny mobile, vertical stack on md+) */}
                <nav
                  aria-label="Mục lục luật chơi"
                  className="mt-4 grid grid-cols-2 md:grid-cols-1 gap-1.5"
                >
                  {CHAPTERS.map((ch) => {
                    const isActive = activeTab === ch.id;
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => setActiveTab(ch.id)}
                        className={`group relative text-left px-3 py-2.5 rounded-lg transition-all flex items-center gap-2.5 ${
                          isActive
                            ? "bg-[#f4f0e6] text-[#1c1917] shadow-[0_2px_8px_rgba(28,25,23,0.08)]"
                            : "text-[#57534e] hover:text-[#1c1917] hover:bg-[#e1d8c3]"
                        }`}
                      >
                        {/* Active Deep Moss Green Spine Bar */}
                        {isActive && (
                          <motion.span
                            layoutId="rulebook-active-bar"
                            transition={{
                              type: "spring",
                              stiffness: 420,
                              damping: 32,
                            }}
                            className="absolute left-0 top-1.5 bottom-1.5 w-[3.5px] rounded-r-full bg-[#1e2d24]"
                          />
                        )}
                        <span
                          className={`font-mono text-[11px] font-extrabold shrink-0 ${
                            isActive ? "text-[#1e2d24]" : "text-[#8c8270]"
                          }`}
                        >
                          {ch.num}
                        </span>
                        <span
                          className={`text-xs leading-snug ${
                            isActive ? "font-bold text-[#1c1917]" : "font-medium"
                          }`}
                        >
                          {ch.label}
                        </span>
                      </button>
                    );
                  })}
                </nav>
              </div>

              {/* Subtle Book Colophon (Desktop) */}
              <div className="hidden md:block pt-3 border-t border-[#d5ccb6] text-[10.5px] font-mono text-[#78716c] leading-relaxed">
                <div>40 ô địa danh Việt Nam</div>
                <div className="text-[#968c7a]">2–8 người · Offline &amp; Online</div>
              </div>
            </aside>

            {/* RIGHT COLUMN: EDITORIAL CONTENT PAGE */}
            <div className="relative z-10 flex-1 flex flex-col min-w-0 min-h-0">
              {/* Top Right Close Button (Desktop) */}
              <div className="hidden md:flex items-center justify-between px-7 pt-5 pb-2">
                <span className="text-[10.5px] font-mono font-bold uppercase tracking-[0.2em] text-[#8c8270]">
                  Chương {CHAPTERS.find((c) => c.id === activeTab)?.num} / 04
                </span>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={onClose}
                  aria-label="Đóng sổ tay"
                  className="p-1.5 rounded-lg text-[#57534e] hover:text-[#1c1917] hover:bg-[#e7dfd0] transition-colors"
                >
                  <X size={18} weight="bold" />
                </button>
              </div>

              {/* Animated Rulebook Page Content */}
              <div className="flex-1 overflow-y-auto px-5 py-4 md:px-7 md:pt-1 md:pb-5">
                {/* Active House Rules Strip (shown when custom rules differ from default) */}
                {activeRuleBadges.length > 0 && (
                  <div className="mb-4 px-3 py-2 rounded-xl bg-[#d49e1c]/15 border border-[#d49e1c]/45 flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] font-mono font-extrabold uppercase tracking-wider text-[#92400e] mr-1">
                      Luật bàn này:
                    </span>
                    {activeRuleBadges.map((badge) => (
                      <span
                        key={badge}
                        className="text-[10.5px] font-mono font-bold px-2 py-0.5 rounded bg-[#faf7ef] border border-[#cfc6b4] text-[#1c1917]"
                      >
                        {badge}
                      </span>
                    ))}
                  </div>
                )}

                <AnimatePresence mode="wait">
                  {/* ======================================================== */}
                  {/* TAB 01: VÒNG CHƠI & XÚC XẮC */}
                  {/* ======================================================== */}
                  {activeTab === "basics" && (
                    <motion.div
                      key="tab-basics"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                      className="flex flex-col gap-5"
                    >
                      <div>
                        <h3 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#1c1917]">
                          Vòng chơi &amp; Xúc xắc
                        </h3>
                        <p className="text-xs sm:text-sm text-[#44403c] mt-1 leading-relaxed">
                          Thâu tóm địa danh, thu tiền thuê và trở thành tỷ phú
                          duy nhất không phá sản trên bàn cờ.
                        </p>
                      </div>

                      {/* Goal & Starting Capital + Mini GO Tile Strip */}
                      <div className="flex flex-col sm:flex-row items-stretch gap-3">
                        {/* Starting Cash Bill Badge */}
                        <div className="flex-1 rounded-xl bg-[#1e2d24] text-[#faf7ef] p-3.5 border border-[#142019] flex items-center justify-between gap-3">
                          <div>
                            <span className="text-[10px] font-mono uppercase tracking-[0.16em] text-[#a7c4b5] block">
                              Vốn khởi điểm
                            </span>
                            <span className="text-2xl font-mono font-extrabold tracking-tight text-[#f4f0e6]">
                              ${settings.startingMoney.toLocaleString()}
                            </span>
                          </div>
                          <span className="text-[11px] font-mono px-2.5 py-1 rounded-md bg-white/10 text-[#d4a84f] font-bold">
                            Mỗi người
                          </span>
                        </div>

                        {/* Authentic Mini GO Tile */}
                        <div className="sm:w-[190px] rounded-xl bg-[#ebe2cd] border-2 border-[#c8bfab] p-3 flex items-center justify-between gap-2.5 shadow-sm">
                          <div className="flex flex-col">
                            <span className="text-[10px] font-mono font-extrabold uppercase tracking-wider text-[#1c1917]">
                              XUẤT PHÁT
                            </span>
                            <span className="text-lg font-mono font-extrabold text-[#2b7a4b] leading-tight">
                              +${settings.goSalary}
                            </span>
                            <span className="text-[10px] text-[#57534e]">
                              {settings.doubleGoOnLand
                                ? `Đáp trúng ×2 (+$${settings.goSalary * 2})`
                                : "Mỗi lần đi qua"}
                            </span>
                          </div>
                          <span className="w-9 h-9 rounded-lg bg-[#2b7a4b]/15 border border-[#2b7a4b]/30 text-[#2b7a4b] flex items-center justify-center shrink-0">
                            <ArrowRight size={20} weight="bold" />
                          </span>
                        </div>
                      </div>

                      {/* Hairline Divider */}
                      <div className="border-t border-[#d6ccb8]" />

                      {/* Visual Doubles Rule Diagram */}
                      <div className="flex flex-col gap-3">
                        <span className="text-[10.5px] font-mono font-bold uppercase tracking-[0.18em] text-[#78716c]">
                          Luật Đổ Đôi (Hai mặt giống nhau)
                        </span>

                        {/* 1x Doubles -> Extra Turn */}
                        <div className="rounded-xl bg-[#faf7ef] border border-[#d6ccb8] p-3.5 flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-2">
                            <MiniDieFace value={4} />
                            <MiniDieFace value={4} />
                            <ArrowRight
                              size={16}
                              weight="bold"
                              className="text-[#8c8270] mx-1"
                            />
                            <span className="px-2.5 py-1 rounded-md bg-[#2b7a4b]/15 border border-[#2b7a4b]/30 text-[#166534] text-xs font-bold">
                              Tung tiếp 1 lượt
                            </span>
                          </div>
                          <span className="text-xs text-[#57534e]">
                            Sau khi xong hành động ô vừa đáp
                          </span>
                        </div>

                        {/* 3x Consecutive Doubles -> Jail */}
                        <div className="rounded-xl bg-[#c43536]/8 border border-[#c43536]/30 p-3.5 flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#faf7ef] border border-[#d6ccb8] font-mono text-[11px] font-extrabold text-[#1c1917]">
                              <MiniDieFace value={2} />
                              <span className="text-[#78716c] px-0.5">×3</span>
                            </span>
                            <ArrowRight
                              size={16}
                              weight="bold"
                              className="text-[#c43536]"
                            />
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#c43536] text-[#faf7ef] text-xs font-bold">
                              <LockSimple size={13} weight="bold" />
                              <span>Vào Tù (Ô #10)</span>
                            </span>
                          </div>
                          <span className="text-xs text-[#7f1d1d] font-medium">
                            3 lần liên tiếp · Không nhận $200
                          </span>
                        </div>
                      </div>
                    </motion.div>
                  )}

                  {/* ======================================================== */}
                  {/* TAB 02: ĐẤT, NHÀ & TIỀN THUÊ */}
                  {/* ======================================================== */}
                  {activeTab === "property" && (
                    <motion.div
                      key="tab-property"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                      className="flex flex-col gap-5"
                    >
                      <div>
                        <h3 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#1c1917]">
                          Đất, Nhà &amp; Tiền thuê
                        </h3>
                        <p className="text-xs sm:text-sm text-[#44403c] mt-1">
                          Sở hữu đủ bộ cùng màu để nhân đôi tiền thuê và xây
                          công trình thu lợi nhuận tối đa.
                        </p>
                      </div>

                      {/* Horizontal Upgrade Progression Diagram */}
                      <div className="rounded-xl bg-[#faf7ef] border border-[#d6ccb8] p-4">
                        <span className="text-[10px] font-mono font-bold uppercase tracking-[0.18em] text-[#78716c] block mb-3">
                          Lộ trình nâng cấp bất động sản
                        </span>

                        <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2">
                          {/* Step 1: Complete Color Set */}
                          <div className="flex flex-col items-center text-center gap-1.5 flex-1 min-w-[82px]">
                            <div className="flex items-center -space-x-1.5 h-8">
                              {[0, 1, 2].map((i) => (
                                <span
                                  key={i}
                                  className="w-5 h-7 rounded-[3px] bg-[#f4f0e6] border border-[#1c1917]/30 overflow-hidden flex flex-col shadow-sm"
                                >
                                  <span className="h-2 w-full bg-[#c43536]" />
                                </span>
                              ))}
                            </div>
                            <span className="text-[11px] font-bold text-[#1c1917] leading-tight">
                              Đủ bộ màu
                            </span>
                          </div>

                          <ArrowRight
                            size={15}
                            weight="bold"
                            className="text-[#a89f8d] shrink-0"
                          />

                          {/* Step 2: 2x Base Rent */}
                          <div className="flex flex-col items-center text-center gap-1.5 flex-1 min-w-[74px]">
                            <span className="h-8 px-2.5 rounded-lg bg-[#d49e1c]/20 border border-[#d49e1c]/50 text-[#92400e] font-mono text-sm font-extrabold flex items-center justify-center">
                              ×2
                            </span>
                            <span className="text-[11px] font-bold text-[#1c1917] leading-tight">
                              Thuê đất trống
                            </span>
                          </div>

                          <ArrowRight
                            size={15}
                            weight="bold"
                            className="text-[#a89f8d] shrink-0"
                          />

                          {/* Step 3: 1-4 Green 3D Houses */}
                          <div className="flex flex-col items-center text-center gap-1.5 flex-1 min-w-[92px]">
                            <div className="h-8 flex items-center justify-center gap-1">
                              {[0, 1, 2, 3].map((i) => (
                                <span
                                  key={i}
                                  className="w-3.5 h-3.5 rounded-[2px] bg-gradient-to-b from-[#4ade80] via-[#16a34a] to-[#15803d] border border-[#14532d] shadow-[0_2px_0_#14532d]"
                                />
                              ))}
                            </div>
                            <span className="text-[11px] font-bold text-[#1c1917] leading-tight">
                              1–4 Nhà xanh
                            </span>
                          </div>

                          <ArrowRight
                            size={15}
                            weight="bold"
                            className="text-[#a89f8d] shrink-0"
                          />

                          {/* Step 4: Red 3D Hotel */}
                          <div className="flex flex-col items-center text-center gap-1.5 flex-1 min-w-[82px]">
                            <div className="h-8 flex items-center justify-center">
                              <span className="w-8 h-5 rounded-[3px] bg-gradient-to-b from-[#ef4444] to-[#b91c1c] border border-[#7f1d1d] shadow-[0_2.5px_0_#7f1d1d] flex items-center justify-around px-1">
                                <span className="w-1 h-1.5 bg-[#fde68a] rounded-[0.5px]" />
                                <span className="w-1 h-1.5 bg-[#fde68a] rounded-[0.5px]" />
                                <span className="w-1 h-1.5 bg-[#fde68a] rounded-[0.5px]" />
                              </span>
                            </div>
                            <span className="text-[11px] font-bold text-[#991b1b] leading-tight">
                              Khách sạn đỏ
                            </span>
                          </div>
                        </div>

                        <p className="text-[11px] text-[#57534e] mt-3 pt-2.5 border-t border-[#e5decb]">
                          Lưu ý: Bắt buộc <strong>xây đều</strong> giữa các ô
                          cùng bộ màu và không có ô nào trong bộ đang cầm cố.
                        </p>
                      </div>

                      {/* Hairline Divider */}
                      <div className="border-t border-[#d6ccb8]" />

                      {/* Compact 2-Row Comparison Table: Railroads & Utilities */}
                      <div className="flex flex-col gap-2.5">
                        <span className="text-[10.5px] font-mono font-bold uppercase tracking-[0.18em] text-[#78716c]">
                          Tài sản đặc biệt (Không xây nhà)
                        </span>

                        <div className="rounded-xl border border-[#d6ccb8] bg-[#faf7ef] divide-y divide-[#e2dccf] overflow-hidden">
                          {/* Row 1: Railroads */}
                          <div className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                            <div className="flex items-center gap-2.5">
                              <span className="w-8 h-8 rounded-lg bg-[#292524] text-[#faf7ef] flex items-center justify-center shrink-0">
                                <Train size={16} weight="fill" />
                              </span>
                              <div>
                                <div className="text-xs font-bold text-[#1c1917]">
                                  Hệ thống Nhà Ga (4 ga)
                                </div>
                                <div className="text-[11px] text-[#57534e]">
                                  Tăng gấp đôi theo số ga sở hữu
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-1 font-mono text-[11px] font-extrabold">
                              {[25, 50, 100, 200].map((val, idx) => (
                                <span
                                  key={val}
                                  className="px-2 py-1 rounded-md bg-[#ebe4d3] border border-[#d6ccb8] text-[#1c1917]"
                                >
                                  {idx + 1}G: ${val}
                                </span>
                              ))}
                            </div>
                          </div>

                          {/* Row 2: Utilities */}
                          <div className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                            <div className="flex items-center gap-2.5">
                              <span className="w-8 h-8 rounded-lg bg-[#e8dfcb] border border-[#cfc6b4] flex items-center justify-center gap-0.5 shrink-0">
                                <Lightning
                                  size={13}
                                  weight="fill"
                                  className="text-[#b45309]"
                                />
                                <Drop
                                  size={13}
                                  weight="fill"
                                  className="text-[#0369a1]"
                                />
                              </span>
                              <div>
                                <div className="text-xs font-bold text-[#1c1917]">
                                  Điện EVN &amp; Nước SAWACO
                                </div>
                                <div className="text-[11px] text-[#57534e]">
                                  Tính theo tổng 2 xúc xắc vừa tung
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 font-mono text-[11px] font-extrabold">
                              <span className="px-2.5 py-1 rounded-md bg-[#ebe4d3] border border-[#d6ccb8] text-[#1c1917]">
                                1 CT: ×4
                              </span>
                              <span className="px-2.5 py-1 rounded-md bg-[#1e2d24] text-[#faf7ef]">
                                2 CT: ×10
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  )}

                  {/* ======================================================== */}
                  {/* TAB 03: TÙ, CẦM CỐ & PHÁ SẢN */}
                  {/* ======================================================== */}
                  {activeTab === "jail" && (
                    <motion.div
                      key="tab-jail"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                      className="flex flex-col gap-5"
                    >
                      <div>
                        <h3 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#1c1917]">
                          Tù, Cầm cố &amp; Phá sản
                        </h3>
                        <p className="text-xs sm:text-sm text-[#44403c] mt-1">
                          Cách thoát Nhà Tù, xoay vòng vốn bằng cầm cố và xử lý
                          khi chạm ngưỡng nợ.
                        </p>
                      </div>

                      {/* 3 Ways Out of Jail (3 Crisp Horizontal Pills) */}
                      <div className="flex flex-col gap-2.5">
                        <span className="text-[10.5px] font-mono font-bold uppercase tracking-[0.18em] text-[#78716c]">
                          3 cách ra khỏi Nhà Tù (Tối đa 3 lượt)
                        </span>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <div className="px-3 py-2.5 rounded-xl bg-[#faf7ef] border border-[#d6ccb8] flex items-center gap-2">
                            <DiceFive
                              size={18}
                              weight="fill"
                              className="text-[#2b7a4b] shrink-0"
                            />
                            <div>
                              <div className="text-xs font-extrabold text-[#1c1917]">
                                Đổ đôi
                              </div>
                              <div className="text-[10.5px] text-[#57534e]">
                                Miễn phí &amp; đi ngay
                              </div>
                            </div>
                          </div>

                          <div className="px-3 py-2.5 rounded-xl bg-[#faf7ef] border border-[#d6ccb8] flex items-center gap-2">
                            <Coins
                              size={18}
                              weight="fill"
                              className="text-[#b45309] shrink-0"
                            />
                            <div>
                              <div className="text-xs font-extrabold text-[#1c1917]">
                                Trả ${settings.jailBail}
                              </div>
                              <div className="text-[10.5px] text-[#57534e]">
                                Bảo lãnh trước khi tung
                              </div>
                            </div>
                          </div>

                          <div className="px-3 py-2.5 rounded-xl bg-[#faf7ef] border border-[#d6ccb8] flex items-center gap-2">
                            <Key
                              size={18}
                              weight="fill"
                              className="text-[#234278] shrink-0"
                            />
                            <div>
                              <div className="text-xs font-extrabold text-[#1c1917]">
                                Thẻ Miễn Tù
                              </div>
                              <div className="text-[10.5px] text-[#57534e]">
                                Từ Cơ Hội / Khí Vận
                              </div>
                            </div>
                          </div>
                        </div>
                        <p className="text-[11px] text-[#57534e]">
                          Hết lượt thứ 3 không đổ đôi sẽ bắt buộc đóng phạt{" "}
                          <strong className="font-mono text-[#1c1917]">
                            ${settings.jailBail}
                          </strong>{" "}
                          và di chuyển theo số xúc xắc vừa tung.
                        </p>
                      </div>

                      {/* Hairline Divider */}
                      <div className="border-t border-[#d6ccb8]" />

                      {/* Mortgage Ratio Visual Bar */}
                      <div className="flex flex-col gap-2">
                        <span className="text-[10.5px] font-mono font-bold uppercase tracking-[0.18em] text-[#78716c]">
                          Tỷ lệ Cầm cố &amp; Chuộc đất
                        </span>

                        <div className="rounded-xl bg-[#faf7ef] border border-[#d6ccb8] p-3.5 flex flex-col gap-2.5">
                          <div className="flex items-center gap-2 text-xs font-mono font-extrabold">
                            <div className="flex-1">
                              <div className="flex justify-between mb-1">
                                <span className="text-[#92400e]">
                                  Cầm cố nhận
                                </span>
                                <span className="text-[#92400e]">+50%</span>
                              </div>
                              <div className="h-2.5 w-full rounded-full bg-[#e5decb] overflow-hidden">
                                <div className="h-full w-[50%] rounded-full bg-[#d49e1c]" />
                              </div>
                            </div>

                            <div className="flex-1">
                              <div className="flex justify-between mb-1">
                                <span className="text-[#1c1917]">
                                  Chuộc lại trả
                                </span>
                                <span className="text-[#1c1917]">-55%</span>
                              </div>
                              <div className="h-2.5 w-full rounded-full bg-[#e5decb] overflow-hidden">
                                <div className="h-full w-[55%] rounded-full bg-[#1e2d24]" />
                              </div>
                            </div>
                          </div>
                          <p className="text-[11px] text-[#57534e]">
                            Đất đang cầm cố <strong>không thu tiền thuê</strong>{" "}
                            và phải bán hết nhà trong cùng bộ màu trước khi cầm.
                          </p>
                        </div>
                      </div>

                      {/* Brick-Red Negative Balance & Bankruptcy Warning Box */}
                      <div className="rounded-xl bg-[#c43536]/10 border border-[#c43536]/35 border-l-4 border-l-[#c43536] p-3.5 flex items-start gap-3">
                        <span className="w-8 h-8 rounded-lg bg-[#c43536] text-[#faf7ef] flex items-center justify-center shrink-0 mt-0.5">
                          <Prohibit size={16} weight="bold" />
                        </span>
                        <div className="flex flex-col gap-0.5">
                          <div className="text-xs font-extrabold text-[#991b1b] flex items-center gap-1.5">
                            <Warning size={13} weight="fill" />
                            <span>Xử lý khi số dư &lt; $0</span>
                          </div>
                          <p className="text-xs text-[#44403c] leading-relaxed">
                            Không thể kết thúc lượt khi đang âm tiền. Mở{" "}
                            <strong>Tài sản</strong> để bán nhà (hoàn 50% giá
                            xây) hoặc cầm cố đất cho đến khi dương tiền; nếu hết
                            khả năng chi trả, bấm <strong>Phá sản</strong>.
                          </p>
                        </div>
                      </div>
                    </motion.div>
                  )}

                  {/* ======================================================== */}
                  {/* TAB 04: ĐIỀU KHIỂN & MẸO */}
                  {/* ======================================================== */}
                  {activeTab === "controls" && (
                    <motion.div
                      key="tab-controls"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                      className="flex flex-col gap-5"
                    >
                      <div>
                        <h3 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#1c1917]">
                          Điều khiển &amp; Mẹo chơi
                        </h3>
                        <p className="text-xs sm:text-sm text-[#44403c] mt-1">
                          Thao tác nhanh trên bàn cờ 2.5D và chiến thuật quản lý
                          dòng tiền hiệu quả.
                        </p>
                      </div>

                      {/* Physical 3D Keycaps List */}
                      <div className="flex flex-col gap-2.5">
                        <span className="text-[10.5px] font-mono font-bold uppercase tracking-[0.18em] text-[#78716c]">
                          Phím tắt &amp; Tương tác bàn cờ
                        </span>

                        <div className="rounded-xl bg-[#faf7ef] border border-[#d6ccb8] divide-y divide-[#e2dccf]">
                          <div className="px-4 py-3 flex items-center gap-4">
                            <Keycap>Space</Keycap>
                            <div className="text-xs text-[#292524] leading-snug">
                              <strong className="text-[#1c1917] block">
                                Tung xúc xắc nhanh
                              </strong>
                              <span className="text-[#57534e]">
                                Chỉ kích hoạt khi tới lượt Người (
                                <span className="font-mono">PRE_ROLL</span>) và
                                không mở hộp thoại.
                              </span>
                            </div>
                          </div>

                          <div className="px-4 py-3 flex items-center gap-4">
                            <Keycap>Esc</Keycap>
                            <div className="text-xs text-[#292524] leading-snug">
                              <strong className="text-[#1c1917] block">
                                Đóng hộp thoại hiện tại
                              </strong>
                              <span className="text-[#57534e]">
                                Đóng nhanh Sổ Đỏ, Bảng Tài sản, Lịch sử hoặc Sổ
                                tay luật chơi.
                              </span>
                            </div>
                          </div>

                          <div className="px-4 py-3 flex items-center gap-4">
                            <Keycap>
                              <span className="inline-flex items-center gap-1">
                                <CursorClick size={13} weight="bold" />
                                <span>Ô đất</span>
                              </span>
                            </Keycap>
                            <div className="text-xs text-[#292524] leading-snug">
                              <strong className="text-[#1c1917] block">
                                Xem Sổ Đỏ chi tiết
                              </strong>
                              <span className="text-[#57534e]">
                                Bấm vào bất kỳ ô nào để xem tên đầy đủ, chủ sở
                                hữu và bảng giá thuê 0–4 nhà.
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Hairline Divider */}
                      <div className="border-t border-[#d6ccb8]" />

                      {/* 2 Crisp 1-Line Strategy Tips */}
                      <div className="flex flex-col gap-2">
                        <span className="text-[10.5px] font-mono font-bold uppercase tracking-[0.18em] text-[#78716c]">
                          Mẹo thực chiến
                        </span>

                        <div className="space-y-2 text-xs text-[#292524]">
                          <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-[#ebe4d3]/80 border border-[#d6ccb8]">
                            <Sparkle
                              size={15}
                              weight="fill"
                              className="text-[#d49e1c] shrink-0"
                            />
                            <span>
                              Ưu tiên hoàn thiện bộ <strong>Cam Đất</strong>{" "}
                              hoặc <strong>Đỏ Gạch</strong> — hai khu vực có tần
                              suất đáp chân cao nhất sau khi ra tù.
                            </span>
                          </div>

                          <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-[#ebe4d3]/80 border border-[#d6ccb8]">
                            <Sparkle
                              size={15}
                              weight="fill"
                              className="text-[#2b7a4b] shrink-0"
                            />
                            <span>
                              Giữ dự phòng ít nhất{" "}
                              <strong className="font-mono">$250–$300</strong>{" "}
                              tiền mặt để tránh bán tháo nhà khi trả tiền thuê
                              lớn; ván chơi được lưu tự động Offline.
                            </span>
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Bottom Editorial Footer */}
              <div className="px-5 md:px-7 py-3.5 bg-[#ede6d6] border-t border-[#d5ccb6] flex items-center justify-between gap-3">
                <span className="text-[11px] font-mono text-[#78716c]">
                  Nhấn <strong className="text-[#292524]">Esc</strong> hoặc bấm
                  nền ngoài để đóng
                </span>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={onClose}
                  className="px-5 py-2 rounded-xl bg-[#1e2d24] hover:bg-[#273c30] active:translate-y-[1px] border-b-[3px] border-[#111b15] text-[#faf7ef] text-xs sm:text-sm font-bold transition-all whitespace-nowrap"
                >
                  Vào bàn chơi
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
