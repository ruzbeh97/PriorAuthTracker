/**
 * The walkthrough's script: what happens, when, and where the camera is looking.
 *
 * Times are in seconds from the start of the video. The camera, highlight and cursor name the
 * part of the screen they want (see rig/regions.ts) and never a pixel position.
 *
 * The captions and the closing card are written out in Walkthrough.tsx, one element each, so
 * they can be retimed and reworded in Remotion Studio.
 */

import { Easing } from "remotion";
import type { Shot } from "./rig/Camera";
import type { CursorMove } from "./rig/Cursor";
import type { RegionName } from "./rig/regions";

export const FPS = 30;
export const DURATION_SECONDS = 73;

/**
 * The size the prototype is laid out at, in its own pixels. Wide enough for the dashboard to
 * put its four columns side by side, which it does from 1,600 pixels of page width up.
 */
export const STAGE = { width: 1728, height: 972 };

/** Owen Bradley's knee MRI, which the prototype's sample data leaves as a draft waiting for review. */
export const REQUEST_ID = "cpt-2";

// ---------------------------------------------------------------------------
// What the prototype does
// ---------------------------------------------------------------------------

export type Page = { kind: "dashboard" } | { kind: "request"; recordId: string };

/** A point on the timeline where the prototype's state or page changes. */
export type Moment = {
  at: number;
  /** What happens, for anyone reading the list. */
  label: string;
  /** Page shown from this moment on. Left out when the page stays the same. */
  page?: Page;
  /** The prototype action that fires here, if any. */
  action?: "approve" | "portal-step" | "payer-reply";
  /** Cross-fades from the old screen to the new one, so the change does not pop. */
  dissolve?: boolean;
};

/** How long a cross-fade between two screens takes. */
export const DISSOLVE_SECONDS = 0.4;

const OPEN_REQUEST = 25.5;
const APPROVE = 33.0;
const BROWSER_IN_VIEW = 37.5;
const SUBMITTED = 46.9;
const BACK_TO_DASHBOARD = 51.3;
const PAYER_REPLY = 56.2;

export const MOMENTS: Moment[] = [
  { at: OPEN_REQUEST, label: "Open Owen Bradley's request", page: { kind: "request", recordId: REQUEST_ID }, dissolve: true },
  { at: APPROVE, label: "Approve and submit", action: "approve", dissolve: true },
  // The agent's portal session has four steps. The panel beside the browser ticks each one off.
  { at: 39.7, label: "Portal: signed in", action: "portal-step" },
  { at: 43.1, label: "Portal: request form filled", action: "portal-step" },
  { at: 45.5, label: "Portal: documents attached", action: "portal-step" },
  {
    at: BACK_TO_DASHBOARD,
    label: "Portal: submitted. Back to the dashboard",
    action: "portal-step",
    page: { kind: "dashboard" },
    dissolve: true,
  },
  { at: PAYER_REPLY, label: "The payer's answer arrives", action: "payer-reply", dissolve: true },
];

/**
 * The prototype's clock against the video's, both in seconds from the start. Between two
 * entries the clock runs evenly; before the first and after the last it runs in real time.
 *
 * The portal session takes 27.4 seconds in the prototype. Here it waits while the camera
 * moves, then runs at two to three times its speed while the camera holds on it. The payer's
 * answer comes 38 minutes later on the prototype's clock, and 5 seconds later in the video.
 */
export const PRODUCT_CLOCK: { at: number; clock: number }[] = [
  { at: APPROVE, clock: APPROVE },
  { at: 34.9, clock: APPROVE + 1.0 }, // the portal opens
  { at: BROWSER_IN_VIEW, clock: APPROVE + 1.05 }, // waits for the camera
  { at: 39.7, clock: APPROVE + 5.0 }, // signed in
  { at: 43.1, clock: APPROVE + 14.5 }, // member found, request form filled
  { at: 45.5, clock: APPROVE + 22.9 }, // documents attached
  { at: SUBMITTED, clock: APPROVE + 26.2 }, // submitted, reference number on screen
  { at: BACK_TO_DASHBOARD, clock: APPROVE + 27.4 },
  { at: PAYER_REPLY - 0.01, clock: APPROVE + 32 },
  { at: PAYER_REPLY, clock: APPROVE + 38 * 60 },
];

// ---------------------------------------------------------------------------
// Where the camera looks
// ---------------------------------------------------------------------------

type Framing = Omit<Shot, "at">;

/** The top of a region, just under the top of the frame. */
const FROM_THE_TOP = { focus: [0.5, 0], place: [0.5, 0.02] } as const;

/**
 * The agent's browser from its address bar to the status line along its bottom, which is as
 * far in as the camera can go and still show both. It uses the caption's part of the frame too.
 */
const WHOLE_BROWSER = { region: "agentBrowser", zoom: 1.26, focus: [0.5, 0.485], place: [0.5, 0.5] } as const;

/** One zoom: in over `zoomIn`, held, and back out over `zoomOut`. */
function visit(zoomIn: [number, number], zoomOut: [number, number], framing: Framing): Shot[] {
  return [{ at: zoomIn[0] }, { at: zoomIn[1], ...framing }, { at: zoomOut[0], ...framing }, { at: zoomOut[1] }];
}

export const SHOTS: Shot[] = [
  // 1. The dashboard, whole.
  { at: 0 },

  // 2. Requests by step, drifting from the first step to the last.
  { at: 4.5 },
  { at: 5.7, region: "pipeline", zoom: 2, focus: [0.254, 0.5] },
  { at: 10.1, region: "pipeline", zoom: 2, focus: [0.746, 0.5], ease: Easing.inOut(Easing.sin) },
  { at: 11.1 },

  // 3. The drafting agent, with the character that sits on its card.
  ...visit([11.8, 13.0], [17.3, 18.3], { region: "draftingAgent", zoom: 1.8, ...FROM_THE_TOP }),

  // 4. Needs your decision. The request opens once the camera is back out.
  ...visit([19.0, 20.2], [24.4, 25.4], { region: "needsYou", zoom: 1.75, ...FROM_THE_TOP }),

  // 5. The request page: what the agent did, and the approve button.
  ...visit([27.1, 28.3], [34.9, 35.9], { region: "agentPanel", zoom: 1.8, ...FROM_THE_TOP }),

  // 6. The agent's browser, whole, then closer on the confirmation it ends on.
  { at: 36.3 },
  { at: BROWSER_IN_VIEW, ...WHOLE_BROWSER },
  { at: 47.1, ...WHOLE_BROWSER },
  { at: 48.1, region: "agentBrowser", zoom: 2, ...FROM_THE_TOP },
  { at: 49.4, region: "agentBrowser", zoom: 2, ...FROM_THE_TOP },
  { at: 50.4 },

  // 7. The payer response agent, as the answer arrives.
  ...visit([52.6, 53.8], [58.4, 59.4], { region: "responseAgent", zoom: 1.6, ...FROM_THE_TOP }),

  // 8. Activity.
  ...visit([60.0, 61.2], [65.3, 66.3], { region: "activity", zoom: 2, ...FROM_THE_TOP }),

  // 9. The dashboard, whole, and the closing card.
];

// ---------------------------------------------------------------------------
// What is highlighted
// ---------------------------------------------------------------------------

export type Spotlight = { region: RegionName; from: number; to: number };

/** Each one fades in just before its zoom starts and out as the camera leaves. */
export const SPOTLIGHTS: Spotlight[] = [
  { region: "pipeline", from: 4.2, to: 10.5 },
  { region: "draftingAgent", from: 11.5, to: 17.7 },
  { region: "needsYou", from: 18.7, to: 24.8 },
  { region: "agentPanel", from: 26.8, to: 35.3 },
  { region: "agentBrowser", from: 36.0, to: 49.8 },
  { region: "responseAgent", from: 52.3, to: 58.8 },
  { region: "activity", from: 59.7, to: 65.7 },
];

// ---------------------------------------------------------------------------
// Where the cursor goes
// ---------------------------------------------------------------------------

/** The cursor always reaches a region before the camera has finished zooming in on it. */
export const CURSOR_MOVES: CursorMove[] = [
  { from: 3.7, to: 4.6, region: "pipeline", anchor: [0.1, 0.9] },
  { from: 11.0, to: 11.9, region: "draftingAgentName", anchor: [0.62, 0.7] },
  { from: 18.2, to: 19.1, region: "needsYou", anchor: [0.6, 0.06] },
  { from: 22.6, to: 23.6, region: "requestRow", anchor: [0.72, 0.6], click: 24.1 },
  { from: 26.4, to: 27.3, region: "agentPanel", anchor: [0.82, 0.62] },
  { from: 31.2, to: 32.2, region: "approve", anchor: [0.6, 0.6], click: 32.9 },
  { from: 33.6, to: 34.4, region: "agentPanel", anchor: [0.82, 0.86] },
  { from: 50.0, to: 50.9, region: "back", anchor: [0.5, 0.55], click: 51.2 },
  { from: 51.9, to: 52.8, region: "responseAgentName", anchor: [0.62, 0.7] },
  { from: 59.3, to: 60.2, region: "activity", anchor: [0.9, 0.3] },
];

/** Where the cursor waits before its first move, as a share of the stage. */
export const CURSOR_HOME: readonly [number, number] = [0.6, 0.66];

/**
 * When the cursor is on screen. It steps aside while the agent works in its own browser,
 * which has a cursor of its own, and before the closing card.
 */
export const CURSOR_VISIBLE: { from: number; to: number }[] = [
  { from: 3.4, to: 36.3 },
  { from: 49.6, to: 66.9 },
];
