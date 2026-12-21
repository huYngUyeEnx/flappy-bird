import React from "react";
import { motion } from "motion/react";

interface Dice3DProps {
  values: readonly [number, number];
  isRolling: boolean;
  rollCount: number;
  isDoubles?: boolean;
  size?: number;
}

const PIP_LAYOUTS: Record<number, readonly number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

function getTargetAngles(value: number): { x: number; y: number } {
  switch (value) {
    case 1:
      return { x: 0, y: 0 };
    case 2:
      return { x: 0, y: -90 };
    case 3:
      return { x: -90, y: 0 };
    case 4:
      return { x: 90, y: 0 };
    case 5:
      return { x: 0, y: 90 };
    case 6:
    default:
      return { x: 0, y: 180 };
  }
}

interface SingleDieProps {
  value: number;
  index: number;
  isRolling: boolean;
  rollCount: number;
  isDoubles: boolean;
  size: number;
}

const SingleDie3D: React.FC<SingleDieProps> = ({
  value,
  index,
  isRolling,
  rollCount,
  isDoubles,
  size,
}) => {
  const half = size / 2;
  const target = getTargetAngles(value);
  const spinOffset = rollCount * 360;

  const faces: ReadonlyArray<{ faceValue: number; transform: string }> = [
    { faceValue: 1, transform: `translateZ(${half}px)` },
    { faceValue: 6, transform: `rotateY(180deg) translateZ(${half}px)` },
    { faceValue: 2, transform: `rotateY(90deg) translateZ(${half}px)` },
    { faceValue: 5, transform: `rotateY(-90deg) translateZ(${half}px)` },
    { faceValue: 3, transform: `rotateX(90deg) translateZ(${half}px)` },
    { faceValue: 4, transform: `rotateX(-90deg) translateZ(${half}px)` },
  ];

  const dir = index === 0 ? 1 : -1;

  return (
    <div
      className="relative flex flex-col items-center"
      style={{
        width: size,
        height: size,
        perspective: "460px",
      }}
    >
      {/* Tabletop Contact Shadow */}
      <motion.div
        animate={
          isRolling
            ? { scale: [1, 0.72, 1.05, 0.78, 1], opacity: [0.32, 0.16, 0.3, 0.18, 0.32] }
            : { scale: 1, opacity: 0.3 }
        }
        transition={
          isRolling
            ? { duration: 0.55, repeat: Infinity, ease: "easeInOut" }
            : { duration: 0.3 }
        }
        className="absolute -bottom-2.5 w-[85%] h-3 rounded-full bg-stone-900/50 blur-[3px] pointer-events-none"
      />

      {/* 3D Rotating Cube */}
      <motion.div
        animate={
          isRolling
            ? {
                rotateX: [
                  spinOffset,
                  spinOffset + 220 * dir,
                  spinOffset + 460 * dir,
                  spinOffset + 720 * dir,
                ],
                rotateY: [
                  spinOffset,
                  spinOffset + 280 * -dir,
                  spinOffset + 540 * -dir,
                  spinOffset + 720 * -dir,
                ],
                rotateZ: [0, 35 * dir, -25 * dir, 0],
                y: [0, -14, -4, -10, 0],
              }
            : {
                rotateX: spinOffset + target.x,
                rotateY: spinOffset + target.y,
                rotateZ: 0,
                y: 0,
              }
        }
        transition={
          isRolling
            ? { duration: 0.62, ease: "easeInOut", repeat: Infinity }
            : { type: "spring", stiffness: 210, damping: 20, mass: 0.9 }
        }
        style={{
          width: size,
          height: size,
          transformStyle: "preserve-3d",
          position: "relative",
        }}
      >
        {faces.map(({ faceValue, transform }) => {
          const pips = PIP_LAYOUTS[faceValue];
          const isOne = faceValue === 1;
          return (
            <div
              key={faceValue}
              style={{
                transform,
                backfaceVisibility: "hidden",
              }}
              className={`absolute inset-0 rounded-[9px] border-2 grid grid-cols-3 grid-rows-3 place-items-center p-1.5 ${
                isDoubles && !isRolling
                  ? "bg-[#fffdf6] border-[#2b7a4b] shadow-[inset_0_0_8px_rgba(43,122,75,0.18)]"
                  : "bg-[#faf7ef] border-[#cfc7b4] shadow-[inset_0_2px_4px_rgba(255,255,255,0.85),inset_0_-2px_5px_rgba(120,113,108,0.22)]"
              }`}
            >
              {Array.from({ length: 9 }).map((_, cellIdx) => {
                const hasPip = pips.includes(cellIdx);
                return (
                  <span
                    key={cellIdx}
                    className={`rounded-full transition-opacity ${
                      hasPip
                        ? isOne
                          ? "w-2.5 h-2.5 bg-[#c43536] shadow-[inset_0_1px_1.5px_rgba(0,0,0,0.45)]"
                          : "w-2 h-2 bg-[#1c1917] shadow-[inset_0_1px_1px_rgba(0,0,0,0.5)]"
                        : "w-2 h-2 opacity-0"
                    }`}
                  />
                );
              })}
            </div>
          );
        })}
      </motion.div>
    </div>
  );
};

export const Dice3D: React.FC<Dice3DProps> = ({
  values,
  isRolling,
  rollCount,
  isDoubles = false,
  size = 48,
}) => {
  return (
    <div
      className="flex items-center justify-center gap-5 py-1.5"
      aria-label={`Xúc xắc ${values[0]} và ${values[1]}`}
    >
      <SingleDie3D
        value={values[0]}
        index={0}
        isRolling={isRolling}
        rollCount={rollCount}
        isDoubles={isDoubles}
        size={size}
      />
      <SingleDie3D
        value={values[1]}
        index={1}
        isRolling={isRolling}
        rollCount={rollCount}
        isDoubles={isDoubles}
        size={size}
      />
    </div>
  );
};
