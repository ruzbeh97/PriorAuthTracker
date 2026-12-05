/**
 * The viewer's stand-in: a pointer that travels to each region ahead of the camera, and a
 * ripple where it clicks.
 *
 * It is drawn on the stage, so it grows with the interface when the camera goes in. Each move
 * ends on a named region, measured on screen, and follows a shallow arc with a slow start and
 * a slow stop.
 */

import { useRef } from "react";
import { Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { usePlacement } from "./stage";
import type { RegionName } from "./regions";

export type CursorMove = {
  /** The cursor travels between these two times and rests on the target afterwards. */
  from: number;
  to: number;
  region: RegionName;
  /** The point of the region to stop on, as a share of its width and height. */
  anchor: readonly [number, number];
  /** When it clicks, if it does. */
  click?: number;
};

type Point = { x: number; y: number };

/** Tokens from the prototype's theme. */
const INK = "#1a1a1a";
const PRIMARY = "#1132ee";

/** The pointer's height in stage pixels. */
const SIZE = 30;

/** How far the path bows away from a straight line, as a share of its length. */
const ARC = 0.14;

const travel = Easing.inOut(Easing.cubic);

/** Seconds: fading in or out, the press of a click, and the ripple that follows it. */
const FADE = 0.3;
const PRESS = 0.12;
const RIPPLE = 0.5;

function pointOnArc(from: Point, to: Point, progress: number): Point {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  // The control point sits off the middle of the line, always on its upper side.
  const side = dx >= 0 ? 1 : -1;
  const control = { x: (from.x + to.x) / 2 + dy * ARC * side, y: (from.y + to.y) / 2 - dx * ARC * side };
  const rest = 1 - progress;
  return {
    x: rest * rest * from.x + 2 * rest * progress * control.x + progress * progress * to.x,
    y: rest * rest * from.y + 2 * rest * progress * control.y + progress * progress * to.y,
  };
}

export function Cursor({
  moves,
  home,
  visible,
}: {
  /** In time order. */
  moves: readonly CursorMove[];
  /** Where it waits before the first move, as a share of the stage. */
  home: readonly [number, number];
  /** The spans of time it is on screen for. */
  visible: readonly { from: number; to: number }[];
}) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const seconds = frame / fps;
  const pointer = useRef<HTMLDivElement>(null);
  const ripple = useRef<HTMLDivElement>(null);

  const opacity = visible.reduce(
    (most, span) =>
      Math.max(
        most,
        interpolate(seconds, [span.from, span.from + FADE, span.to - FADE, span.to], [0, 1, 1, 0], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        }),
      ),
    0,
  );

  // The click that is pressing or rippling now, if any.
  const click = moves.map((move) => move.click).findLast((at) => at !== undefined && seconds >= at - PRESS);
  const sinceClick = click === undefined ? Infinity : seconds - click;
  const pressed = interpolate(sinceClick, [-PRESS, 0, PRESS], [0, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const spread = interpolate(sinceClick, [0, RIPPLE], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });

  usePlacement(({ measure, stage }) => {
    const node = pointer.current;
    const ring = ripple.current;
    if (!node || !ring) return;

    const stop = (move: CursorMove): Point | null => {
      const box = measure(move.region);
      return box ? { x: box.x + box.width * move.anchor[0], y: box.y + box.height * move.anchor[1] } : null;
    };

    // Where each finished or current move ends, falling back to wherever the cursor was.
    let position: Point = { x: stage.width * home[0], y: stage.height * home[1] };
    for (const move of moves) {
      if (seconds < move.from) break;
      const target = stop(move) ?? position;
      const progress = travel(Math.min(1, (seconds - move.from) / (move.to - move.from)));
      position = progress >= 1 ? target : pointOnArc(position, target, progress);
    }

    node.style.opacity = String(opacity);
    node.style.transform = `translate(${position.x}px, ${position.y}px) scale(${1 - pressed * 0.12})`;

    const showRipple = sinceClick >= 0 && sinceClick < RIPPLE;
    ring.style.opacity = showRipple ? String((1 - spread) * 0.9 * opacity) : "0";
    ring.style.transform = `translate(${position.x}px, ${position.y}px) scale(${0.35 + spread * 0.65})`;
  });

  return (
    <>
      <div
        ref={ripple}
        aria-hidden="true"
        style={{ position: "absolute", left: 0, top: 0, opacity: 0, pointerEvents: "none", transformOrigin: "0 0" }}
      >
        <div
          style={{
            position: "absolute",
            left: -SIZE,
            top: -SIZE,
            width: SIZE * 2,
            height: SIZE * 2,
            borderRadius: "50%",
            border: `2.5px solid ${PRIMARY}`,
            backgroundColor: "rgba(17, 50, 238, 0.12)",
            // A white edge outside the ring, so it also shows on the primary-colour buttons.
            boxShadow: "0 0 0 2px rgba(255, 255, 255, 0.85)",
          }}
        />
      </div>
      <div
        ref={pointer}
        aria-hidden="true"
        style={{ position: "absolute", left: 0, top: 0, opacity: 0, pointerEvents: "none", transformOrigin: "0 0" }}
      >
        {/* The tip of the arrow is the point that lands on the target. */}
        <svg
          width={SIZE * 0.82}
          height={SIZE}
          viewBox="0 0 18 22"
          style={{ display: "block", marginLeft: -1.6, marginTop: -1.6, filter: "drop-shadow(0 1px 2px rgba(0, 0, 0, 0.35))" }}
        >
          <path
            d="M1 1 L1 17 L5.5 13 L8.5 20.5 L11.5 19.2 L8.6 12 L14.5 12 Z"
            fill={INK}
            stroke="white"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    </>
  );
}
