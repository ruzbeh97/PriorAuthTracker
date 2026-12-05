/**
 * The closing card: the product's name and the one thing to remember, over the dashboard.
 *
 * It borrows the look of the prototype's own dialogs: the same shade over the page, a white
 * card with the same corner and shadow, set in the same typeface.
 */

import type { CSSProperties } from "react";
import { Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";

/** Tokens from the prototype's theme and dialogs. */
const INK = "#1a1a1a";
const SECONDARY = "#666666";
const PRIMARY = "#1132ee";
const SHADE = "rgba(0, 0, 0, 0.45)";
const SHADOW = "0px 16px 48px rgba(0, 0, 0, 0.28)";
const TYPEFACE = "'Satoshi', system-ui, sans-serif";

type EndCardProps = {
  /** The takeaway line. */
  readonly children: string;
  readonly product: string;
  readonly style?: CSSProperties;
};

export function EndCardPanel({ children, product, style }: EndCardProps) {
  const frame = useCurrentFrame();
  const { fps, width } = useVideoConfig();

  // The shade comes first, then the card, then the line under the name. Each starts slowly:
  // the shade covers the whole frame, so a fast start would read as a flash.
  const ease = { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.inOut(Easing.cubic) } as const;
  const shade = interpolate(frame, [0, 0.6 * fps], [0, 1], ease);
  const card = interpolate(frame, [0.3 * fps, 0.95 * fps], [0, 1], ease);
  const line = interpolate(frame, [1.0 * fps, 1.5 * fps], [0, 1], ease);

  // Sized from the frame, so the square cut gets a card in proportion.
  const unit = Math.max(width / 1920, 0.72);

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        ...style,
      }}
    >
      <div style={{ position: "absolute", inset: 0, backgroundColor: SHADE, opacity: shade }} />
      <div
        style={{
          position: "relative",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 22 * unit,
          maxWidth: width * 0.86,
          padding: `${64 * unit}px ${88 * unit}px`,
          borderRadius: 28 * unit,
          backgroundColor: "white",
          boxShadow: SHADOW,
          fontFamily: TYPEFACE,
          textAlign: "center",
          opacity: card,
          scale: 0.97 + card * 0.03,
        }}
      >
        <div style={{ width: 56 * unit, height: 6 * unit, borderRadius: 3 * unit, backgroundColor: PRIMARY }} />
        <div style={{ color: INK, fontSize: 84 * unit, fontWeight: 700, lineHeight: 1.1, letterSpacing: "-0.02em" }}>{product}</div>
        <div
          style={{
            color: SECONDARY,
            fontSize: 44 * unit,
            fontWeight: 500,
            lineHeight: 1.25,
            textWrap: "balance",
            opacity: line,
            translate: `0 ${(1 - line) * 10 * unit}px`,
          }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
