import {
  CheckCircle,
  Cube,
  Fire,
  Flame,
  ShieldChevron,
  TreeEvergreen,
  X,
} from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import { RECIPE_LIST } from "../constants";
import type { CraftRecipeId, HudSnapshot } from "../types";

interface CraftMenuProps {
  open: boolean;
  snapshot: HudSnapshot;
  onCraft: (recipeId: CraftRecipeId) => void;
  onClose: () => void;
}

export default function CraftMenu({
  open,
  snapshot,
  onCraft,
  onClose,
}: CraftMenuProps) {
  const renderIcon = (id: CraftRecipeId) => {
    if (id === "CAMPFIRE") {
      return <Fire weight="duotone" className="h-6 w-6 text-amber-400" />;
    }
    if (id === "TORCH") {
      return <Flame weight="duotone" className="h-6 w-6 text-orange-400" />;
    }
    return <ShieldChevron weight="duotone" className="h-6 w-6 text-emerald-400" />;
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="craft-menu-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 px-4 backdrop-blur-sm"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.18 }}
            className="w-full max-w-lg rounded-2xl border border-zinc-800 bg-zinc-950 p-5 shadow-2xl sm:p-6"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3.5">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-amber-300">
                  Sổ tay chế tạo · Phím B / Tab
                </p>
                <h2 className="mt-0.5 text-xl font-bold text-zinc-50">
                  Chế tạo &amp; Dựng trại
                </h2>
              </div>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={onClose}
                aria-label="Đóng menu chế tạo"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-400 transition hover:border-zinc-600 hover:text-zinc-100"
              >
                <X weight="bold" className="h-4 w-4" />
              </button>
            </div>

            {/* Current Inventory Summary */}
            <div className="mt-3.5 flex items-center gap-4 rounded-xl border border-zinc-800 bg-[#0d0e11] px-3.5 py-2 text-xs">
              <span className="text-zinc-400">Hiện có:</span>
              <span className="inline-flex items-center gap-1.5 font-mono font-bold tabular-nums text-zinc-100">
                <TreeEvergreen weight="duotone" className="h-4 w-4 text-amber-400" />
                {snapshot.wood} Gỗ
              </span>
              <span className="inline-flex items-center gap-1.5 font-mono font-bold tabular-nums text-zinc-100">
                <Cube weight="duotone" className="h-4 w-4 text-zinc-400" />
                {snapshot.stone} Đá
              </span>
            </div>

            {/* 3 MVP Recipes */}
            <div className="mt-4 space-y-2.5">
              {RECIPE_LIST.map((recipe) => {
                const alreadyOwned =
                  recipe.id === "TORCH" && snapshot.hasTorch;
                const enoughWood = snapshot.wood >= recipe.woodCost;
                const enoughStone = snapshot.stone >= recipe.stoneCost;
                const canCraft = !alreadyOwned && enoughWood && enoughStone;

                return (
                  <div
                    key={recipe.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-[#0d0f13] p-3.5 transition hover:border-zinc-700"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900">
                        {renderIcon(recipe.id)}
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-zinc-100">
                          {recipe.name}
                        </h3>
                        <p className="mt-0.5 text-xs leading-relaxed text-zinc-400">
                          {recipe.description}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-2 font-mono text-[11px]">
                          {recipe.woodCost > 0 && (
                            <span
                              className={`rounded px-1.5 py-0.5 ${
                                enoughWood
                                  ? "bg-zinc-800 text-zinc-200"
                                  : "bg-red-500/15 text-red-300"
                              }`}
                            >
                              {recipe.woodCost} Gỗ
                            </span>
                          )}
                          {recipe.stoneCost > 0 && (
                            <span
                              className={`rounded px-1.5 py-0.5 ${
                                enoughStone
                                  ? "bg-zinc-800 text-zinc-200"
                                  : "bg-red-500/15 text-red-300"
                              }`}
                            >
                              {recipe.stoneCost} Đá
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={!canCraft}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => onCraft(recipe.id)}
                      className={`shrink-0 rounded-lg px-3.5 py-2 text-xs font-bold transition ${
                        alreadyOwned
                          ? "border border-emerald-500/35 bg-emerald-500/10 text-emerald-300"
                          : canCraft
                            ? "bg-zinc-100 text-zinc-950 hover:bg-white active:scale-95"
                            : "cursor-not-allowed border border-zinc-800 bg-zinc-900 text-zinc-500"
                      }`}
                    >
                      {alreadyOwned ? (
                        <span className="inline-flex items-center gap-1">
                          <CheckCircle weight="fill" className="h-3.5 w-3.5" />
                          Đã có
                        </span>
                      ) : recipe.isPlacement ? (
                        "Đặt Blueprint"
                      ) : (
                        "Chế tạo"
                      )}
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-zinc-800/80 pt-3 text-[11px] text-zinc-500">
              <span>Khi đặt Blueprint: R / Cuộn chuột để xoay · Chuột phải hủy</span>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={onClose}
                className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-zinc-200 transition hover:border-zinc-500 hover:text-white"
              >
                Đóng
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
