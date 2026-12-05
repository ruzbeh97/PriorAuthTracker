/**
 * What the prototype shows at each moment of the walkthrough.
 *
 * The prototype normally moves on timers: a draft takes 2.4 seconds, a portal step 5 to 9
 * seconds, the payer's reply 7 seconds. A video cannot wait on timers, so this file plays the
 * same actions through the prototype's own reducer at set points on the video's timeline. The
 * interface on screen is always the real components, given the state for that point.
 */

import {
  agentReducer,
  caseTimerKey,
  initialAgentState,
  type AgentAction,
} from "@prototype/agent/agentStore";
import { applyAgentUpdates } from "@prototype/agent/records";
import type { AgentState } from "@prototype/agent/types";
import { mockAuthRecords } from "@prototype/data";
import { withDerivedStatus } from "@prototype/lifecycle";
import { migrateAuthState, type AuthRecord } from "@prototype/types";
import { OPENING_TIME, setVideoClock, videoClock, videoClockIso } from "../setup/clock";
import { MOMENTS, PRODUCT_CLOCK, REQUEST_ID, type Moment, type Page } from "../timeline";

/**
 * The prototype's clock at a point on the video's timeline, in milliseconds. It runs in real
 * time except where PRODUCT_CLOCK says otherwise: the portal session is shown faster than it
 * runs, and the payer takes longer to answer than the video waits.
 */
export function productClockAt(seconds: number): number {
  const knots = PRODUCT_CLOCK;
  if (seconds <= knots[0].at) return OPENING_TIME + (knots[0].clock - (knots[0].at - seconds)) * 1000;
  for (let index = 1; index < knots.length; index += 1) {
    const from = knots[index - 1];
    const to = knots[index];
    if (seconds > to.at) continue;
    const share = to.at === from.at ? 1 : (seconds - from.at) / (to.at - from.at);
    return OPENING_TIME + (from.clock + (to.clock - from.clock) * share) * 1000;
  }
  const last = knots[knots.length - 1];
  return OPENING_TIME + (last.clock + (seconds - last.at)) * 1000;
}

/** Runs a piece of the prototype with its clock set to a point on the timeline. */
function atClock<T>(time: number, run: () => T): T {
  const before = videoClock();
  setVideoClock(time);
  try {
    return run();
  } finally {
    setVideoClock(before);
  }
}

function actionFor(moment: Moment, index: number, state: AgentState, now: string): AgentAction | null {
  const uid = `video-${index}`;
  switch (moment.action) {
    case "approve":
      return { type: "case/approve", recordId: REQUEST_ID, paced: true, now, uid };
    case "portal-step": {
      // The same tick the prototype's timer sends when a portal step finishes.
      const current = state.cases[REQUEST_ID];
      const key = current ? caseTimerKey(current) : null;
      return key ? { type: "case/tick", recordId: REQUEST_ID, key, level: 2, paced: true, now, uid } : null;
    }
    case "payer-reply":
      return { type: "case/payer-reply", recordId: REQUEST_ID, level: 2, now, uid };
    default:
      return null;
  }
}

/** The tracker's records before the agents touch them, as the prototype loads them. */
const BASE_RECORDS: AuthRecord[] = atClock(OPENING_TIME, () =>
  mockAuthRecords.map((record) => ({ ...record, state: migrateAuthState(record.state) })),
);

function opening(): AgentState {
  return atClock(OPENING_TIME, () => {
    const now = videoClockIso(OPENING_TIME);
    // Setup finished, the four sample portals connected, Level 2: the agent drafts and you approve.
    const ready = agentReducer(initialAgentState(), {
      type: "setup/patch",
      patch: {
        emailConnected: true,
        portals: ["availity", "uhc", "evicore", "medicare"],
        complete: true,
        tutorialSeen: true,
        payerRules: {},
        level: 2,
        showCharacter: true,
      },
    });
    // The tracker hands every record to the agents when it loads.
    return agentReducer(ready, { type: "cases/ensure", records: BASE_RECORDS.map(withDerivedStatus), now });
  });
}

const states: AgentState[] = [];

/** The prototype's state once the first `count` moments have happened. */
function stateAfter(count: number): AgentState {
  if (states.length === 0) states.push(opening());
  while (states.length <= count) {
    const index = states.length - 1;
    const moment = MOMENTS[index];
    const previous = states[index];
    const time = productClockAt(moment.at);
    states.push(
      atClock(time, () => {
        const action = actionFor(moment, index, previous, videoClockIso(time));
        return action ? agentReducer(previous, action) : previous;
      }),
    );
  }
  return states[count];
}

const recordCache = new WeakMap<AgentState, AuthRecord[]>();

/** The tracker's records with the agents' edits applied, the way the tracker page applies them. */
function recordsFor(state: AgentState): AuthRecord[] {
  const cached = recordCache.get(state);
  if (cached) return cached;
  const records = applyAgentUpdates(BASE_RECORDS, state.recordLog).map(withDerivedStatus);
  recordCache.set(state, records);
  return records;
}

export type Scene = {
  /** Changes whenever the screen should cross-fade to a fresh copy. */
  key: number;
  state: AgentState;
  records: AuthRecord[];
  page: Page;
};

/** How many moments have happened by this time. */
function momentsBy(seconds: number): number {
  let count = 0;
  while (count < MOMENTS.length && MOMENTS[count].at <= seconds) count += 1;
  return count;
}

function sceneAfter(count: number): Scene {
  let page: Page = { kind: "dashboard" };
  let key = 0;
  for (let index = 0; index < count; index += 1) {
    const moment = MOMENTS[index];
    if (moment.page) page = moment.page;
    if (moment.dissolve) key = index + 1;
  }
  const state = stateAfter(count);
  return { key, state, records: recordsFor(state), page };
}

/** The screen at a point on the timeline. */
export function sceneAt(seconds: number): Scene {
  return sceneAfter(momentsBy(seconds));
}

/**
 * The cross-fade in progress at this time, if there is one: the screen it started from and how
 * far along it is, from 0 to 1.
 */
export function dissolveAt(seconds: number, length: number): { from: Scene; progress: number } | null {
  const count = momentsBy(seconds);
  for (let index = count - 1; index >= 0; index -= 1) {
    const moment = MOMENTS[index];
    if (seconds - moment.at >= length) return null;
    if (moment.dissolve) return { from: sceneAfter(index), progress: (seconds - moment.at) / length };
  }
  return null;
}
