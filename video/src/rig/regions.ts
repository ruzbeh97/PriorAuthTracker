/**
 * The parts of the prototype the video points at, by name.
 *
 * Each region is found through a label or attribute the prototype already carries, and is
 * measured on screen for every frame. Nothing in the video stores a pixel position, so a
 * change to the prototype's layout moves the camera, the highlight and the cursor with it.
 */

import { screenBox } from "../setup/measure";
import { REQUEST_ID } from "../timeline";

/** A region is one element, or several whose combined outline is used. */
export const REGIONS = {
  // Dashboard
  pipeline: ['section[aria-label="Requests by step"]'],
  // An agent's card with the character that sits on its top edge, and the card's name row.
  draftingAgent: ['section[aria-label="Drafting agent"]', 'section[aria-label="Drafting agent"] > svg'],
  draftingAgentName: ['section[aria-label="Drafting agent"] > button'],
  responseAgent: ['section[aria-label="Payer response agent"]', 'section[aria-label="Payer response agent"] > svg'],
  responseAgentName: ['section[aria-label="Payer response agent"] > button'],
  needsYou: ['section[aria-label="Needs your decision"]'],
  requestRow: [`[data-tour="agent-row-${REQUEST_ID}"]`],
  activity: ['section[aria-label="Activity"]'],

  // Request page
  back: ['button[aria-label="Back to authorizations"]'],
  // The agent's side of the page: what it did and the decision it is asking for.
  agentPanel: ['[data-tour="agent-case"]'],
  approve: ['[data-tour="agent-approve"]'],
  // What the pane beside it shows under its tabs: after approval, the agent's browser.
  agentBrowser: ['aside + section > [role="tablist"] + div'],
} as const satisfies Record<string, readonly string[]>;

export type RegionName = keyof typeof REGIONS;

export type Box = { x: number; y: number; width: number; height: number };

/** The outline of a region inside one screen, in the stage's units. */
function outline(screen: Element, name: RegionName, origin: DOMRect, scale: number): Box | null {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const selector of REGIONS[name]) {
    const element = screen.querySelector(selector);
    if (!element) continue;
    const rect = screenBox(element);
    if (rect.width === 0 && rect.height === 0) continue;
    left = Math.min(left, rect.left);
    top = Math.min(top, rect.top);
    right = Math.max(right, rect.right);
    bottom = Math.max(bottom, rect.bottom);
  }
  if (left === Infinity) return null;
  return {
    x: (left - origin.left) / scale,
    y: (top - origin.top) / scale,
    width: (right - left) / scale,
    height: (bottom - top) / scale,
  };
}

/**
 * Where a region is on the stage, in the stage's own units. Returns null when the region is not
 * on screen.
 *
 * Measured against the stage's on-screen size, so the answer is the same however far the
 * camera or the Studio preview has scaled it.
 *
 * While one screen cross-fades into the next, both are mounted. A region that is on both moves
 * from its old outline to its new one with the fade, so nothing that follows it jumps.
 */
export function measureRegion(stage: HTMLElement, stageWidth: number, name: RegionName): Box | null {
  const origin = screenBox(stage);
  const scale = origin.width / stageWidth;
  if (!scale) return null;

  const current = stage.querySelector<HTMLElement>('[data-screen="current"]');
  const previous = stage.querySelector<HTMLElement>('[data-screen="previous"]');
  const now = outline(current ?? stage, name, origin, scale);
  const before = previous ? outline(previous, name, origin, scale) : null;
  if (!now || !before) return now ?? before;

  const share = Number(current?.style.opacity || 1);
  const blend = (from: number, to: number) => from + (to - from) * share;
  return {
    x: blend(before.x, now.x),
    y: blend(before.y, now.y),
    width: blend(before.width, now.width),
    height: blend(before.height, now.height),
  };
}
