import {
  RECIPES,
  SHELTER_WARMTH_RADIUS,
  STATION_INTERACT_RADIUS,
  TPS_DESIRED_DIST,
} from "../constants";
import type {
  CameraMode,
  CraftRecipeId,
  NearbyStationsState,
  PlayerState,
  RecipeCosts,
  SurvivalEvent,
  WorldState,
} from "../types";

// ============================================================================
// Pure Station Proximity & 3-Tier Recipe Validation (<= 4.5m)
// ============================================================================

export function getNearbyStations(state: WorldState): NearbyStationsState {
  if (state.activeZone === "CAVE") {
    return {
      nearLitCampfire: false,
      nearWorkbench: false,
      nearFurnace: false,
      nearShelter: false,
    };
  }
  const p = state.player;
  let nearLitCampfire = false;
  let nearWorkbench = false;
  let nearFurnace = false;
  let nearShelter = false;

  for (let i = 0; i < state.structures.length; i++) {
    const s = state.structures[i];
    const dist = Math.hypot(p.x - s.x, p.z - s.z);
    if (s.kind === "CAMPFIRE" && s.fuel > 0 && dist <= STATION_INTERACT_RADIUS) {
      nearLitCampfire = true;
    } else if (s.kind === "WORKBENCH" && dist <= STATION_INTERACT_RADIUS) {
      nearWorkbench = true;
    } else if (s.kind === "FURNACE" && dist <= STATION_INTERACT_RADIUS) {
      nearFurnace = true;
    } else if (s.kind === "SHELTER" && dist <= SHELTER_WARMTH_RADIUS) {
      nearShelter = true;
    }
  }

  return { nearLitCampfire, nearWorkbench, nearFurnace, nearShelter };
}

export function isRecipeAlreadyOwned(
  player: PlayerState,
  recipeId: CraftRecipeId
): boolean {
  switch (recipeId) {
    case "TORCH":
      return player.lightGear === "torch" || player.lightGear === "lantern";
    case "IRON_LANTERN":
      return player.lightGear === "lantern";
    case "STONE_PICKAXE":
      return player.pickaxeTier === "stone" || player.pickaxeTier === "iron";
    case "IRON_PICKAXE":
      return player.pickaxeTier === "iron";
    case "IRON_AXE":
      return player.axeTier === "iron";
    case "WOOD_SPEAR":
      return player.spearTier === "wood";
    case "WOOD_SHIELD":
      return player.shieldTier === "wood" || player.shieldTier === "iron";
    case "IRON_SHIELD":
      return player.shieldTier === "iron";
    case "FUR_COAT":
      return player.hasFurCoat;
    default:
      return false;
  }
}

export function hasEnoughResources(
  player: PlayerState,
  costs: RecipeCosts
): boolean {
  if ((costs.wood ?? 0) > player.wood) return false;
  if ((costs.stone ?? 0) > player.stone) return false;
  if ((costs.fiber ?? 0) > player.fiber) return false;
  if ((costs.ironOre ?? 0) > player.ironOre) return false;
  if ((costs.ironIngot ?? 0) > player.ironIngot) return false;
  if ((costs.coal ?? 0) > player.coal) return false;
  if ((costs.hide ?? 0) > player.hide) return false;
  if ((costs.rawMeat ?? 0) > player.rawMeat) return false;
  if ((costs.berries ?? 0) > player.berries) return false;
  return true;
}

export function consumeRecipeResources(
  player: PlayerState,
  costs: RecipeCosts
): void {
  if (costs.wood) player.wood -= costs.wood;
  if (costs.stone) player.stone -= costs.stone;
  if (costs.fiber) player.fiber -= costs.fiber;
  if (costs.ironOre) player.ironOre -= costs.ironOre;
  if (costs.ironIngot) player.ironIngot -= costs.ironIngot;
  if (costs.coal) player.coal -= costs.coal;
  if (costs.hide) player.hide -= costs.hide;
  if (costs.rawMeat) player.rawMeat -= costs.rawMeat;
  if (costs.berries) player.berries -= costs.berries;
}

export interface RecipeAvailability {
  canCraft: boolean;
  alreadyOwned: boolean;
  missingStationLabel: string | null;
  enoughResources: boolean;
}

export function checkRecipeAvailability(
  player: PlayerState,
  nearby: NearbyStationsState,
  recipeId: CraftRecipeId
): RecipeAvailability {
  const recipe = RECIPES[recipeId];
  const alreadyOwned = isRecipeAlreadyOwned(player, recipeId);
  const enoughResources = hasEnoughResources(player, recipe.costs);

  let missingStationLabel: string | null = null;
  if (recipe.requiresStation === "CAMPFIRE" && !nearby.nearLitCampfire) {
    missingStationLabel = "Cần đứng gần Lửa trại đang cháy (≤ 4.5m)";
  } else if (recipe.requiresStation === "WORKBENCH" && !nearby.nearWorkbench) {
    missingStationLabel = "Cần đứng gần Bàn chế tạo (≤ 4.5m)";
  } else if (recipe.requiresStation === "FURNACE" && !nearby.nearFurnace) {
    missingStationLabel = "Cần đứng gần Lò nung (≤ 4.5m)";
  }

  return {
    canCraft: !alreadyOwned && enoughResources && missingStationLabel === null,
    alreadyOwned,
    missingStationLabel,
    enoughResources,
  };
}

export function canAffordCraftRecipe(
  state: WorldState,
  recipeId: CraftRecipeId
): boolean {
  const nearby = getNearbyStations(state);
  return checkRecipeAvailability(state.player, nearby, recipeId).canCraft;
}

export interface CraftExecutionResult {
  crafted: boolean;
  enteredPlacement: boolean;
  events: SurvivalEvent[];
}

/**
 * Executes an instant craft / cook / smelt OR activates Blueprint placement mode.
 * Does NOT import `placement.ts` directly (avoids cyclic engine imports); caller refreshes aiming.
 */
export function executeCraftCommand(
  state: WorldState,
  recipeId: CraftRecipeId,
  _cameraMode: CameraMode = "FPS",
  _tpsCamDist = TPS_DESIRED_DIST
): CraftExecutionResult {
  const events: SurvivalEvent[] = [];
  if (state.phase !== "PLAYING") {
    return { crafted: false, enteredPlacement: false, events };
  }

  const recipe = RECIPES[recipeId];
  const nearby = getNearbyStations(state);
  const avail = checkRecipeAvailability(state.player, nearby, recipeId);
  if (!avail.canCraft) {
    return { crafted: false, enteredPlacement: false, events };
  }

  const p = state.player;

  // Blueprint placement recipes only work on the Surface (cave is an exploration dungeon!)
  if (recipe.isPlacement && recipe.placementKind) {
    if (state.activeZone === "CAVE") {
      return { crafted: false, enteredPlacement: false, events };
    }
    state.placementMode = recipe.placementKind;
    state.blueprintYaw = Math.atan2(Math.sin(p.yaw), -Math.cos(p.yaw));
    if (
      recipe.placementKind === "FENCE" ||
      recipe.placementKind === "STONE_WALL" ||
      recipe.placementKind === "SPIKE_TRAP"
    ) {
      p.quickBuildKind = recipe.placementKind;
    }
    return { crafted: true, enteredPlacement: true, events };
  }

  // Instant recipes deduct resources immediately
  consumeRecipeResources(p, recipe.costs);
  state.placementMode = null;
  state.blueprintPreview = null;

  switch (recipeId) {
    case "TORCH":
      p.lightGear = "torch";
      p.hasTorch = true;
      p.torchLit = true;
      events.push({ type: "TOGGLE_TORCH", lit: true, isLantern: false });
      break;
    case "IRON_LANTERN":
      p.lightGear = "lantern";
      p.hasTorch = true;
      p.torchLit = true;
      events.push({ type: "TOGGLE_TORCH", lit: true, isLantern: true });
      break;
    case "COOK_MEAT":
      p.cookedMeat += 1;
      break;
    case "ROAST_BERRY":
      p.roastedBerries += 1;
      break;
    case "BANDAGE":
      p.bandages += 1;
      break;
    case "STONE_PICKAXE":
      p.pickaxeTier = "stone";
      p.activeSlot = 2;
      break;
    case "IRON_PICKAXE":
      p.pickaxeTier = "iron";
      p.activeSlot = 2;
      break;
    case "WOOD_SPEAR":
      p.spearTier = "wood";
      p.activeSlot = 3;
      break;
    case "WOOD_SHIELD":
      p.shieldTier = "wood";
      break;
    case "IRON_SHIELD":
      p.shieldTier = "iron";
      break;
    case "FUR_COAT":
      p.hasFurCoat = true;
      break;
    case "IRON_INGOT":
      p.ironIngot += 1;
      break;
    case "IRON_INGOT_COAL":
      p.ironIngot += 2;
      break;
    case "IRON_AXE":
      p.axeTier = "iron";
      p.activeSlot = 1;
      break;
    default:
      break;
  }

  events.push({ type: "CRAFT", recipeId, name: recipe.name });
  return { crafted: true, enteredPlacement: false, events };
}
