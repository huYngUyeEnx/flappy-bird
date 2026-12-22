import { X } from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import { PROMOTION_OPTIONS } from "../constants";
import type { PendingPromotion, PromotionPiece } from "../types";
import { ChessPieceSvg } from "./ChessPieces";

interface PromotionModalProps {
  pending: PendingPromotion | null;
  onSelect: (piece: PromotionPiece) => void;
  onCancel: () => void;
}

export default function PromotionModal({
  pending,
  onSelect,
  onCancel,
}: PromotionModalProps) {
  return (
    <AnimatePresence>
      {pending && (
        <motion.div
          key="promotion-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) onCancel();
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 backdrop-blur-sm"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94 }}
            transition={{ duration: 0.18 }}
            className="w-full max-w-sm rounded-2xl border border-zinc-700 bg-zinc-950 p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-amber-400">
                  Phong cấp · Ô {pending.to.toUpperCase()}
                </p>
                <h2 className="mt-0.5 text-base font-bold text-zinc-100">
                  Chọn quân phong cấp
                </h2>
              </div>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={onCancel}
                aria-label="Hủy phong cấp"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-400 transition hover:border-zinc-600 hover:text-zinc-100"
              >
                <X weight="bold" className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-4 gap-2.5">
              {PROMOTION_OPTIONS.map((opt) => (
                <button
                  key={opt.type}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => onSelect(opt.type)}
                  className="group flex flex-col items-center rounded-xl border border-zinc-800 bg-zinc-900/90 p-2.5 transition hover:-translate-y-0.5 hover:border-amber-400/70 hover:bg-zinc-800 active:scale-95"
                >
                  <div className="h-12 w-12 transition-transform group-hover:scale-105">
                    <ChessPieceSvg type={opt.type} color={pending.color} />
                  </div>
                  <span className="mt-1.5 text-xs font-semibold text-zinc-200">
                    {opt.label}
                  </span>
                </button>
              ))}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
