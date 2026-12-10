import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUpRight, Check, MousePointerClick } from 'lucide-react';
import { bringIntoView, outOfSight } from '../afd/scroll';
import { hasAgentDashboard, hasAgentToday, hasAgentsHome, hasOneAgent, hasSplitDashboard, isRedesign, usePrototypeVersion } from '../prototypeVersion';
import { useAgent, type AgentActions } from './agentStore';
import { TOUR_RECORD, firstName, portalById } from './scripts';
import type { AgentState } from './types';
import { AgentMark, Spinner } from './ui';
import { oneAgentName } from './voice';

const DEMO_RECORD = TOUR_RECORD;
const FIRST_TOUR_STEP = 2;
const LAST_STEP = 11;
const TOUR_LENGTH = LAST_STEP - FIRST_TOUR_STEP;
/** On the Today page the text is sent from the request itself, which saves the trip to the inbox. */
const TODAY_TOUR_LENGTH = TOUR_LENGTH - 1;

/** Where the tour starts: the table's queue, the Agent 3 dashboard, the Agent 4 Today page, or the Agent 5 agents list. */
type TourHome = 'table' | 'dashboard' | 'today' | 'agents';
const POPOVER_WIDTH = 320;
const GAP = 14;
const PAD = 6;

interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}

type Placement = 'top' | 'bottom' | 'left' | 'right';

interface Coach {
  label: string;
  title: string;
  body: string;
  /** Element the step is about. It gets the ring and, when dimmed, stays clickable. */
  target: string;
  /** Element the popover sits beside, when that is not the target itself. */
  anchor?: string;
  placement: Placement;
  dim: boolean;
  /** What to click. Steps without one move on with a Next button. */
  action?: string;
  /** Shown with a spinner while the step waits on the agent. */
  waiting?: string;
  next?: () => void;
  /** Gets the tour back on track when the target is not on screen. */
  recover?: { label: string; run: () => void };
}

function tour(selector: string): string {
  return `[data-tour="${selector}"]`;
}

function sameBox(a: Box | null, b: Box | null): boolean {
  if (!a || !b) return a === b;
  return a.top === b.top && a.left === b.left && a.width === b.width && a.height === b.height;
}

/**
 * Follows an element's position on screen, since tables scroll and panels slide in.
 * `roomy` is for pages whose targets can be as large as the window, which the Today page's are.
 */
function useBox(selector: string | null, roomy = false, follow = false): Box | null {
  const [found, setFound] = useState<{ selector: string; box: Box | null } | null>(null);

  useEffect(() => {
    if (!selector) return;
    let frame = 0;
    let scrolled = false;
    const measure = () => {
      const element = document.querySelector(selector);
      const rect = element?.getBoundingClientRect();
      const visible = !!rect && rect.width > 0 && rect.height > 0;
      // The redesigned pages reflow as panels open and close beside them, which can carry a target
      // off screen after the tour first found it. There the tour brings it back, and it scrolls only
      // the list or page the target is in.
      const gone = follow && !!element && visible && outOfSight(element);
      if (element && visible && (!scrolled || gone)) {
        scrolled = true;
        // A target too tall to fit, like a whole section of a list, is best shown from its start.
        // Centring it would scroll its heading away.
        const fromStart =
          roomy && rect.height > window.innerHeight * 0.6 && rect.top >= 0 && rect.top < window.innerHeight / 2;
        const offscreen = gone || rect.bottom > window.innerHeight || rect.top < 0;
        if (offscreen && !fromStart) {
          if (follow) bringIntoView(element, 'center');
          else element.scrollIntoView({ block: 'center' });
        }
      }
      const box = visible ? { top: rect.top, left: rect.left, width: rect.width, height: rect.height } : null;
      setFound((current) =>
        current && current.selector === selector && sameBox(current.box, box) ? current : { selector, box },
      );
      frame = window.requestAnimationFrame(measure);
    };
    frame = window.requestAnimationFrame(measure);
    return () => window.cancelAnimationFrame(frame);
  }, [selector, roomy, follow]);

  return found && found.selector === selector ? found.box : null;
}

/** True once `value` has held for `delay`, so a panel that is still opening is not reported missing. */
function useHeld(value: boolean, delay: number): boolean {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (!value) return;
    const handle = window.setTimeout(() => setHeld(true), delay);
    return () => {
      window.clearTimeout(handle);
      setHeld(false);
    };
  }, [value, delay]);
  return value && held;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function popoverStyle(box: Box, preferred: Placement, roomy = false): CSSProperties {
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const fits: Record<Placement, boolean> = {
    left: box.left - GAP - POPOVER_WIDTH >= 8,
    right: box.left + box.width + GAP + POPOVER_WIDTH <= viewportWidth - 8,
    bottom: box.top + box.height + GAP + 230 <= viewportHeight,
    top: box.top - GAP - 230 >= 0,
  };
  const order: Placement[] = [preferred, 'left', 'right', 'bottom', 'top'];
  const placement = order.find((option) => fits[option]) ?? preferred;
  if (roomy && !fits[placement]) {
    // A target as large as the window leaves no side to sit on, and the popover would land off screen.
    // Sit over the target's lower right corner instead, where a list or a page keeps the least.
    const room: Record<Placement, number> = {
      left: box.left - GAP,
      right: viewportWidth - (box.left + box.width + GAP),
      bottom: viewportHeight - (box.top + box.height + GAP),
      top: box.top - GAP,
    };
    const sideways = placement === 'left' || placement === 'right';
    const large = box.width > viewportWidth * 0.6 && box.height > viewportHeight * 0.5;
    if (large && room[placement] < (sideways ? POPOVER_WIDTH : 120)) return { bottom: 16, right: 16 };
  }
  const centeredLeft = clamp(box.left + box.width / 2 - POPOVER_WIDTH / 2, 8, viewportWidth - POPOVER_WIDTH - 8);
  const centeredTop = clamp(box.top + box.height / 2, 150, Math.max(150, viewportHeight - 150));

  switch (placement) {
    case 'bottom':
      return { top: box.top + box.height + GAP, left: centeredLeft };
    case 'top':
      return { bottom: viewportHeight - box.top + GAP, left: centeredLeft };
    case 'left':
      return { top: centeredTop, right: viewportWidth - box.left + GAP, transform: 'translateY(-50%)' };
    default:
      return { top: centeredTop, left: box.left + box.width + GAP, transform: 'translateY(-50%)' };
  }
}

const PRIMARY_BUTTON =
  'inline-flex h-8 items-center justify-center rounded-full bg-primary px-4 text-sm font-medium text-white transition-colors hover:bg-primary-hover';
const SECONDARY_BUTTON =
  'inline-flex h-8 items-center justify-center rounded-full border border-outline bg-white px-4 text-sm font-medium text-text-primary transition-colors hover:bg-surface-variant';

function Spotlight({ box, dim }: { box: Box; dim: boolean }) {
  const top = Math.max(0, box.top - PAD);
  const left = Math.max(0, box.left - PAD);
  const bottom = box.top + box.height + PAD;
  const right = box.left + box.width + PAD;
  const shade = 'fixed z-[10020] bg-black/45';

  return (
    <>
      {dim && (
        <>
          {/* Four panels leave the target uncovered, so it can be clicked while everything else waits. */}
          <div className={shade} style={{ top: 0, left: 0, right: 0, height: top }} />
          <div className={shade} style={{ top: bottom, left: 0, right: 0, bottom: 0 }} />
          <div className={shade} style={{ top, left: 0, width: left, height: bottom - top }} />
          <div className={shade} style={{ top, left: right, right: 0, height: bottom - top }} />
        </>
      )}
      <div
        className="pointer-events-none fixed z-[10021] rounded-lg ring-2 ring-primary shadow-[0_0_0_5px_rgba(17,50,238,0.22)]"
        style={{ top, left, width: right - left, height: bottom - top }}
      />
    </>
  );
}

/** Buttons in the redesigned versions are in title case, as their design system asks. */
function cased(label: string, redesign: boolean): string {
  if (!redesign) return label;
  return label.replace(/\b([a-z])([a-z]*)/g, (word, first: string, rest: string) =>
    ['a', 'an', 'and', 'the', 'to', 'of'].includes(word) ? word : first.toUpperCase() + rest,
  );
}

function CoachPopover({
  coach,
  style,
  onSkip,
  missing,
  redesign,
}: {
  coach: Coach;
  style: CSSProperties;
  onSkip: () => void;
  missing: boolean;
  redesign: boolean;
}) {
  return (
    <div
      role="dialog"
      aria-label={coach.title}
      className={`fixed z-[10030] flex flex-col gap-2 rounded-xl bg-white p-4 shadow-[0px_12px_36px_rgba(0,0,0,0.28)] ${redesign ? 'afd' : ''}`}
      style={{ width: POPOVER_WIDTH, ...style }}
    >
      <div className="flex items-center gap-2">
        <AgentMark size={18} />
        <span className="text-xs text-text-secondary">{coach.label}</span>
      </div>
      <h3 className="text-sm font-medium leading-5 text-text-primary">{coach.title}</h3>
      <p className="text-[13px] leading-5 text-text-secondary">{coach.body}</p>

      {missing && coach.recover ? (
        <div>
          <button type="button" onClick={coach.recover.run} className={PRIMARY_BUTTON}>
            {coach.recover.label}
          </button>
        </div>
      ) : (
        <>
          {coach.action && (
            <p className="flex items-center gap-1.5 text-[13px] font-medium leading-5 text-primary">
              <MousePointerClick className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              {coach.action}
            </p>
          )}
          {coach.waiting && (
            <p className="flex items-center gap-2 text-[13px] leading-5 text-text-primary">
              <Spinner />
              {coach.waiting}
            </p>
          )}
        </>
      )}

      <div className="flex items-center justify-between pt-1">
        <button
          type="button"
          onClick={onSkip}
          className="text-xs font-medium text-text-secondary hover:text-text-primary hover:underline"
        >
          {cased('Skip tutorial', redesign)}
        </button>
        {coach.next && !missing && (
          <button type="button" onClick={coach.next} className={PRIMARY_BUTTON}>
            Next
          </button>
        )}
      </div>
    </div>
  );
}

function CenterCard({ label, redesign = false, children }: { label: string; redesign?: boolean; children: ReactNode }) {
  return (
    <div className={`fixed inset-0 z-[10020] flex items-center justify-center bg-black/45 p-6 ${redesign ? 'afd' : ''}`}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className="flex w-[460px] flex-col gap-4 rounded-2xl bg-white p-6 shadow-[0px_16px_48px_rgba(0,0,0,0.28)]"
      >
        {children}
      </div>
    </div>
  );
}

function setupCoach(state: AgentState, redesign: boolean): Coach | null {
  const step = Math.min(state.setupModal.step, 1);
  const base = {
    label: redesign ? `Setup, step ${step + 1} of 2` : `Setup · step ${step + 1} of 2`,
    anchor: tour('setup-modal'),
    placement: 'right',
    dim: false,
  } as const;

  if (step === 0) {
    return state.setup.emailConnected
      ? {
          ...base,
          title: 'Inbox connected',
          body: 'Fax, voicemail, and patient texting are already part of Air, so there is nothing else to connect here.',
          target: tour('setup-next'),
          action: 'Click Continue',
        }
      : {
          ...base,
          title: 'Connect the inbox payers write to',
          body: 'The agent reads payer notices from your clinic email. The address is filled in for this demo.',
          target: tour('setup-email'),
          action: 'Click Connect inbox',
        };
  }
  if (step === 1) {
    return state.setup.portals.length > 0
      ? {
          ...base,
          title: 'Portals connected',
          body: 'One Availity sign-in reaches Aetna, BCBS, and Humana, so there are fewer portals than payers. The agent submits a request only after you approve it.',
          target: tour('setup-finish'),
          action: redesign ? 'Click Turn the agents on' : 'Click Turn the agent on',
        }
      : {
          ...base,
          title: 'Sign in to your payer portals',
          body: 'In real use you sign in to each portal once. For this demo, one click connects them all.',
          target: tour('setup-demo'),
          action: 'Click Use demo sign-ins for all',
        };
  }
  return null;
}

/**
 * The Today page tells the same story in its own places: the list ranks what needs the authorizer,
 * and the request that is open explains itself and carries its own actions.
 */
function todayCoach(
  step: number,
  state: AgentState,
  actions: AgentActions,
  base: { label: string; next: () => void; reopen: NonNullable<Coach['recover']> },
): Coach | null {
  const demo = state.cases[DEMO_RECORD];
  if (!demo) return null;
  const { label, next, reopen } = base;
  const patient = demo.snapshot.patientName;
  const first = firstName(patient);
  const payer = demo.snapshot.payerName;

  switch (step) {
    case 2:
      return {
        label,
        title: 'Start here: what needs you today',
        body: 'The agents watch every authorization and rank the ones that need you by what happens if they wait. Everything else is on track, further down.',
        target: tour('agent-card-needs-you'),
        placement: 'right',
        dim: true,
        next,
      };
    case 3:
      return {
        label,
        title: 'Open a request the agent drafted',
        body: `${patient}'s ${payer} request is ready for your review.`,
        target: tour(`agent-row-${DEMO_RECORD}`),
        placement: 'right',
        dim: true,
        action: `Click ${first}'s row`,
        recover: reopen,
      };
    case 4:
      return {
        label,
        title: 'Every request reads the same way',
        body: `What happened, what it means, and what you can do. Here the agent matched each ${payer} criterion to the chart and built the packet. Nothing has been sent.`,
        target: tour('agent-case'),
        placement: 'left',
        dim: true,
        next,
        recover: reopen,
      };
    case 7:
      return {
        label,
        title: `${payer} replied by email`,
        body: 'The agent read it, recorded the authorization number and dates on the tracker, and brought the request back to you with the original attached.',
        target: tour('agent-source'),
        placement: 'left',
        dim: true,
        action: 'Click the email to see the original',
        recover: reopen,
      };
    case 8:
      return {
        label,
        title: 'The original, with what the agent read',
        body: 'Its reading sits above the payer’s own words, so you can check it. Faxes and voicemails open the same way, and they are all in your inbox, here in Air.',
        target: tour('comm-panel'),
        placement: 'left',
        dim: true,
        next: () => {
          actions.closeComm();
          actions.setTutorialStep(9);
        },
        recover: demo.sourceId ? { label: 'Open the email', run: () => actions.openSource(demo.sourceId!) } : undefined,
      };
    case 9:
      return {
        label,
        title: 'Tell the patient, right from here',
        body: `The agent drafted a text letting ${first} know the request was approved. Texts never include clinical detail.`,
        target: tour('agent-send-text'),
        placement: 'left',
        dim: true,
        action: 'Click Send text',
        recover: reopen,
      };
    default:
      return null;
  }
}

/**
 * On the agents list a request never leaves the page: it opens under its row, is reviewed and
 * approved there, and stays open as it moves from one agent to the other.
 */
function agentsCoach(
  step: number,
  state: AgentState,
  actions: AgentActions,
  base: { label: string; next: () => void; reopen: NonNullable<Coach['recover']> },
): Coach | null {
  const demo = state.cases[DEMO_RECORD];
  if (!demo) return null;
  const { label, next, reopen } = base;
  const patient = demo.snapshot.patientName;
  const first = firstName(patient);
  const payer = demo.snapshot.payerName;
  const portal = portalById(demo.portalId);

  switch (step) {
    case 2:
      return {
        label,
        title: 'Two agents, and one group that waits on you',
        body: "One agent drafts each request and the other watches for the payer's answer. Each lists its requests by whose move they are. Needs your decision is the only group that waits on you.",
        target: tour('agent-card-needs-you'),
        placement: 'bottom',
        dim: true,
        next,
        recover: reopen,
      };
    case 3:
      return {
        label,
        title: 'Open a request the agent drafted',
        body: `${patient}'s ${payer} request is ready for your review. It opens right here, under its row.`,
        target: tour(`agent-row-${DEMO_RECORD}`),
        placement: 'bottom',
        dim: true,
        action: `Click ${first}'s row`,
        recover: reopen,
      };
    case 4:
      return {
        label,
        title: 'What the agent did',
        body: `It read the chart, matched each ${payer} criterion to where it is documented, and built the packet. Nothing has been sent. The steps you can take are on the right.`,
        target: tour('agent-case'),
        placement: 'bottom',
        dim: true,
        next,
        recover: reopen,
      };
    case 5: {
      const blocked = !state.setup.portals.includes(portal.id);
      return {
        label,
        title: 'You decide when it goes out',
        body: `Look the draft over first. Approving it then lets the agent sign in to ${portal.name}, fill in the form, and attach the packet.`,
        target: tour('agent-approve'),
        placement: 'left',
        dim: true,
        action: 'Click Review draft, then Approve and submit',
        recover: blocked
          ? {
              label: `Connect ${portal.name} for me`,
              run: () => actions.patchSetup({ portals: [...state.setup.portals, portal.id] }),
            }
          : reopen,
      };
    }
    case 6:
      return {
        label,
        title: 'The agent takes it from here',
        body: `It submits in ${portal.name} and hands the request to the payer response agent, which checks the portal, your email, fax, and voicemail for the answer. The request stays open as it moves. A real payer takes days. This one takes a few seconds.`,
        target: tour('agent-case'),
        placement: 'bottom',
        dim: false,
        waiting: demo.stage === 'awaiting_payer' ? `Waiting for ${payer} to reply` : `Submitting to ${portal.name}`,
        recover: reopen,
      };
    default:
      return null;
  }
}

/**
 * The redesigned versions tell the story in their own places. A request the agent is sure of is
 * short wherever it opens: its headline, how sure the agent is, and one step. From the payer's
 * reply onward the tour runs as it does on the Today page, since the text is sent from the request.
 */
function redesignCoach(
  step: number,
  home: TourHome,
  state: AgentState,
  actions: AgentActions,
  base: { label: string; next: () => void; reopen: NonNullable<Coach['recover']> },
): Coach | null {
  const demo = state.cases[DEMO_RECORD];
  if (!demo) return null;
  const { label, next, reopen } = base;
  const patient = demo.snapshot.patientName;
  const first = firstName(patient);
  const payer = demo.snapshot.payerName;
  const portal = portalById(demo.portalId);
  // In the table a request opens under its row, so the tour stands above it and leaves the request in view.
  const beside: Placement = home === 'agents' ? 'top' : home === 'today' ? 'left' : 'right';

  switch (step) {
    case 2:
      return {
        label,
        title:
          home === 'today'
            ? 'Start here: what needs you today'
            : home === 'agents'
              ? 'One table, and one group that waits on you'
              : 'Two agents, and one list that waits on you',
        body:
          home === 'today'
            ? 'The agents watch every authorization and bring you the ones that need you. What is at risk comes first, then what only needs your sign-off. Everything else is on track, further down.'
            : home === 'agents'
              ? 'Both agents’ requests are in one table, grouped by whose move they are. Needs Your Decision is the only group that waits on you, with what is at risk first.'
              : 'One agent drafts each request and the other watches for the payer’s answer. Needs Your Decision is the only list that waits on you, with what is at risk first.',
        target: tour('agent-card-needs-you'),
        placement: home === 'today' ? 'right' : 'bottom',
        dim: true,
        next,
        recover: reopen,
      };
    case 3:
      return {
        label,
        title: 'Open a request the agent drafted',
        body:
          home === 'agents'
            ? `${patient}’s ${payer} request is ready, and the agent found nothing wrong with it. It opens right here, under its row.`
            : `${patient}’s ${payer} request is ready, and the agent found nothing wrong with it.`,
        target: tour(`agent-row-${DEMO_RECORD}`),
        placement: home === 'today' ? 'right' : 'bottom',
        dim: true,
        action: `Click ${first}’s row`,
        recover: reopen,
      };
    case 4:
      return {
        label,
        title: 'A routine request is short',
        body: `It says what the request is, how sure the agent is, and the one step to take. The ${payer} criteria the agent matched and the packet it built are under Details. Nothing has been sent.`,
        target: tour('agent-case'),
        placement: beside,
        dim: true,
        next,
        recover: reopen,
      };
    case 5: {
      const blocked = !state.setup.portals.includes(portal.id);
      return {
        label,
        title: 'You decide when it goes out',
        body: `What Will Change shows what approving does to the tracker. Approving lets the agent sign in to ${portal.name}, fill in the form, and attach the packet.`,
        target: tour('agent-approve'),
        placement: home === 'agents' ? 'right' : beside,
        dim: true,
        action: 'Click Approve and Submit',
        recover: blocked
          ? {
              label: `Connect ${portal.name} for me`,
              run: () => actions.patchSetup({ portals: [...state.setup.portals, portal.id] }),
            }
          : reopen,
      };
    }
    case 6:
      return {
        label,
        title: 'The agent takes it from here',
        body: `It submits in ${portal.name}, then checks the portal, your email, fax, and voicemail for the answer. A real payer takes days. This one takes a few seconds.`,
        target: tour('agent-case'),
        placement: beside,
        dim: false,
        waiting: demo.stage === 'awaiting_payer' ? `Waiting for ${payer} to reply…` : `Submitting to ${portal.name}…`,
        recover: reopen,
      };
    case 9: {
      const coach = todayCoach(step, state, actions, base);
      return coach ? { ...coach, action: 'Click Send Text', placement: beside } : null;
    }
    default: {
      const coach = todayCoach(step, state, actions, base);
      return coach && step === 7 ? { ...coach, placement: beside } : coach;
    }
  }
}

/** On the Agent 3 dashboard the queue is a panel to read, and in the table it is a filter to click. */
function tourCoach(state: AgentState, actions: AgentActions, home: TourHome, redesign: boolean, oneName?: string, split?: boolean): Coach | null {
  const { step } = state.tutorial;
  const demo = state.cases[DEMO_RECORD];
  if (!demo || step < FIRST_TOUR_STEP || step >= LAST_STEP) return null;

  const dashboard = home !== 'table';
  const patient = demo.snapshot.patientName;
  const first = firstName(patient);
  const payer = demo.snapshot.payerName;
  const portal = portalById(demo.portalId);
  const length = home === 'today' || redesign ? TODAY_TOUR_LENGTH : TOUR_LENGTH;
  const label = redesign
    ? `Tour, step ${step - FIRST_TOUR_STEP + 1} of ${length}`
    : `Tour · step ${step - FIRST_TOUR_STEP + 1} of ${length}`;
  const next = () => actions.setTutorialStep(step + 1);
  const reopen = {
    label: redesign ? `Open ${first}’s Request` : `Open ${first}'s request`,
    run: () => actions.focusRecord(DEMO_RECORD),
  };

  if (redesign) return redesignCoach(step, home, state, actions, { label, next, reopen });
  if (home === 'today') {
    const coach = todayCoach(step, state, actions, { label, next, reopen });
    if (coach) return coach;
  }
  if (home === 'agents') {
    const coach = agentsCoach(step, state, actions, { label, next, reopen });
    if (coach) return coach;
  }

  switch (step) {
    case 2:
      if (dashboard && oneName && split) {
        return {
          label,
          title: 'One agent, and two sides to your day',
          body: `The ${oneName} takes every request from the signed order to the payer's answer. On the left are the requests already sent, and on the right the new ones to send. Each side lists what waits on you first.`,
          target: tour('agent-card-needs-you'),
          placement: 'bottom',
          dim: true,
          next,
        };
      }
      if (dashboard && oneName) {
        return {
          label,
          title: 'One agent, and one list that waits on you',
          body: `The ${oneName} takes every request from the signed order to the payer's answer. Needs your decision is the only list that waits on you, most pressing first.`,
          target: tour('agent-card-needs-you'),
          placement: 'bottom',
          dim: true,
          next,
        };
      }
      if (dashboard) {
        return {
          label,
          title: 'Two agents, and one pile for you',
          body: "One agent drafts each request and the other watches for the payer's answer. Needs your decision is the only pile that waits on you.",
          target: tour('agent-card-needs-you'),
          placement: 'bottom',
          dim: true,
          next,
        };
      }
      return {
        label,
        title: 'Your queue, sorted by whose move it is',
        body: 'The agent works every request in this tracker. Needs your decision is the only pile that waits on you.',
        target: tour('agent-card-needs-you'),
        placement: 'bottom',
        dim: true,
        action: 'Click Needs your decision',
      };
    case 3:
      return {
        label,
        title: 'Open a request the agent drafted',
        body: `${patient}'s ${payer} request is ready for your review.`,
        target: tour(`agent-row-${DEMO_RECORD}`),
        placement: 'bottom',
        dim: true,
        action: `Click ${first}'s row`,
        recover: dashboard ? reopen : { label: 'Show requests that need me', run: () => actions.setFilter('needs-you') },
      };
    case 4:
      return {
        label,
        title: 'What the agent did',
        body: `It read the chart, matched each ${payer} criterion to where it is documented, and built the packet. Nothing has been sent.`,
        target: tour('agent-case'),
        placement: 'left',
        dim: true,
        next,
        recover: reopen,
      };
    case 5: {
      const blocked = !state.setup.portals.includes(portal.id);
      return {
        label,
        title: 'You decide when it goes out',
        body: split
          ? `Look the draft over first. Approving it then lets the agent sign in to ${portal.name}, fill in the form, and attach the packet.`
          : `Approving lets the agent sign in to ${portal.name}, fill in the form, and attach the packet.`,
        target: tour('agent-approve'),
        placement: 'left',
        dim: true,
        action: split ? 'Click Review draft, then Approve and submit' : 'Click Approve and submit',
        recover: blocked
          ? {
              label: `Connect ${portal.name} for me`,
              run: () => actions.patchSetup({ portals: [...state.setup.portals, portal.id] }),
            }
          : reopen,
      };
    }
    case 6:
      return {
        label,
        title: 'The agent takes it from here',
        body: demo.run?.paced || demo.recordings?.at(-1)?.paced
          ? `Watch it fill out ${portal.name} in its browser. Then it checks the portal, your email, fax, and voicemail for the answer. A real payer takes days. This one takes a few seconds.`
          : `It checks ${portal.name}, your email, fax, and voicemail for the answer. A real payer takes days. This one takes a few seconds.`,
        target: tour('agent-case'),
        placement: 'left',
        dim: false,
        waiting: demo.stage === 'awaiting_payer' ? `Waiting for ${payer} to reply` : `Submitting to ${portal.name}`,
        recover: reopen,
      };
    case 7:
      return {
        label,
        title: `${payer} replied by email`,
        body: 'The agent read it and recorded the authorization number and dates on the record. The original is in your inbox, here in Air.',
        target: tour(state.comm.open ? 'comm-tab-email' : 'comm-button'),
        placement: state.comm.open ? 'left' : 'bottom',
        dim: true,
        action: state.comm.open ? 'Click Email' : 'Click Inbox',
      };
    case 8:
      return {
        label,
        title: 'The original, with what the agent read',
        body: 'Its reading sits above the payer’s own words, so you can check it. Faxes and voicemails open the same way, and you can read any of them yourself.',
        target: tour('comm-panel'),
        placement: 'left',
        dim: true,
        next,
        recover: demo.sourceId
          ? { label: 'Open the email', run: () => actions.openSource(demo.sourceId!) }
          : undefined,
      };
    case 9:
      return {
        label,
        title: 'Tell the patient',
        body: `The agent drafted a text letting ${first} know the request was approved.`,
        target: tour(state.comm.open ? 'comm-tab-sms' : 'comm-button'),
        placement: state.comm.open ? 'left' : 'bottom',
        dim: true,
        action: state.comm.open ? 'Click Texts' : 'Click Inbox',
      };
    case 10:
      return {
        label,
        title: 'Send it, or make it yours first',
        body: 'The draft is in the box. Texts never include clinical detail.',
        target: tour('comm-panel'),
        placement: 'left',
        dim: true,
        action: 'Click the send button',
        recover: { label: `Open the text to ${first}`, run: () => actions.openComm('sms', { threadId: patient }) },
      };
    default:
      return null;
  }
}

function CoachLayer({ coach, roomy, redesign, onSkip }: { coach: Coach; roomy: boolean; redesign: boolean; onSkip: () => void }) {
  const targetBox = useBox(coach.target, roomy, redesign);
  const anchorBox = useBox(coach.anchor ?? null, roomy, redesign);
  const missing = useHeld(!targetBox, 600);
  const placeBy = (coach.anchor ? anchorBox : null) ?? targetBox;

  if (!targetBox && !missing) return null;

  const style: CSSProperties = placeBy
    ? popoverStyle(placeBy, coach.placement, roomy)
    : { bottom: 24, left: '50%', transform: 'translateX(-50%)' };

  return (
    <>
      {targetBox && <Spotlight box={targetBox} dim={coach.dim} />}
      <CoachPopover coach={coach} style={style} onSkip={onSkip} missing={!targetBox} redesign={redesign} />
    </>
  );
}

const WELCOME_POINTS = [
  'Builds each request from the chart and the payer’s criteria',
  'Submits it in the payer portal once you approve',
  'Watches the portal, email, fax, and voicemail for the answer, and shows you the original',
  'Updates the tracker and drafts a text to the patient',
];

const NEXT_UP = [
  { recordId: 'cpt-3', name: 'Nadia Frost', detail: 'Cigna denied it by voicemail. Decide whether to appeal.' },
  { recordId: 'cpt-1', name: 'Rosa Delgado', detail: 'Aetna approved it by fax. The text to her is ready to send.' },
  { recordId: 'cpt-5', name: 'Priya Raman', detail: 'Aetna asked for more by email. Her provider has a task.' },
];

const TODAY_WELCOME_POINTS = [
  'Watch every authorization, payer reply, and booked visit, and bring you the few that need you',
  'Explain what happened, what is at risk, and how sure they are',
  'Do the work you hand them: draft, submit, follow up, and route tasks',
  'Leave anything consequential for you to approve, and show what they did',
];

/** Requests on the Today page that the agents raised themselves, by looking ahead. */
const TODAY_NEXT_UP = [
  { recordId: '22', name: 'Andre Mitchell', detail: 'The approval ends today, and the next visit falls after it.' },
  { recordId: '8', name: 'Aisha Patel', detail: 'Ready to send, but Cigna has no coverage under the member ID on file.' },
  { recordId: '17', name: 'Thomas Greene', detail: 'A visit is booked for this week, and Medicare has not answered yet.' },
];

/** First-run walkthrough: setup, then one request from draft to the text that tells the patient. */
export default function AgentTutorial() {
  const { state, actions } = useAgent();
  const { version } = usePrototypeVersion();
  const home: TourHome = hasAgentToday(version)
    ? 'today'
    : hasAgentsHome(version)
      ? 'agents'
      : hasAgentDashboard(version)
        ? 'dashboard'
        : 'table';
  const redesign = isRedesign(version);
  // Agent 6.1 has one agent with a name of its own, so the tour introduces it by that name.
  const oneName = hasOneAgent(version) ? oneAgentName(version) : undefined;
  const meet = oneName ? `Meet your ${oneName}` : 'Meet your authorization agent';
  // Where the agents look ahead, the tour introduces them that way and the text is sent from the request itself.
  const today = home === 'today' || redesign;
  const { active, step } = state.tutorial;
  const { setup, setupModal, comm, filter, openRecordId } = state;
  const demo = state.cases[DEMO_RECORD];
  const demoStage = demo?.stage;
  const demoSource = demo?.sourceId;
  const demoNotice = demo?.patientNotice;
  const demoPatient = demo?.snapshot.patientName;

  // Each step that asks for a click moves on when the app reaches the state that click produces.
  useEffect(() => {
    if (!active) return;
    switch (step) {
      case 1:
        if (setupModal.open) return;
        if (setup.complete) actions.setTutorialStep(FIRST_TOUR_STEP);
        else actions.endTutorial();
        return;
      case 2:
        if (filter === 'needs-you') actions.setTutorialStep(3);
        return;
      case 3:
        if (openRecordId === DEMO_RECORD) actions.setTutorialStep(4);
        return;
      case 5:
        if (demoStage && demoStage !== 'draft_ready') actions.setTutorialStep(6);
        return;
      case 6:
        if (demoStage === 'approved') actions.setTutorialStep(7);
        return;
      case 7:
        if (comm.open && comm.channel === 'email') {
          if (demoSource) actions.openSource(demoSource);
          actions.setTutorialStep(8);
        }
        return;
      case 9:
        if (today) {
          // The Today page sends the text from the request, so the tour ends when it goes out.
          if (demoNotice && demoNotice !== 'drafted') actions.setTutorialStep(LAST_STEP);
          return;
        }
        if (comm.open && comm.channel === 'sms') {
          if (demoPatient) actions.selectThread(demoPatient);
          actions.setTutorialStep(10);
        }
        return;
      case 10:
        if (demoNotice && demoNotice !== 'drafted') actions.setTutorialStep(LAST_STEP);
        return;
      default:
    }
  }, [
    active,
    step,
    actions,
    today,
    setup.complete,
    setupModal.open,
    filter,
    openRecordId,
    comm.open,
    comm.channel,
    demoStage,
    demoSource,
    demoNotice,
    demoPatient,
  ]);

  if (!active) return null;

  if (step === 0) {
    const ready = setup.complete;
    return createPortal(
      <CenterCard redesign={redesign} label={today ? 'Meet your authorization agents' : meet}>
        <div className="flex items-center gap-3">
          <AgentMark size={32} />
          <h2 className="text-lg font-medium text-text-primary">
            {today ? 'Meet your authorization agents' : meet}
          </h2>
        </div>
        <p className="text-sm leading-5 text-text-secondary">
          {today
            ? 'They work every request in this tracker and tell you where you are needed. They:'
            : 'It works the requests in this tracker, so you only step in to make decisions.'}
        </p>
        <ul className="flex flex-col gap-2">
          {(today ? TODAY_WELCOME_POINTS : WELCOME_POINTS).map((point) => (
            <li key={point} className="flex items-start gap-2.5">
              <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-primary text-white">
                <Check className="h-3 w-3" strokeWidth={3} />
              </span>
              <span className="text-sm leading-5 text-text-primary">{point}</span>
            </li>
          ))}
        </ul>
        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            autoFocus
            onClick={() => {
              if (ready) {
                actions.setTutorialStep(FIRST_TOUR_STEP);
              } else {
                actions.openSetup(0);
                actions.setTutorialStep(1);
              }
            }}
            className={`${PRIMARY_BUTTON} h-9 px-5`}
          >
            {cased(ready ? 'Start the tour' : 'Set it up', redesign)}
          </button>
          <button type="button" onClick={actions.endTutorial} className={`${SECONDARY_BUTTON} h-9 px-5`}>
            {cased('Not now', redesign)}
          </button>
        </div>
        <p className="text-xs leading-4 text-text-secondary">
          {/* One estimate everywhere in the redesigned versions: setup and the tour together. */}
          {redesign ? 'About two minutes, with setup.' : 'About two minutes.'} You can replay this from Help in the sidebar.
        </p>
      </CenterCard>,
      document.body,
    );
  }

  if (step >= LAST_STEP) {
    return createPortal(
      <CenterCard redesign={redesign} label="You are set">
        <div className="flex items-center gap-3">
          <AgentMark size={32} />
          <h2 className="text-lg font-medium text-text-primary">That is one request, start to finish</h2>
        </div>
        <p className="text-sm leading-5 text-text-secondary">
          {today ? (
            <>
              When {demoPatient ? firstName(demoPatient) : 'the patient'} replies, the agent moves the request to Ready
              To Schedule and tells you. {home === 'today' ? "The rest of today's list is waiting." : 'The rest of what needs you is waiting.'}{' '}
              These three are ones the agents raised by looking ahead:
            </>
          ) : (
            <>
              When {demoPatient ? firstName(demoPatient) : 'the patient'} replies, you will get a prompt to move the
              request to Ready To Schedule. Three more are waiting, each a different situation:
            </>
          )}
        </p>
        <ul className="flex flex-col gap-2">
          {(today ? TODAY_NEXT_UP : NEXT_UP).map((item) => (
            <li key={item.recordId}>
              <button
                type="button"
                onClick={() => {
                  actions.endTutorial();
                  actions.closeComm();
                  actions.focusRecord(item.recordId);
                }}
                className="flex w-full items-start gap-2 rounded-lg border border-outline px-3 py-2 text-left transition-colors hover:border-primary/40 hover:bg-[#f6f7ff]"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-text-primary">{item.name}</span>
                  <span className="block text-[13px] leading-5 text-text-secondary">{item.detail}</span>
                </span>
                <ArrowUpRight className="mt-0.5 h-4 w-4 shrink-0 text-primary" strokeWidth={2} />
              </button>
            </li>
          ))}
        </ul>
        <div>
          <button type="button" autoFocus onClick={actions.endTutorial} className={`${PRIMARY_BUTTON} h-9 px-5`}>
            Finish
          </button>
        </div>
      </CenterCard>,
      document.body,
    );
  }

  const coach =
    step === 1 ? (setupModal.open ? setupCoach(state, redesign) : null) : tourCoach(state, actions, home, redesign, oneName, hasSplitDashboard(version));
  if (!coach) return null;

  return createPortal(
    <CoachLayer key={`${step}:${coach.target}`} coach={coach} roomy={today} redesign={redesign} onSkip={actions.endTutorial} />,
    document.body,
  );
}
