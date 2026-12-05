/**
 * The highlight: a thin outline around one region, with the rest of the screen dimmed.
 *
 * It is the look of the prototype's own guided tour: the same shade, the same primary-colour
 * ring and soft halo, the same corner radius family.
 */

import { useRef } from "react";
import { Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { usePlacement } from "./stage";
import type { RegionName } from "./regions";

/** Tokens from the prototype's theme and tour. */
const PRIMARY = "#1132ee";
const HALO = "rgba(17, 50, 238, 0.22)";
const SHADE = 0.45;

/** Space between the region and the outline, and the outline's corner radius, in stage pixels. */
const PADDING = 6;
const RADIUS = 14;

/** Seconds a highlight takes to fade in or out. */
const FADE = 0.45;

export function Spotlight({ region, from, to }: { region: RegionName; from: number; to: number }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const seconds = frame / fps;
  const element = useRef<HTMLDivElement>(null);

  const strength = interpolate(seconds, [from, from + FADE, to - FADE, to], [0, 1, 1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.quad),
  });

  usePlacement(({ measure }) => {
    const node = element.current;
    if (!node) return;
    const box = strength > 0 ? measure(region) : null;
    if (!box) {
      node.style.opacity = "0";
      return;
    }
    node.style.opacity = String(strength);
    node.style.left = `${box.x - PADDING}px`;
    node.style.top = `${box.y - PADDING}px`;
    node.style.width = `${box.width + PADDING * 2}px`;
    node.style.height = `${box.height + PADDING * 2}px`;
  });

  return (
    <div
      ref={element}
      aria-hidden="true"
      style={{
        position: "absolute",
        opacity: 0,
        borderRadius: RADIUS,
        pointerEvents: "none",
        // The outline, its halo, and one very wide shadow that dims everything else.
        boxShadow: `0 0 0 2px ${PRIMARY}, 0 0 0 7px ${HALO}, 0 0 0 4000px rgba(0, 0, 0, ${SHADE})`,
      }}
    />
  );
}
