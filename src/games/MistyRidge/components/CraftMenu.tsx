import {
  Axe,
  CheckCircle,
  CoatHanger,
  Cube,
  Fire,
  FirstAidKit,
  Flame,
  Hammer,
  HouseSimple,
  Lamp,
  Leaf,
  Lock,
  Shield,
  ShieldChevron,
  Sword,
  TreeEvergreen,
  Wall,
  X,
} from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { CRAFT_TABS, RECIPE_LIST } from "../constants";
import type {
  CraftRecipeId,
  CraftRecipeSpec,
  CraftTab,
  HudSnapshot,
} from "../types";

interface CraftMenuProps {
  open: boolean;
  snapshot: HudSnapshot;
  onCraft: (recipeId: CraftRecipeId) => void;
  onClose: () => void;
}

function isOwnedFromSnapshot(snap: HudSnapshot, id: CraftRecipeId): boolean {
  switch (id) {
    case "TORCH":
      return snap.lightGear === "torch" || snap.lightGear === "lantern";
    case "IRON_LANTERN":
      return snap.lightGear === "lantern";
    case "STONE_PICKAXE":
      return snap.pickaxeTier === "stone" || snap.pickaxeTier === "iron";
    case "IRON_PICKAXE":
      return snap.pickaxeTier === "iron";
    case "IRON_AXE":
      return snap.axeTier === "iron";
    case "WOOD_SPEAR":
      return snap.spearTier === "wood";
    case "WOOD_SHIELD":
      return snap.shieldTier === "wood" || snap.shieldTier === "iron";
    case "IRON_SHIELD":
      return snap.shieldTier === "iron";
    case "FUR_COAT":
      return snap.hasFurCoat;
    default:
      return false;
  }
}

function getMissingStation(
  snap: HudSnapshot,
  recipe: CraftRecipeSpec
): string | null {
  if (snap.activeZone === "CAVE" && recipe.isPlacement) {
    return "Chỉ đặt công trình trên mặt đất (rời Hang Sâu)";
  }
  if (
    recipe.requiresStation === "CAMPFIRE" &&
    !snap.nearbyStations.nearLitCampfire
  ) {
    return "Cần gần Lửa trại đang cháy (≤ 4.5m)";
  }
  if (
    recipe.requiresStation === "WORKBENCH" &&
    !snap.nearbyStations.nearWorkbench
  ) {
    return "Cần gần Bàn chế tạo (≤ 4.5m)";
  }
  if (recipe.requiresStation === "FURNACE" && !snap.nearbyStations.nearFurnace) {
    return "Cần gần Lò nung đá (≤ 4.5m)";
  }
  return null;
}

function buildCostChips(
  snap: HudSnapshot,
  recipe: CraftRecipeSpec
): Array<{ label: string; ok: boolean }> {
  const c = recipe.costs;
  const chips: Array<{ label: string; ok: boolean }> = [];
  if (c.wood) chips.push({ label: `${c.wood} Gỗ`, ok: snap.wood >= c.wood });
  if (c.stone) chips.push({ label: `${c.stone} Đá`, ok: snap.stone >= c.stone });
  if (c.fiber) {
    chips.push({ label: `${c.fiber} Sợi cỏ`, ok: snap.fiber >= c.fiber });
  }
  if (c.ironOre) {
    chips.push({
      label: `${c.ironOre} Quặng Sắt`,
      ok: snap.ironOre >= c.ironOre,
    });
  }
  if (c.ironIngot) {
    chips.push({
      label: `${c.ironIngot} Thỏi Sắt`,
      ok: snap.ironIngot >= c.ironIngot,
    });
  }
  if (c.coal) {
    chips.push({
      label: `${c.coal} Than đá`,
      ok: snap.coal >= c.coal,
    });
  }
  if (c.hide) chips.push({ label: `${c.hide} Da`, ok: snap.hide >= c.hide });
  if (c.rawMeat) {
    chips.push({
      label: `${c.rawMeat} Thịt sống`,
      ok: snap.rawMeat >= c.rawMeat,
    });
  }
  if (c.berries) {
    chips.push({
      label: `${c.berries} Quả mọng`,
      ok: snap.berries >= c.berries,
    });
  }
  return chips;
}

export default function CraftMenu({
  open,
  snapshot,
  onCraft,
  onClose,
}: CraftMenuProps) {
  const [activeTab, setActiveTab] = useState<CraftTab>("FIELD");

  const renderIcon = (id: CraftRecipeId) => {
    switch (id) {
      case "CAMPFIRE":
      case "COOK_MEAT":
      case "ROAST_BERRY":
      case "FURNACE":
      case "IRON_INGOT_COAL":
        return <Fire weight="duotone" className="h-5 w-5 text-amber-400" />;
      case "TORCH":
        return <Flame weight="duotone" className="h-5 w-5 text-orange-400" />;
      case "IRON_LANTERN":
        return <Lamp weight="duotone" className="h-5 w-5 text-amber-300" />;
      case "BANDAGE":
        return <FirstAidKit weight="duotone" className="h-5 w-5 text-rose-400" />;
      case "STONE_PICKAXE":
      case "IRON_PICKAXE":
      case "WORKBENCH":
        return <Hammer weight="duotone" className="h-5 w-5 text-sky-300" />;
      case "IRON_AXE":
        return <Axe weight="duotone" className="h-5 w-5 text-sky-300" />;
      case "WOOD_SPEAR":
        return <Sword weight="duotone" className="h-5 w-5 text-emerald-300" />;
      case "WOOD_SHIELD":
      case "IRON_SHIELD":
        return <Shield weight="duotone" className="h-5 w-5 text-amber-300" />;
      case "SHELTER":
        return <HouseSimple weight="duotone" className="h-5 w-5 text-amber-200" />;
      case "FUR_COAT":
        return <CoatHanger weight="duotone" className="h-5 w-5 text-orange-300" />;
      case "STONE_WALL":
        return <Wall weight="duotone" className="h-5 w-5 text-zinc-200" />;
      case "IRON_INGOT":
        return <Cube weight="duotone" className="h-5 w-5 text-sky-300" />;
      default:
        return (
          <ShieldChevron weight="duotone" className="h-5 w-5 text-emerald-400" />
        );
    }
  };

  const tabRecipes = RECIPE_LIST.filter((r) => r.tab === activeTab);
  const currentTabMeta = CRAFT_TABS.find((t) => t.id === activeTab);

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
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 px-3 backdrop-blur-sm sm:px-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.18 }}
            className="flex max-h-[88dvh] w-full max-w-2xl flex-col rounded-2xl border border-zinc-800 bg-zinc-950 p-4 shadow-2xl sm:p-6"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-amber-300">
                  Chế tạo 3 tầng · Phím B / Tab
                </p>
                <h2 className="mt-0.5 text-lg font-bold text-zinc-50 sm:text-xl">
                  Sổ tay Chế tạo &amp; Trạm sinh tồn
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

            {/* Station Proximity Status + Inventory Strip */}
            <div className="mt-3 space-y-2">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="text-zinc-500">Trạm gần (≤ 4.5m):</span>
                <span
                  className={`rounded-md border px-2 py-0.5 font-semibold ${
                    snapshot.nearbyStations.nearLitCampfire
                      ? "border-amber-400/40 bg-amber-500/15 text-amber-200"
                      : "border-zinc-800 bg-zinc-900/70 text-zinc-500"
                  }`}
                >
                  Lửa trại
                </span>
                <span
                  className={`rounded-md border px-2 py-0.5 font-semibold ${
                    snapshot.nearbyStations.nearWorkbench
                      ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                      : "border-zinc-800 bg-zinc-900/70 text-zinc-500"
                  }`}
                >
                  Bàn chế tạo
                </span>
                <span
                  className={`rounded-md border px-2 py-0.5 font-semibold ${
                    snapshot.nearbyStations.nearFurnace
                      ? "border-orange-400/40 bg-orange-500/15 text-orange-200"
                      : "border-zinc-800 bg-zinc-900/70 text-zinc-500"
                  }`}
                >
                  Lò nung
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-zinc-800 bg-[#0d0e11] px-3 py-2 font-mono text-[11px] tabular-nums text-zinc-200">
                <span className="inline-flex items-center gap-1">
                  <TreeEvergreen weight="duotone" className="h-3.5 w-3.5 text-amber-400" />
                  {snapshot.wood} Gỗ
                </span>
                <span className="inline-flex items-center gap-1">
                  <Cube weight="duotone" className="h-3.5 w-3.5 text-zinc-400" />
                  {snapshot.stone} Đá
                </span>
                <span className="inline-flex items-center gap-1">
                  <Leaf weight="duotone" className="h-3.5 w-3.5 text-lime-300" />
                  {snapshot.fiber} Sợi
                </span>
                <span className="text-sky-300">
                  {snapshot.ironOre} Quặng · {snapshot.ironIngot} Sắt
                </span>
                <span className="text-orange-300">{snapshot.hide} Da</span>
                <span className="text-rose-300">
                  {snapshot.rawMeat} Thịt · {snapshot.berries} Quả
                </span>
              </div>
            </div>

            {/* 4 Crafting Tabs */}
            <div className="mt-3 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {CRAFT_TABS.map((tab) => {
                const active = activeTab === tab.id;
                const locked =
                  (tab.id === "WORKBENCH" || tab.id === "TIER2") &&
                  !snapshot.nearbyStations.nearWorkbench
                    ? true
                    : tab.id === "FURNACE" && !snapshot.nearbyStations.nearFurnace;

                return (
                  <button
                    key={tab.id}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-bold transition ${
                      active
                        ? "border-amber-400/75 bg-amber-400/15 text-amber-200"
                        : "border-zinc-800 bg-[#0d0f13] text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
                    }`}
                  >
                    {locked && <Lock weight="bold" className="h-3 w-3 opacity-70" />}
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {currentTabMeta && (
              <p className="mt-2 text-[11px] text-zinc-400">
                {currentTabMeta.stationNote}
              </p>
            )}

            {/* Recipe List */}
            <div className="mt-2.5 flex-1 space-y-2 overflow-y-auto pr-1">
              {tabRecipes.map((recipe) => {
                const owned = isOwnedFromSnapshot(snapshot, recipe.id);
                const missingStation = getMissingStation(snapshot, recipe);
                const chips = buildCostChips(snapshot, recipe);
                const enoughRes = chips.every((ch) => ch.ok);
                const canCraft = !owned && !missingStation && enoughRes;

                return (
                  <div
                    key={recipe.id}
                    className={`flex items-center justify-between gap-3 rounded-xl border p-3 transition ${
                      missingStation
                        ? "border-zinc-800/70 bg-[#0a0b0e] opacity-75"
                        : "border-zinc-800 bg-[#0d0f13] hover:border-zinc-700"
                    }`}
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900">
                        {renderIcon(recipe.id)}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-bold text-zinc-100">
                            {recipe.name}
                          </h3>
                          {missingStation && (
                            <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                              <Lock weight="bold" className="h-2.5 w-2.5" />
                              {missingStation}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs leading-relaxed text-zinc-400">
                          {recipe.description}
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                          {chips.map((ch) => (
                            <span
                              key={ch.label}
                              className={`rounded px-1.5 py-0.5 ${
                                ch.ok
                                  ? "bg-zinc-800 text-zinc-200"
                                  : "bg-red-500/15 text-red-300"
                              }`}
                            >
                              {ch.label}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={!canCraft}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => onCraft(recipe.id)}
                      className={`shrink-0 rounded-lg px-3 py-2 text-xs font-bold transition ${
                        owned
                          ? "border border-emerald-500/35 bg-emerald-500/10 text-emerald-300"
                          : canCraft
                            ? "bg-zinc-100 text-zinc-950 hover:bg-white active:scale-95"
                            : "cursor-not-allowed border border-zinc-800 bg-zinc-900 text-zinc-500"
                      }`}
                    >
                      {owned ? (
                        <span className="inline-flex items-center gap-1">
                          <CheckCircle weight="fill" className="h-3.5 w-3.5" />
                          Đã có
                        </span>
                      ) : missingStation ? (
                        "Khóa trạm"
                      ) : recipe.isPlacement ? (
                        "Đặt Blueprint"
                      ) : recipe.id === "IRON_INGOT" ? (
                        "Nung sắt"
                      ) : recipe.id === "COOK_MEAT" ||
                        recipe.id === "ROAST_BERRY" ? (
                        "Nướng"
                      ) : (
                        "Chế tạo"
                      )}
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="mt-3.5 flex items-center justify-between border-t border-zinc-800/80 pt-3 text-[11px] text-zinc-500">
              <span>Đặt Blueprint: R / Cuộn chuột xoay · Chuột phải hủy</span>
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
