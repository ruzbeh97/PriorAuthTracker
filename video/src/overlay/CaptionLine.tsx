/**
 * A burned-in caption: one short line in the bottom third of the frame.
 *
 * It sits on the frame, not on the interface, so the camera never moves it. Walkthrough.tsx
 * uses it through `Caption` (see overlays.ts), which gives each one its own start and length.
 */

import type { CSSProperties } from "react";
import { Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";

/** Tokens from the prototype's theme: its dark surface, and the typeface it sets everything in. */
const SURFACE = "#1a1a1a";
const TYPEFACE = "'Satoshi', system-ui, sans-serif";

/** How long a caption takes to arrive and to leave, in seconds. */
const ARRIVE = 0.3;
const LEAVE = 0.25;

type CaptionProps = {
  readonly children: string;
  readonly style?: CSSProperties;
};

export function CaptionLine({ children, style }: CaptionProps) {
  const frame = useCurrentFrame();
  const { fps, width, height, durationInFrames } = useVideoConfig();

  const arrive = interpolate(frame, [0, ARRIVE * fps], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
  const leave = interpolate(frame, [durationInFrames - LEAVE * fps, durationInFrames], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.in(Easing.quad),
  });

  // Sized from the frame, so the square cut gets a caption in proportion.
  const size = Math.max(Math.round(width * 0.028), 44);

  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: Math.round(height * 0.075),
        display: "flex",
        justifyContent: "center",
        ...style,
      }}
    >
      <div
        style={{
          opacity: arrive * leave,
          translate: `0 ${(1 - arrive) * size * 0.3}px`,
          maxWidth: width * 0.82,
          padding: `${size * 0.36}px ${size * 0.72}px`,
          borderRadius: size * 0.36,
          backgroundColor: SURFACE,
          color: "white",
          fontFamily: TYPEFACE,
          fontSize: size,
          fontWeight: 500,
          lineHeight: 1.25,
          letterSpacing: "-0.005em",
          textAlign: "center",
          textWrap: "balance",
        }}
      >
        {children}
      </div>
    </div>
  );
}
