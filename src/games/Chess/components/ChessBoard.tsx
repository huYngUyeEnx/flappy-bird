import { motion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { FILES, RANKS } from "../constants";
import type {
  BoardPiece,
  ChessSnapshot,
  ChessSquare,
  LegalTarget,
} from "../types";
import { ChessPieceSvg } from "./ChessPieces";

interface ChessBoardProps {
  snapshot: ChessSnapshot;
  flipped: boolean;
  selectedSquare: ChessSquare | null;
  canInteract: boolean;
  onSelectSquare: (square: ChessSquare | null) => void;
  onAttemptMove: (from: ChessSquare, to: ChessSquare) => boolean;
}

interface DragState {
  from: ChessSquare;
  piece: BoardPiece;
  startX: number;
  startY: number;
  x: number;
  y: number;
  isDragging: boolean;
  hoverSquare: ChessSquare | null;
}

function getSquareFromPoint(
  clientX: number,
  clientY: number,
  rect: DOMRect,
  flipped: boolean
): ChessSquare | null {
  const relX = clientX - rect.left;
  const relY = clientY - rect.top;
  if (relX < 0 || relY < 0 || relX >= rect.width || relY >= rect.height) {
    return null;
  }
  const colIdx = Math.min(7, Math.max(0, Math.floor((relX / rect.width) * 8)));
  const rowIdx = Math.min(7, Math.max(0, Math.floor((relY / rect.height) * 8)));

  const fileIdx = flipped ? 7 - colIdx : colIdx;
  const rankIdx = flipped ? 7 - rowIdx : rowIdx;
  return `${FILES[fileIdx]}${RANKS[rankIdx]}` as ChessSquare;
}

export default function ChessBoard({
  snapshot,
  flipped,
  selectedSquare,
  canInteract,
  onSelectSquare,
  onAttemptMove,
}: ChessBoardProps) {
  const gridRef = useRef<HTMLDivElement | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const dragRef = useRef<DragState | null>(null);
  dragRef.current = drag;

  const activeSourceSquare = drag?.from ?? selectedSquare;

  const legalTargetMap = useMemo(() => {
    const map = new Map<ChessSquare, LegalTarget>();
    if (!activeSourceSquare) return map;
    const targets = snapshot.legalTargetsBySquare[activeSourceSquare] ?? [];
    for (const t of targets) {
      map.set(t.to, t);
    }
    return map;
  }, [activeSourceSquare, snapshot.legalTargetsBySquare]);

  // Global pointer tracking during active drag so release outside cell still resolves cleanly
  useEffect(() => {
    if (!drag) return;

    const handlePointerMove = (e: PointerEvent) => {
      const cur = dragRef.current;
      if (!cur || !gridRef.current) return;

      const dist = Math.hypot(e.clientX - cur.startX, e.clientY - cur.startY);
      const isDragging = cur.isDragging || dist > 6;
      const hoverSquare = getSquareFromPoint(
        e.clientX,
        e.clientY,
        gridRef.current.getBoundingClientRect(),
        flipped
      );

      setDrag({
        ...cur,
        x: e.clientX,
        y: e.clientY,
        isDragging,
        hoverSquare,
      });
    };

    const handlePointerUp = (e: PointerEvent) => {
      const cur = dragRef.current;
      setDrag(null);
      if (!cur || !gridRef.current) return;

      const dropSquare = getSquareFromPoint(
        e.clientX,
        e.clientY,
        gridRef.current.getBoundingClientRect(),
        flipped
      );

      if (cur.isDragging) {
        if (dropSquare && dropSquare !== cur.from) {
          const moved = onAttemptMove(cur.from, dropSquare);
          if (!moved) {
            // Keep piece selected so user can still tap destination if drop missed slightly
            onSelectSquare(cur.from);
          }
        }
      }
    };

    const handlePointerCancel = () => {
      setDrag(null);
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerCancel);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerCancel);
    };
  }, [drag !== null, flipped, onAttemptMove, onSelectSquare]);

  const handleSquarePointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    square: ChessSquare,
    piece: BoardPiece | null
  ) => {
    if (e.button !== 0 || !canInteract) return;

    // 1. If a friendly piece is already selected and user taps/clicks a legal target square -> move!
    if (selectedSquare && selectedSquare !== square) {
      const targets = snapshot.legalTargetsBySquare[selectedSquare] ?? [];
      if (targets.some((t) => t.to === square)) {
        onAttemptMove(selectedSquare, square);
        return;
      }
    }

    // 2. Clicking a piece of the active turn -> select & arm drag
    if (piece && piece.color === snapshot.turn) {
      // Clicking the already-selected square toggles it off (unless dragged)
      if (selectedSquare === square) {
        onSelectSquare(null);
      } else {
        onSelectSquare(square);
      }

      setDrag({
        from: square,
        piece,
        startX: e.clientX,
        startY: e.clientY,
        x: e.clientX,
        y: e.clientY,
        isDragging: false,
        hoverSquare: square,
      });
      return;
    }

    // 3. Clicking empty or enemy non-target square clears selection
    if (selectedSquare) {
      onSelectSquare(null);
    }
  };

  // Build ordered 64 display cells respecting flipped state
  const displayCells: Array<{
    displayRow: number;
    displayCol: number;
    square: ChessSquare;
    piece: BoardPiece | null;
    isLight: boolean;
    fileLabel: string | null;
    rankLabel: string | null;
  }> = [];

  for (let displayRow = 0; displayRow < 8; displayRow++) {
    for (let displayCol = 0; displayCol < 8; displayCol++) {
      const boardRow = flipped ? 7 - displayRow : displayRow;
      const boardCol = flipped ? 7 - displayCol : displayCol;
      const square = `${FILES[boardCol]}${RANKS[boardRow]}` as ChessSquare;
      const piece = snapshot.board[boardRow][boardCol];
      const isLight = (boardRow + boardCol) % 2 === 0;

      displayCells.push({
        displayRow,
        displayCol,
        square,
        piece,
        isLight,
        fileLabel: displayRow === 7 ? FILES[boardCol] : null,
        rankLabel: displayCol === 0 ? RANKS[boardRow] : null,
      });
    }
  }

  return (
    <div className="relative w-full max-w-[min(94vw,74vh,640px)] select-none sm:max-w-[min(86vw,78vh,640px)]">
      {/* Premium Dark Monochrome Stone Tabletop Frame */}
      <div className="rounded-xl border border-zinc-800 bg-[#14161b] p-2 shadow-[0_24px_60px_rgba(0,0,0,0.68)] sm:p-3">
        <div
          ref={gridRef}
          className="relative grid aspect-square w-full touch-none grid-cols-8 grid-rows-8 overflow-hidden rounded-lg border border-zinc-700/70"
        >
          {displayCells.map((cell) => {
            const isSelected = selectedSquare === cell.square;
            const isLastFrom = snapshot.lastMove?.from === cell.square;
            const isLastTo = snapshot.lastMove?.to === cell.square;
            const isInCheck = snapshot.inCheckSquare === cell.square;
            const legalTarget = legalTargetMap.get(cell.square) ?? null;
            const isDragHover =
              drag?.isDragging && drag.hoverSquare === cell.square;
            const isBeingDragged =
              drag?.isDragging && drag.from === cell.square;
            const isMovablePiece =
              canInteract &&
              cell.piece !== null &&
              cell.piece.color === snapshot.turn;

            // Warm stone light square vs cool graphite dark square
            const baseBg = cell.isLight ? "bg-[#b6b0a4]" : "bg-[#494f59]";

            return (
              /* OUTER POSITIONING CELL: pure static grid div — ZERO motion transform here */
              <div
                key={cell.square}
                onPointerDown={(e) =>
                  handleSquarePointerDown(e, cell.square, cell.piece)
                }
                className={`relative flex items-center justify-center ${baseBg} ${
                  isMovablePiece
                    ? "cursor-grab active:cursor-grabbing"
                    : legalTarget
                      ? "cursor-pointer"
                      : "cursor-default"
                }`}
              >
                {/* Last Move Subtle Warm Highlight */}
                {(isLastFrom || isLastTo) && (
                  <div
                    className={`pointer-events-none absolute inset-0 ${
                      isLastTo ? "bg-amber-300/32" : "bg-amber-300/20"
                    }`}
                  />
                )}

                {/* Selected Square Ring */}
                {isSelected && (
                  <div className="pointer-events-none absolute inset-0 bg-amber-400/28 ring-2 ring-inset ring-amber-200/80" />
                )}

                {/* King In Check Soft Crimson Aura */}
                {isInCheck && (
                  <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle,rgba(239,68,68,0.82)_0%,rgba(220,38,38,0.34)_56%,transparent_76%)]" />
                )}

                {/* Drag Hover Highlight */}
                {isDragHover && (
                  <div className="pointer-events-none absolute inset-0 ring-2 ring-inset ring-zinc-100/85" />
                )}

                {/* Legal Move Target Indicator */}
                {legalTarget && !legalTarget.isCapture && (
                  <div className="pointer-events-none z-10 h-[28%] w-[28%] rounded-full bg-zinc-950/38 ring-1 ring-white/25" />
                )}
                {legalTarget && legalTarget.isCapture && (
                  <div className="pointer-events-none absolute inset-[6%] z-10 rounded-full border-[4px] border-zinc-950/45 ring-1 ring-white/25 sm:border-[5px]" />
                )}

                {/* Edge Coordinate Labels */}
                {cell.rankLabel && (
                  <span
                    className={`pointer-events-none absolute left-1 top-0.5 font-mono text-[9px] font-bold leading-none sm:text-[10px] ${
                      cell.isLight ? "text-zinc-800/75" : "text-zinc-200/70"
                    }`}
                  >
                    {cell.rankLabel}
                  </span>
                )}
                {cell.fileLabel && (
                  <span
                    className={`pointer-events-none absolute bottom-0.5 right-1 font-mono text-[9px] font-bold leading-none sm:text-[10px] ${
                      cell.isLight ? "text-zinc-800/75" : "text-zinc-200/70"
                    }`}
                  >
                    {cell.fileLabel}
                  </span>
                )}

                {/* INNER ANIMATION LAYER: separate from grid cell positioning */}
                {cell.piece && (
                  <motion.div
                    key={`${cell.square}-${cell.piece.color}-${cell.piece.type}`}
                    initial={{ scale: 0.88, opacity: 0.7 }}
                    animate={{
                      scale: isSelected ? 1.06 : 1,
                      opacity: isBeingDragged ? 0.22 : 1,
                    }}
                    transition={{
                      type: "spring",
                      stiffness: 420,
                      damping: 30,
                      mass: 0.6,
                    }}
                    className="pointer-events-none relative z-20 h-[84%] w-[84%]"
                  >
                    <ChessPieceSvg
                      type={cell.piece.type}
                      color={cell.piece.color}
                    />
                  </motion.div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Floating Drag Ghost Piece (independent fixed layer, zero layout shift) */}
      {drag?.isDragging && (
        <div
          className="pointer-events-none fixed z-50 h-16 w-16 sm:h-20 sm:w-20"
          style={{
            left: drag.x,
            top: drag.y,
            transform: "translate(-50%, -50%) scale(1.12)",
          }}
        >
          <ChessPieceSvg type={drag.piece.type} color={drag.piece.color} />
        </div>
      )}
    </div>
  );
}
