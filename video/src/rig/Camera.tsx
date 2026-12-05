/**
 * The camera: one wrapper that scales and moves the whole interface.
 *
 * The interface is laid out once, at a fixed size (the stage), and never re-flows. The camera
 * only changes how much of it the frame shows. A shot names a region and how far to go in; the
 * camera measures where that region is and frames it, easing from one shot to the next.
 *
 * Anything that has to follow a region (the highlight, the cursor) is drawn inside the stage
 * and placed with `usePlacement` (see stage.ts), so it moves and scales with the interface.
 */

import { useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { Easing, useCurrentFrame, useDelayRender, useVideoConfig } from "remotion";
import { STAGE_MARK } from "../setup/measure";
import { measureRegion, type Box, type RegionName } from "./regions";
import { StageContext, type Placement, type PlacementTools, type Size } from "./stage";

export type Shot = {
  /** Seconds from the start of the video at which the camera has arrived at this framing. */
  at: number;
  /** The region to frame. Left out for the whole screen. */
  region?: RegionName;
  /** How far in to go, where 1 is the whole screen. */
  zoom?: number;
  /** The point of the region the camera looks at, as a share of its width and height. Its centre by default. */
  focus?: readonly [number, number];
  /**
   * Where in the frame that point lands, as a share of the frame's width and height. By
   * default the middle of the part of the frame the caption leaves free.
   */
  place?: readonly [number, number];
  /** How the camera eases into this framing from the one before. A slow start and stop by default. */
  ease?: (progress: number) => number;
};

type Framing = { scale: number; x: number; y: number };

const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);

const glide = Easing.inOut(Easing.cubic);

/** How many passes the interface gets to settle before a frame is captured. */
const SETTLE_PASSES = 3;

/** Longest a frame waits to settle, in case the page is not being painted. */
const SETTLE_TIMEOUT_MS = 400;

export function Camera({
  stage,
  shots,
  captionRoom,
  beforePlacing,
  overlays,
  children,
}: {
  /** The size the interface is laid out at. It must have the frame's proportions. */
  stage: Size;
  /** Framings in time order. The camera eases from each one to the next. */
  shots: readonly Shot[];
  /** Height at the bottom of the frame kept clear for captions, in frame pixels. */
  captionRoom: number;
  /** Runs on the stage before anything is measured, on every pass. */
  beforePlacing?: (stage: HTMLElement) => void;
  /** Drawn on the stage above the interface: highlight, cursor. */
  overlays?: ReactNode;
  children: ReactNode;
}) {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const { delayRender, continueRender } = useDelayRender();
  const stageElement = useRef<HTMLDivElement>(null);
  const placements = useRef(new Set<Placement>());
  const lastSeen = useRef(new Map<RegionName, Box>());

  const context = useMemo(
    () => ({
      register(placement: Placement) {
        placements.current.add(placement);
        return () => {
          placements.current.delete(placement);
        };
      },
    }),
    [],
  );

  useLayoutEffect(() => {
    const element = stageElement.current;
    if (!element) return;

    const seconds = frame / fps;
    const base = width / stage.width;
    const whole: Framing = { scale: base, x: 0, y: 0 };

    const tools: PlacementTools = {
      stage,
      measure(name) {
        const box = measureRegion(element, stage.width, name);
        if (box) lastSeen.current.set(name, box);
        return box ?? lastSeen.current.get(name) ?? null;
      },
    };

    const framingOf = (shot: Shot): Framing => {
      const box = shot.region ? tools.measure(shot.region) : null;
      const zoom = shot.zoom ?? 1;
      if (!box || zoom <= 1) return whole;
      const scale = base * zoom;
      const [focusX, focusY] = shot.focus ?? [0.5, 0.5];
      const [placeX, placeY] = shot.place ?? [0.5, (1 - captionRoom / height) / 2];
      const x = width * placeX - (box.x + box.width * focusX) * scale;
      const y = height * placeY - (box.y + box.height * focusY) * scale;
      return {
        scale,
        // The frame never looks past the edge of the interface, except below it, where the
        // caption sits.
        x: clamp(x, width - stage.width * scale, 0),
        y: clamp(y, height - captionRoom - stage.height * scale, 0),
      };
    };

    const framingNow = (): Framing => {
      const next = shots.findIndex((shot) => shot.at > seconds);
      if (next === 0) return framingOf(shots[0]);
      if (next === -1) return framingOf(shots[shots.length - 1]);
      const from = shots[next - 1];
      const to = shots[next];
      const a = framingOf(from);
      const b = framingOf(to);
      const progress = (to.ease ?? glide)((seconds - from.at) / (to.at - from.at));
      return {
        scale: a.scale + (b.scale - a.scale) * progress,
        x: a.x + (b.x - a.x) * progress,
        y: a.y + (b.y - a.y) * progress,
      };
    };

    const place = () => {
      beforePlacing?.(element);
      const { scale, x, y } = framingNow();
      element.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
      for (const placement of placements.current) placement(tools);
    };

    place();

    // Parts of the prototype update a moment after they mount (measured widths, the agent's
    // browser). The frame is held until they have, and everything is placed again.
    const handle = delayRender("Letting the interface settle");
    let passes = SETTLE_PASSES;
    let request = requestAnimationFrame(function settle() {
      place();
      passes -= 1;
      if (passes > 0) request = requestAnimationFrame(settle);
      else continueRender(handle);
    });
    const timeout = setTimeout(() => continueRender(handle), SETTLE_TIMEOUT_MS);

    return () => {
      cancelAnimationFrame(request);
      clearTimeout(timeout);
      continueRender(handle);
    };
  });

  return (
    <div style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
      <div
        ref={stageElement}
        {...STAGE_MARK}
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: stage.width,
          height: stage.height,
          transformOrigin: "0 0",
        }}
      >
        <StageContext.Provider value={context}>
          {children}
          {overlays}
        </StageContext.Provider>
      </div>
    </div>
  );
}
