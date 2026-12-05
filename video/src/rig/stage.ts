/**
 * The stage: the fixed-size surface the interface is laid out on, which the camera moves.
 *
 * Anything that has to follow a region of the interface (the highlight, the cursor) is drawn on
 * the stage and placed with `usePlacement`, so it moves and scales with the interface.
 */

import { createContext, useContext, useLayoutEffect, useRef } from "react";
import type { Box, RegionName } from "./regions";

export type Size = { width: number; height: number };

/** What a placement gets to work with on each frame. */
export type PlacementTools = {
  /**
   * Where a named region is on the stage right now. While the region is off screen (the page
   * changed), this is where it last was; null if it has never been seen.
   */
  measure: (name: RegionName) => Box | null;
  /** The stage's size, in its own units. */
  stage: Size;
};

export type Placement = (tools: PlacementTools) => void;

/** Provided by <Camera>. Registers a placement and returns the way to remove it. */
export const StageContext = createContext<{ register: (placement: Placement) => () => void } | null>(null);

/**
 * Places something on the stage after every layout. The function is called once the interface
 * for the frame is in the page, and again while it settles.
 */
export function usePlacement(place: Placement) {
  const stage = useContext(StageContext);
  if (!stage) throw new Error("usePlacement must be used inside <Camera>");
  const latest = useRef(place);
  useLayoutEffect(() => {
    latest.current = place;
  });
  useLayoutEffect(() => stage.register((tools) => latest.current(tools)), [stage]);
}
