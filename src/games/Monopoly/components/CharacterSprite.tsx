import React from "react";
import { motion } from "motion/react";

export type CharacterId =
  | "tycoon"
  | "backpacker"
  | "scholar"
  | "engineer"
  | "captain"
  | "artist"
  | "chef"
  | "detective";

export interface CharacterOption {
  id: CharacterId;
  label: string;
  role: string;
}

export const CHARACTER_OPTIONS: readonly CharacterOption[] = [
  { id: "tycoon", label: "Doanh nhân", role: "Vest cổ điển" },
  { id: "backpacker", label: "Phượt thủ", role: "Mũ thám hiểm" },
  { id: "scholar", label: "Cô gái đeo kính", role: "Phong cách tri thức" },
  { id: "engineer", label: "Kỹ sư trẻ", role: "Mũ bảo hộ & kính" },
  { id: "captain", label: "Thuyền trưởng", role: "Mũ sĩ quan" },
  { id: "artist", label: "Nghệ sĩ", role: "Mũ nồi cổ điển" },
  { id: "chef", label: "Đầu bếp", role: "Mũ bếp cao" },
  { id: "detective", label: "Thám tử", role: "Áo khoác cổ điển" },
] as const;

export const PLAYER_COLORS: readonly string[] = [
  "#c43536", // Brick Red
  "#234278", // Royal Navy
  "#2b7a4b", // Classic Forest Green
  "#d4881c", // Warm Amber Gold
  "#7c4a9e", // Deep Plum Violet
  "#1f8a96", // Deep Teal
  "#c95b7a", // Coral Rose
  "#7a5338", // Chestnut Brown
] as const;

/** Gracefully maps legacy avatar IDs (from older saves) to one of the 8 characters */
export function resolveCharacterId(raw: string): CharacterId {
  switch (raw) {
    case "tycoon":
    case "crown":
    case "trophy":
      return "tycoon";
    case "backpacker":
    case "car":
    case "compass":
      return "backpacker";
    case "scholar":
    case "diamond":
    case "cat":
      return "scholar";
    case "engineer":
    case "rocket":
      return "engineer";
    case "captain":
    case "anchor":
      return "captain";
    case "artist":
      return "artist";
    case "chef":
      return "chef";
    case "detective":
      return "detective";
    default:
      return "tycoon";
  }
}

/** Determines left/right facing direction based on board side (0..39) */
export function getFacingDirection(position: number): 1 | -1 {
  const pos = ((position % 40) + 40) % 40;
  // Bottom row (0..9): moving right-to-left -> face left (-1)
  if (pos >= 0 && pos <= 9) return -1;
  // Left column (10..19) & Top row (20..29): moving up / left-to-right -> face right (+1)
  if (pos >= 10 && pos <= 29) return 1;
  // Right column (30..39): moving top-to-bottom -> face left (-1)
  return -1;
}

interface CharacterFigureSvgProps {
  characterId: CharacterId;
  color: string;
  size: number;
}

const CharacterFigureSvg: React.FC<CharacterFigureSvgProps> = ({
  characterId,
  color,
  size,
}) => {
  const height = Math.round(size * 1.32);

  return (
    <svg
      width={size}
      height={height}
      viewBox="0 0 48 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="overflow-visible select-none"
      aria-hidden="true"
    >
      {/* Shoes / Feet */}
      <ellipse cx="18" cy="59" rx="5" ry="3.2" fill="#1c1917" />
      <ellipse cx="30" cy="59" rx="5" ry="3.2" fill="#1c1917" />

      {/* Legs */}
      <rect x="15" y="49" width="6.5" height="9.5" rx="3" fill="#292524" />
      <rect x="26.5" y="49" width="6.5" height="9.5" rx="3" fill="#292524" />

      {/* Arms */}
      <rect
        x="7.5"
        y="35"
        width="6.5"
        height="14"
        rx="3.25"
        transform="rotate(10 10.5 36)"
        fill={color}
        stroke="#1c1917"
        strokeWidth="1.4"
      />
      <rect
        x="34"
        y="35"
        width="6.5"
        height="14"
        rx="3.25"
        transform="rotate(-10 37 36)"
        fill={color}
        stroke="#1c1917"
        strokeWidth="1.4"
      />
      {/* Hands */}
      <circle cx="9.8" cy="48.5" r="2.7" fill="#f3ccb0" stroke="#1c1917" strokeWidth="1.1" />
      <circle cx="38.2" cy="48.5" r="2.7" fill="#f3ccb0" stroke="#1c1917" strokeWidth="1.1" />

      {/* Torso / Outfit Base */}
      <rect
        x="12.5"
        y="33.5"
        width="23"
        height="19.5"
        rx="7"
        fill={color}
        stroke="#1c1917"
        strokeWidth="1.5"
      />
      {/* Subtle 3D cylindrical highlight & shade on outfit */}
      <path
        d="M16 35.5C15 35.5 14.5 36.5 14.5 38V49.5"
        stroke="rgba(255,255,255,0.28)"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M33.2 37.5V49.5"
        stroke="rgba(0,0,0,0.18)"
        strokeWidth="2.5"
        strokeLinecap="round"
      />

      {/* Character-Specific Outfit Details */}
      {characterId === "tycoon" && (
        <>
          {/* White shirt V-collar & crisp dark tie */}
          <path d="M19.5 34L24 44.5L28.5 34H19.5Z" fill="#faf7ef" />
          <path d="M22.8 35.5L24 43.5L25.2 35.5L24 34.2L22.8 35.5Z" fill="#1c1917" />
          {/* Pocket square */}
          <path d="M28 41.5H31.5L30.5 39.8H28.8L28 41.5Z" fill="#faf7ef" />
        </>
      )}

      {characterId === "backpacker" && (
        <>
          {/* Backpack straps & cozy neck scarf */}
          <rect x="16" y="34" width="2.6" height="17" rx="1.2" fill="#44403c" />
          <rect x="29.4" y="34" width="2.6" height="17" rx="1.2" fill="#44403c" />
          <rect x="15.5" y="32.8" width="17" height="4.8" rx="2.4" fill="#f5e6c8" stroke="#1c1917" strokeWidth="1.2" />
          <path d="M27.5 36.5L30.5 42.5L26 42L25 36.5Z" fill="#f5e6c8" stroke="#1c1917" strokeWidth="1.1" />
        </>
      )}

      {characterId === "scholar" && (
        <>
          {/* Peter Pan collar & cardigan buttons */}
          <path d="M17.5 34C19.5 38 22.5 37.5 24 35.5C25.5 37.5 28.5 38 30.5 34H17.5Z" fill="#faf7ef" stroke="#1c1917" strokeWidth="1" />
          <circle cx="24" cy="41.5" r="1.3" fill="#faf7ef" />
          <circle cx="24" cy="46.5" r="1.3" fill="#faf7ef" />
        </>
      )}

      {characterId === "engineer" && (
        <>
          {/* Reflective safety stripe & utility belt */}
          <rect x="13.5" y="45.5" width="21" height="3.2" fill="#292524" />
          <rect x="21.5" y="45" width="5" height="4.2" rx="1" fill="#eab308" stroke="#1c1917" strokeWidth="1" />
          <line x1="16" y1="39.5" x2="32" y2="39.5" stroke="#fde68a" strokeWidth="2.2" strokeLinecap="round" />
        </>
      )}

      {characterId === "captain" && (
        <>
          {/* Double-breasted gold buttons & white shirt */}
          <path d="M20.5 34L24 39L27.5 34H20.5Z" fill="#faf7ef" />
          <circle cx="20" cy="41.5" r="1.4" fill="#eab308" />
          <circle cx="28" cy="41.5" r="1.4" fill="#eab308" />
          <circle cx="20" cy="46.5" r="1.4" fill="#eab308" />
          <circle cx="28" cy="46.5" r="1.4" fill="#eab308" />
        </>
      )}

      {characterId === "artist" && (
        <>
          {/* Cream neckerchief & apron pocket */}
          <path d="M18 34L24 41L30 34H18Z" fill="#fde68a" stroke="#1c1917" strokeWidth="1.1" />
          <rect x="18" y="43.5" width="12" height="6.5" rx="2" fill="rgba(255,255,255,0.22)" stroke="#1c1917" strokeWidth="1" />
        </>
      )}

      {characterId === "chef" && (
        <>
          {/* White chef apron panel & double buttons */}
          <rect x="17.5" y="34.5" width="13" height="17.5" rx="3" fill="#faf7ef" stroke="#1c1917" strokeWidth="1.1" />
          <path d="M18.5 34.5L24 38.5L29.5 34.5H18.5Z" fill="#dc2626" stroke="#1c1917" strokeWidth="1" />
          <circle cx="21" cy="42" r="1.2" fill="#1c1917" />
          <circle cx="27" cy="42" r="1.2" fill="#1c1917" />
          <circle cx="21" cy="47" r="1.2" fill="#1c1917" />
          <circle cx="27" cy="47" r="1.2" fill="#1c1917" />
        </>
      )}

      {characterId === "detective" && (
        <>
          {/* Trench coat collar lapels & buckled belt */}
          <path d="M16.5 34L24 41.5L31.5 34H16.5Z" fill="#e7dec8" stroke="#1c1917" strokeWidth="1.1" />
          <path d="M22.8 35.5L24 41L25.2 35.5H22.8Z" fill="#44403c" />
          <rect x="13.5" y="45" width="21" height="3" fill="#44403c" />
          <rect x="22" y="44.5" width="4" height="4" rx="0.8" fill="#d49e1c" stroke="#1c1917" strokeWidth="1" />
        </>
      )}

      {/* Back Hair Layer (for Scholar / Artist) */}
      {characterId === "scholar" && (
        <path
          d="M10.5 21C10.5 12 16 8.5 24 8.5C32 8.5 37.5 12 37.5 21V31.5C37.5 33.5 35.5 34.5 33.5 34H14.5C12.5 34.5 10.5 33.5 10.5 31.5V21Z"
          fill="#292524"
          stroke="#1c1917"
          strokeWidth="1.4"
        />
      )}
      {characterId === "artist" && (
        <path
          d="M11.5 21C11.5 13 17 10 24 10C31 10 36.5 13 36.5 21V29C36.5 30.8 34.5 31.5 33 31H15C13.5 31.5 11.5 30.8 11.5 29V21Z"
          fill="#451a03"
          stroke="#1c1917"
          strokeWidth="1.3"
        />
      )}

      {/* Head */}
      <circle
        cx="24"
        cy="22.5"
        r="11.5"
        fill="#f5cfb4"
        stroke="#1c1917"
        strokeWidth="1.5"
      />
      {/* Rosy Cheeks */}
      <ellipse cx="17.2" cy="25.5" rx="2.1" ry="1.2" fill="#e58c82" opacity="0.55" />
      <ellipse cx="30.8" cy="25.5" rx="2.1" ry="1.2" fill="#e58c82" opacity="0.55" />

      {/* Eyes */}
      <circle cx="19.8" cy="22.8" r="1.8" fill="#1c1917" />
      <circle cx="28.2" cy="22.8" r="1.8" fill="#1c1917" />
      <circle cx="20.4" cy="22.1" r="0.65" fill="#ffffff" />
      <circle cx="28.8" cy="22.1" r="0.65" fill="#ffffff" />

      {/* Smile */}
      <path
        d="M21.4 27.2C22.4 28.4 25.6 28.4 26.6 27.2"
        stroke="#1c1917"
        strokeWidth="1.4"
        strokeLinecap="round"
      />

      {/* Character-Specific Headgear / Hair / Glasses */}
      {characterId === "tycoon" && (
        <>
          {/* Neat Executive Side-Part Hair */}
          <path
            d="M12.3 20.5C12.3 13 17.5 9.2 24.5 9.2C31.2 9.2 35.8 13.4 35.8 20.2C32.5 17 27.8 15.2 21 15.8C17.2 16.2 14.5 18 12.3 20.5Z"
            fill="#292524"
            stroke="#1c1917"
            strokeWidth="1.3"
          />
          <path
            d="M28.5 11.8C26 11.2 23 11.5 20.5 12.8"
            stroke="#57534e"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
        </>
      )}

      {characterId === "backpacker" && (
        <>
          {/* Explorer Bucket Hat */}
          <path
            d="M9 16.8C13.5 14.2 34.5 14.2 39 16.8C37.5 19 32.5 19.6 24 19.6C15.5 19.6 10.5 19 9 16.8Z"
            fill="#b48a5a"
            stroke="#1c1917"
            strokeWidth="1.4"
          />
          <path
            d="M14 15.8L16 8.5C18.5 7 29.5 7 32 8.5L34 15.8H14Z"
            fill="#c89f6d"
            stroke="#1c1917"
            strokeWidth="1.4"
          />
          <rect x="14.5" y="13.2" width="19" height="2.6" fill="#44403c" />
        </>
      )}

      {characterId === "scholar" && (
        <>
          {/* Fringe Bangs + Hairclip */}
          <path
            d="M12.5 19.5C13 12.5 17.8 9.8 24 9.8C30.2 9.8 35 12.5 35.5 19.5C32 16 28 14.8 24 15.4C20 14.8 16 16 12.5 19.5Z"
            fill="#292524"
            stroke="#1c1917"
            strokeWidth="1.3"
          />
          <rect x="29.5" y="14.2" width="4.5" height="2" rx="1" fill={color} />
          {/* Stylish Round Glasses */}
          <circle cx="19.6" cy="23" r="3.6" stroke="#1c1917" strokeWidth="1.4" fill="rgba(255,255,255,0.18)" />
          <circle cx="28.4" cy="23" r="3.6" stroke="#1c1917" strokeWidth="1.4" fill="rgba(255,255,255,0.18)" />
          <line x1="23.2" y1="23" x2="24.8" y2="23" stroke="#1c1917" strokeWidth="1.4" />
        </>
      )}

      {characterId === "engineer" && (
        <>
          {/* Safety Hardhat + Visor Goggles */}
          <path
            d="M11.5 17C11.5 9.8 17 6.5 24 6.5C31 6.5 36.5 9.8 36.5 17H11.5Z"
            fill="#eab308"
            stroke="#1c1917"
            strokeWidth="1.4"
          />
          <rect x="10" y="15.5" width="28" height="3" rx="1.5" fill="#ca8a04" stroke="#1c1917" strokeWidth="1.3" />
          {/* Goggles on brow */}
          <rect x="15.5" y="10.8" width="6.5" height="4.2" rx="1.6" fill="#38bdf8" stroke="#1c1917" strokeWidth="1.2" />
          <rect x="26" y="10.8" width="6.5" height="4.2" rx="1.6" fill="#38bdf8" stroke="#1c1917" strokeWidth="1.2" />
          <line x1="22" y1="12.8" x2="26" y2="12.8" stroke="#1c1917" strokeWidth="1.3" />
        </>
      )}

      {characterId === "captain" && (
        <>
          {/* Classic Officer Peaked Cap */}
          <path
            d="M13 15.5L11.5 9.5C16.5 6.8 31.5 6.8 36.5 9.5L35 15.5H13Z"
            fill="#faf7ef"
            stroke="#1c1917"
            strokeWidth="1.4"
          />
          <rect x="13" y="13.5" width="22" height="3" fill="#1e293b" stroke="#1c1917" strokeWidth="1.1" />
          <path d="M13 16.5C18 18.8 30 18.8 35 16.5H13Z" fill="#0f172a" />
          <circle cx="24" cy="11.2" r="2.1" fill="#eab308" stroke="#1c1917" strokeWidth="0.9" />
        </>
      )}

      {characterId === "artist" && (
        <>
          {/* Tilted French Beret */}
          <path
            d="M10.5 16.5C10.5 10.5 18 7.5 26.5 8.5C34.5 9.5 38 13.5 36.5 17.2C32.5 15.2 16 15.2 10.5 16.5Z"
            fill="#1c1917"
            stroke="#0a0a0a"
            strokeWidth="1.3"
          />
          <path d="M24 8.2L25.8 5.8" stroke="#1c1917" strokeWidth="1.8" strokeLinecap="round" />
        </>
      )}

      {characterId === "chef" && (
        <>
          {/* Tall Puffy White Chef Toque Hat */}
          <path
            d="M13 15.8C10 12.8 11.2 7.5 15.8 7.2C17.4 4.2 22 3.2 24 4.4C26 3.2 30.6 4.2 32.2 7.2C36.8 7.5 38 12.8 35 15.8H13Z"
            fill="#faf7ef"
            stroke="#1c1917"
            strokeWidth="1.4"
          />
          <rect x="13.5" y="13.8" width="21" height="3.2" rx="1.2" fill="#e7e0d0" stroke="#1c1917" strokeWidth="1.2" />
          <line x1="20" y1="7.5" x2="20" y2="12.5" stroke="#c8bfab" strokeWidth="1.1" strokeLinecap="round" />
          <line x1="24" y1="6.8" x2="24" y2="12.5" stroke="#c8bfab" strokeWidth="1.1" strokeLinecap="round" />
          <line x1="28" y1="7.5" x2="28" y2="12.5" stroke="#c8bfab" strokeWidth="1.1" strokeLinecap="round" />
        </>
      )}

      {characterId === "detective" && (
        <>
          {/* Classic Deerstalker Detective Cap */}
          <path
            d="M12.5 16.5C12.8 9.8 17.8 6.8 24 6.8C30.2 6.8 35.2 9.8 35.5 16.5H12.5Z"
            fill="#6b5c49"
            stroke="#1c1917"
            strokeWidth="1.4"
          />
          <path
            d="M8.5 16.8C13.5 14.8 34.5 14.8 39.5 16.8C37.5 18.8 32 19 24 19C16 19 10.5 18.8 8.5 16.8Z"
            fill="#4d4134"
            stroke="#1c1917"
            strokeWidth="1.3"
          />
          <path d="M24 6.8V15.5" stroke="#1c1917" strokeWidth="1.1" />
          <circle cx="24" cy="6.8" r="1.6" fill="#4d4134" stroke="#1c1917" strokeWidth="1" />
        </>
      )}
    </svg>
  );
};

interface CharacterSpriteProps {
  avatar: string;
  color: string;
  name?: string;
  mode?: "board" | "portrait";
  size?: number;
  position?: number;
  is3D?: boolean;
  isActiveTurn?: boolean;
  isMoving?: boolean;
  className?: string;
}

export const CharacterSprite: React.FC<CharacterSpriteProps> = ({
  avatar,
  color,
  name,
  mode = "board",
  size,
  position = 0,
  is3D = false,
  isActiveTurn = false,
  isMoving = false,
  className = "",
}) => {
  const characterId = resolveCharacterId(avatar);

  if (mode === "portrait") {
    return (
      <div className={`inline-flex items-center justify-center ${className}`}>
        <CharacterFigureSvg
          characterId={characterId}
          color={color}
          size={size ?? 30}
        />
      </div>
    );
  }

  const facing = getFacingDirection(position);
  const figureSize = size ?? 30;
  const shadowWidth = Math.max(12, Math.round(figureSize * 0.78));
  const shadowHeight = Math.max(4, Math.round(figureSize * 0.25));
  const ringWidth = Math.max(16, Math.round(figureSize * 1.0));
  const ringHeight = Math.max(6, Math.round(figureSize * 0.36));

  return (
    <div
      className={`relative flex flex-col items-center justify-end pointer-events-none ${className}`}
      style={{
        transformStyle: "preserve-3d",
        transformOrigin: "bottom center",
      }}
      title={name}
    >
      {/* Active Turn Glow Ring flat on the board plane */}
      {isActiveTurn && (
        <motion.div
          animate={{ scale: [0.95, 1.18, 0.95], opacity: [0.45, 0.9, 0.45] }}
          transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut" }}
          className="absolute bottom-[-2px] rounded-full"
          style={{
            width: ringWidth,
            height: ringHeight,
            border: `2px solid ${color}`,
            boxShadow: `0 0 8px ${color}88`,
          }}
        />
      )}

      {/* Ground Contact Shadow */}
      <motion.div
        key={`shadow-${isMoving ? position : "idle"}`}
        animate={
          isMoving
            ? { scale: [1, 0.65, 1.1, 1], opacity: [0.42, 0.22, 0.48, 0.42] }
            : isActiveTurn
              ? { scale: [1, 0.92, 1], opacity: [0.42, 0.34, 0.42] }
              : { scale: 1, opacity: 0.38 }
        }
        transition={
          isMoving
            ? { duration: 0.16, ease: "easeOut" }
            : isActiveTurn
              ? { duration: 1.8, repeat: Infinity, ease: "easeInOut" }
              : { duration: 0.2 }
        }
        style={{ width: shadowWidth, height: shadowHeight }}
        className="rounded-full bg-stone-950/60 blur-[1px] translate-y-0.5"
      />

      {/* Upright Standing 2.5D Wrapper (counter-rotates board tilt) */}
      <div
        className="transition-transform duration-500 ease-out"
        style={{
          transformOrigin: "bottom center",
          transform: is3D
            ? "translateZ(3px) rotateX(-22deg)"
            : "translateZ(2px) rotateX(0deg)",
        }}
      >
        {/* Hop / Idle Breathing Motion */}
        <motion.div
          key={`hop-${isMoving ? position : "idle"}`}
          initial={isMoving ? { y: 0, scaleX: 1, scaleY: 1 } : false}
          animate={
            isMoving
              ? {
                  y: [0, -14, 0],
                  scaleY: [1, 1.12, 0.88, 1],
                  scaleX: [1, 0.92, 1.1, 1],
                }
              : isActiveTurn
                ? {
                    y: [0, -3, 0],
                    scaleY: [1, 1.03, 1],
                  }
                : { y: 0, scaleX: 1, scaleY: 1 }
          }
          transition={
            isMoving
              ? { duration: 0.16, ease: [0.22, 1, 0.36, 1] }
              : isActiveTurn
                ? { duration: 1.8, repeat: Infinity, ease: "easeInOut" }
                : { duration: 0.2 }
          }
          style={{ transformOrigin: "bottom center" }}
        >
          {/* Directional Horizontal Flip */}
          <div
            className="transition-transform duration-200 ease-out drop-shadow-[0_3px_2px_rgba(0,0,0,0.35)]"
            style={{
              transform: `scaleX(${facing})`,
            }}
          >
            <CharacterFigureSvg
              characterId={characterId}
              color={color}
              size={figureSize}
            />
          </div>
        </motion.div>
      </div>
    </div>
  );
};
