import type { ChessColor, ChessPieceType } from "../types";

interface ChessPieceSvgProps {
  type: ChessPieceType;
  color: ChessColor;
  className?: string;
}

/**
 * 12 hand-crafted Staunton SVG chess pieces (strictly zero Unicode chess glyphs).
 * White: warm ivory fill + dark slate stroke.
 * Black: deep obsidian charcoal fill + subtle bright silver rim & inner detail strokes
 * so pieces stay razor-sharp against dark squares.
 */
export function ChessPieceSvg({
  type,
  color,
  className = "h-full w-full",
}: ChessPieceSvgProps) {
  const isWhite = color === "w";
  const fill = isWhite ? "#f4efe4" : "#1d2027";
  const fillAlt = isWhite ? "#e3dac8" : "#2b303a";
  const stroke = isWhite ? "#191c22" : "#d4d6dc";
  const detailStroke = isWhite ? "#353945" : "#aeb4c0";
  const strokeWidth = isWhite ? 1.55 : 1.35;

  return (
    <svg
      viewBox="0 0 45 45"
      className={`select-none drop-shadow-[0_2px_3px_rgba(0,0,0,0.45)] ${className}`}
      aria-hidden="true"
    >
      {type === "p" && (
        <g
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {/* Classic Staunton Pawn */}
          <path d="M22.5 9.5c-2.6 0-4.7 2.1-4.7 4.7 0 1.4.6 2.7 1.6 3.5-2.6 1.2-4.2 3.4-4.2 6 0 2.1 1 3.9 2.6 5.1-3.1 1.4-5.8 4.4-5.8 9.2h21c0-4.8-2.7-7.8-5.8-9.2 1.6-1.2 2.6-3 2.6-5.1 0-2.6-1.6-4.8-4.2-6 1-.8 1.6-2.1 1.6-3.5 0-2.6-2.1-4.7-4.7-4.7z" />
          <path d="M11 38h23v2.4H11z" fill={fillAlt} />
          <path
            d="M17.5 18.6h10M16 29.2h13"
            fill="none"
            stroke={detailStroke}
            strokeWidth={1.1}
          />
        </g>
      )}

      {type === "r" && (
        <g
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {/* Staunton Crenellated Rook */}
          <path d="M11.5 9.5h4.2v3.2h4.2V9.5h5.2v3.2h4.2V9.5h4.2v7.2l-3.2 2.8v11.8l2.8 2.8v3.7H11.9v-3.7l2.8-2.8V19.5l-3.2-2.8V9.5z" />
          <path d="M9.5 37.8h26v2.7h-26z" fill={fillAlt} />
          <path
            d="M14.8 19.5h15.4M14.8 31.3h15.4M12.2 34.4h20.6"
            fill="none"
            stroke={detailStroke}
            strokeWidth={1.15}
          />
        </g>
      )}

      {type === "n" && (
        <g
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {/* Sculpted Staunton Knight */}
          <path d="M19.5 10.2c2.2-1.2 5.4-1.2 8.2.4 3.4 1.9 6.2 5.8 6.8 12.2.5 5.1-.2 10-1.4 14.4H13.4c.5-4.3 2.7-7.7 5.6-10.3-1.4-.4-2.8-.2-4.2.5-1.4.7-2.6.9-3.6.3-.9-.6-1.2-1.9-.6-3.1.8-1.6 2.6-3.4 4.2-5.1 1-1.1 1.6-2.4 1.9-3.9l-1.5-2.6 2.5-.9 1.8 1.5z" />
          <path d="M10.5 37.2h24v3.2h-24z" fill={fillAlt} />
          {/* Eye & Bridle Mane Detail */}
          <circle
            cx={18.6}
            cy={16.8}
            r={1.15}
            fill={detailStroke}
            stroke="none"
          />
          <path
            d="M13.3 23.6c.5-.4 1-.6 1.5-.6M26.5 13.5c2.9 2.3 4.8 6.2 5.1 11.4.2 3.1-.1 6.4-.8 9.2"
            fill="none"
            stroke={detailStroke}
            strokeWidth={1.2}
          />
        </g>
      )}

      {type === "b" && (
        <g
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {/* Staunton Mitre Bishop */}
          <circle cx={22.5} cy={8.2} r={2.3} />
          <path d="M22.5 10.6c-4.9 2.4-7.8 6.4-7.8 10.7 0 2.9 1.4 5.3 3.7 6.8l-1.3 4.3h10.8l-1.3-4.3c2.3-1.5 3.7-3.9 3.7-6.8 0-4.3-2.9-8.3-7.8-10.7z" />
          <path d="M15.2 32.4h14.6l2.7 4.8H12.5l2.7-4.8z" fill={fillAlt} />
          <path d="M10.2 37.2h24.6v3.1H10.2z" fill={fillAlt} />
          {/* Mitre diagonal cleft & cross accent */}
          <path
            d="M25.6 14.5l-4.2 4.6M22.5 19.6v5.2M20 22.2h5M17.2 28.2h10.6"
            fill="none"
            stroke={detailStroke}
            strokeWidth={1.25}
          />
        </g>
      )}

      {type === "q" && (
        <g
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {/* Staunton 5-Point Coronet Queen */}
          <circle cx={7.8} cy={13.2} r={2} />
          <circle cx={14.8} cy={10} r={2} />
          <circle cx={22.5} cy={8.8} r={2.2} />
          <circle cx={30.2} cy={10} r={2} />
          <circle cx={37.2} cy={13.2} r={2} />
          <path d="M9 15.2l4.5 13.8h18L36 15.2l-5.8 7.6-0.2-10.6-4.7 9.4-2.8-10.4-2.8 10.4-4.7-9.4-.2 10.6L9 15.2z" />
          <path d="M13 29h19l2 4.2H11l2-4.2z" fill={fillAlt} />
          <path d="M10 33.2h25v3.6H10z" />
          <path d="M9.5 36.8h26v3.2h-26z" fill={fillAlt} />
          <path
            d="M12.5 31.2c6.5-1.1 13.5-1.1 20 0M11.5 35h22"
            fill="none"
            stroke={detailStroke}
            strokeWidth={1.15}
          />
        </g>
      )}

      {type === "k" && (
        <g
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {/* Staunton Imperial Cross King */}
          <path d="M22.5 6.4v6.2M19.6 9.1h5.8" fill="none" strokeWidth={1.9} />
          <path d="M22.5 12.6c-1.8 0-3.2 1.3-3.2 2.9 0 1.3.8 2.4 2 2.8h2.4c1.2-.4 2-1.5 2-2.8 0-1.6-1.4-2.9-3.2-2.9z" />
          <path d="M11.6 31.4c-2.6-2.4-4-5.5-4-8.5 0-4.4 3.2-7.5 7.2-7.5 3.2 0 5.9 1.9 7.7 4.9 1.8-3 4.5-4.9 7.7-4.9 4 0 7.2 3.1 7.2 7.5 0 3-1.4 6.1-4 8.5H11.6z" />
          <path d="M11.5 31.4h22v4.6h-22z" fill={fillAlt} />
          <path d="M9.8 36h25.4v3.8H9.8z" />
          <path
            d="M22.5 20.3v10.6M13 33.6c6-1.1 13-1.1 19 0M11.5 37.9h22"
            fill="none"
            stroke={detailStroke}
            strokeWidth={1.2}
          />
        </g>
      )}
    </svg>
  );
}
