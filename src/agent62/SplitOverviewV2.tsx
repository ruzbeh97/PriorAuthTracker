import { useLayoutEffect, useRef, useState } from 'react';
import { useAgent } from '../agent/agentStore';
import { TOUR_RECORD } from '../agent/scripts';
import { AUTH_AGENT_NAME, useVoice } from '../agent/voice';
import { Alert, Button, Icon, LinkButton } from '../afd/ui';
import { AGENT_COLOR, plural } from '../agent5/model';
import { Emblem } from '../agent5/parts';
import { Mark } from '../agent7/parts';
import { type Entry, type Queue, type StepId } from '../agent61/model';
import { RequestAction } from '../agent61/RequestPane';
import { Breakdown, RequestRow, type Part } from './SplitOverview';
import { firstFew, useSides, type Group, type Side, type SideData } from './sides';

// Agent 6.2's second dashboard. It lists what the first one lists, in the same two sides, and changes how
// they are told apart.
//
// Each side has a colour of its own, the two that Agent 6 gave its two agents: orange for what was sent
// to the payer, blue for what is still being drafted. The colour is only ever a fill (the agent's mark,
// the tray the side sits in, the summary under its name) and never the colour of text, because text
// colour already says where a request stands. So a fill says which side, and text says what status.
//
// The orange is a shade deeper than Agent 6's (#f0742b), and each mark sits on a white tile, so that the
// mark has a 3:1 contrast with what is behind it.
//
// Under the summary, each part of a side is a card of its own. A card that is raised off the tray waits
// on the authorizer. A card that lies flat in it waits on someone else.

const IDENTITY: Record<Side, { color: string; tray: string; edge: string; bubble: string }> = {
  sent: { color: '#ea6a1f', tray: 'bg-[#fff4ea]', edge: 'border-[#ea6a1f]/30', bubble: 'bg-[#ffe2c6]' },
  fresh: { color: AGENT_COLOR.drafting, tray: 'bg-[#eef7ff]', edge: 'border-[#2b8fe0]/30', bubble: 'bg-[#d5eaff]' },
};

const countOf = (data: SideData, id: string) =>
  data.groups.find((group) => group.id === id)?.entries.length ?? data.quiet.find((item) => item.id === id)?.count ?? 0;

/** What the agent would say about the requests it has sent, as it says it on Agent 6's cards. */
function sentSummary(data: SideData): string {
  const stopped = countOf(data, 'stopped');
  const back = countOf(data, 'back');
  const payer = countOf(data, 'payer');
  const them = (count: number) => (count === 1 ? 'it' : 'them');
  const lines: string[] = [];
  if (stopped > 0 && back > 0) {
    lines.push(
      `${data.needs} of the requests I sent need you: the payer answered ${back}, and ${stopped} stopped while I was sending ${them(stopped)}.`,
    );
  } else if (stopped > 0) {
    lines.push(`${plural(stopped, 'request')} stopped while I was sending ${them(stopped)}. I need you to get ${them(stopped)} moving again.`);
  } else if (back > 0) {
    lines.push(`The payer answered ${plural(back, 'request')}, and the next call on ${them(back)} is yours.`);
  } else {
    lines.push('Nothing I sent needs you right now.');
  }
  if (payer > 0) lines.push(payer === 1 ? "I'm watching the 1 that is still with the payer." : `I'm watching the ${payer} that are still with the payer.`);
  return lines.join(' ');
}

/** What the agent would say about the requests that have not gone out yet. */
function freshSummary(data: SideData): string {
  const ready = countOf(data, 'ready');
  const others = countOf(data, 'fresh-others');
  const building = countOf(data, 'build');
  const lines = [ready > 0 ? `I have ${plural(ready, 'new request')} ready for you to review and send.` : 'No new request is waiting on you.'];
  const waiting = `${others} ${others === 1 ? 'is' : 'are'} waiting on a provider`;
  if (building > 0 && others > 0) lines.push(`I'm preparing ${building} more, and ${waiting}.`);
  else if (building > 0) lines.push(`I'm preparing ${building} more.`);
  else if (others > 0) lines.push(`Another ${waiting}.`);
  return lines.join(' ');
}

/**
 * The request open under its row, and where. Acting on a request can move it to another part or off the
 * dashboard. It stays where it was opened until it is closed, so the row being worked doesn't vanish from
 * under the reader.
 */
interface Pin {
  id: string;
  group: string;
  index: number;
  entry: Entry | undefined;
}

/** A group's requests with the open one held in place. */
function withPin(group: Group, pin: Pin | null): Entry[] {
  if (!pin) return group.entries;
  const rest = group.entries.filter((entry) => entry.id !== pin.id);
  if (pin.group !== group.id || !pin.entry) return rest;
  return [...rest.slice(0, pin.index), pin.entry, ...rest.slice(pin.index)];
}

/** One part of a side as its own card. Raised when the authorizer has the next step, flat when someone else does. */
/**
 * The tile behind a card's glyph, in the colour the breakdown bar gives the card's part: red for stopped,
 * blue for what waits on the authorizer, amber for what waits on others. The breakdown's tiles draw the
 * same one, so the bar, the tile and the card read as one thing.
 */
const BADGE: Record<Group['tone'], string> = {
  alert: 'bg-ds-danger-bg text-ds-danger',
  you: 'bg-ds-accent-10 text-fg-accent',
  others: 'bg-ds-warning-bg text-ds-warning-fg',
};

/** How many requests a card lists when its part is chosen at the top of the side. */
const FOCUS_SHOWN = 15;

function PartCard({
  group,
  focused,
  keep,
  pin,
  onToggle,
  onOpen,
  onStep,
}: {
  group: Group;
  /** Chosen at the top of the side: it comes first and lists more, in a list of its own that scrolls. */
  focused: boolean;
  keep: string | null;
  pin: Pin | null;
  onToggle: (group: Group, id: string) => void;
  onOpen: (id: string) => void;
  onStep: (step: StepId) => void;
}) {
  const entries = withPin(group, pin);
  const shown = firstFew(entries, keep ?? (pin?.group === group.id ? pin.id : null), focused ? FOCUS_SHOWN : undefined);
  const rest = entries.length - shown.length;
  const yours = group.tone !== 'others';
  const badge = BADGE[group.tone];
  return (
    <section
      id={`side-${group.id}`}
      data-part={group.id}
      aria-label={group.title}
      className={`scroll-mt-4 overflow-hidden rounded-lg border ${focused ? 'border-ds-accent' : 'border-ds-line'} ${yours ? 'bg-ds-base shadow-ds-m' : 'bg-white/60'}`}
    >
      <h3>
        <button
          type="button"
          disabled={!group.step}
          onClick={() => group.step && onStep(group.step)}
          title={group.step ? 'Open these in the queue' : undefined}
          className="group flex w-full items-center gap-3 px-4 py-3 text-left enabled:hover:bg-ds-hover enabled:active:bg-ds-press"
        >
          <span aria-hidden="true" className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${badge}`}>
            <Icon name={group.icon} size={20} />
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="ds-label-m text-fg-primary">{group.title}</span>
            <span className="ds-support text-fg-secondary">{group.sub}</span>
          </span>
          <span className="ds-num-s text-fg-primary">
            {group.entries.length}
            <span className="sr-only"> {group.entries.length === 1 ? 'request' : 'requests'}</span>
          </span>
          {group.step && <Icon name="arrow_forward" size={18} className="text-fg-tertiary group-hover:text-fg-accent" />}
        </button>
      </h3>
      <ul
        className={`flex flex-col divide-y divide-ds-line border-t border-ds-line ${focused ? 'max-h-[560px] overflow-y-auto overscroll-contain' : ''}`}
      >
        {shown.map((entry) => (
          <RequestRow key={entry.id} entry={entry} onOpen={(id) => onToggle(group, id)} expanded={pin?.id === entry.id}>
            <div
              id={`side-request-${entry.id}`}
              role="region"
              aria-label={`${entry.agentCase.snapshot.patientName}: what to do`}
              className="flex flex-col gap-2 bg-ds-1 px-4 pb-3 pt-1"
            >
              <RequestAction entry={entry} />
              <LinkButton className="self-start" onClick={() => onOpen(entry.id)}>
                Open in queue
                <Icon name="arrow_forward" size={16} />
              </LinkButton>
            </div>
          </RequestRow>
        ))}
      </ul>
      {rest > 0 && (
        <div className="border-t border-ds-line px-4 py-1.5">
          <LinkButton onClick={() => (group.step ? onStep(group.step) : onOpen(entries[shown.length].id))}>
            See {rest} more
            <Icon name="arrow_forward" size={16} />
          </LinkButton>
        </div>
      )}
    </section>
  );
}

function SideTray({
  side,
  place,
  title,
  sub,
  summary,
  data,
  empty,
  keep,
  pin,
  onToggle,
  onOpen,
  onStep,
}: {
  side: Side;
  /** Where the side sits on the page's grid. */
  place: string;
  title: string;
  sub: string;
  /** What the agent says about this side, in a sentence or two. */
  summary: string;
  data: SideData;
  /** Said when nothing on this side waits on anyone at the clinic. */
  empty: string;
  keep: string | null;
  pin: Pin | null;
  onToggle: (group: Group, id: string) => void;
  onOpen: (id: string) => void;
  onStep: (step: StepId) => void;
}) {
  const say = useVoice();
  const identity = IDENTITY[side];
  const [focus, setFocus] = useState<string | null>(null);
  const shownGroups = data.groups.filter((group) => withPin(group, pin).length > 0);
  const chosen = shownGroups.find((group) => group.id === focus);
  const listed = chosen ? [chosen, ...shownGroups.filter((group) => group !== chosen)] : shownGroups;

  // The cards slide to their new places when a part is chosen or let go: each is drawn where it was,
  // then moved to where it now is.
  const cardsRef = useRef<HTMLDivElement>(null);
  const tops = useRef(new Map<string, number>());
  const order = listed.map((group) => group.id).join(' ');
  useLayoutEffect(() => {
    const cards = cardsRef.current;
    if (!cards || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (const card of cards.querySelectorAll<HTMLElement>(':scope > [data-part]')) {
      const before = tops.current.get(card.dataset.part!);
      if (before !== undefined && before !== card.offsetTop) {
        card.animate([{ transform: `translateY(${before - card.offsetTop}px)` }, { transform: 'none' }], {
          duration: 360,
          easing: 'cubic-bezier(0.2, 0, 0, 1)',
        });
      }
    }
  }, [order]);
  useLayoutEffect(() => {
    const cards = cardsRef.current;
    if (!cards) return;
    tops.current = new Map([...cards.querySelectorAll<HTMLElement>(':scope > [data-part]')].map((card) => [card.dataset.part!, card.offsetTop]));
  });
  const yours = data.groups.filter((group) => group.tone !== 'others').reduce((sum, group) => sum + group.entries.length, 0);
  // A part that is listed below is brought to the top of the side, and chosen again puts the side back.
  // One that only has a count opens in the queue.
  const parts: Part[] = [
    ...data.groups.map((group) => ({
      id: group.id,
      label: group.short,
      icon: { name: group.icon, badge: BADGE[group.tone] },
      hint: group.sub,
      tone: group.tone,
      count: group.entries.length,
      go: () => setFocus((current) => (current === group.id ? null : group.id)),
    })),
    ...data.quiet.map((item) => ({
      id: item.id,
      label: item.label,
      hint: 'No action needed. Opens these in the queue',
      tone: item.tone,
      count: item.count,
      go: () => onStep(item.step),
    })),
  ];
  return (
    <section
      aria-label={title}
      className={`row-span-2 grid grid-rows-subgrid gap-y-3 rounded-xl border p-3 ${place} ${identity.tray} ${identity.edge}`}
    >
      <div className="flex flex-col gap-2 px-1 pt-1">
        <header className="flex items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-ds-base shadow-ds-xs">
            <Emblem color={identity.color} size={30} />
          </span>
          <div className="min-w-0">
            <h2 className="ds-label-l text-fg-primary">{title}</h2>
            <p className="ds-body-s text-fg-secondary">{sub}</p>
          </div>
        </header>
        <p className="flex items-baseline gap-2">
          <span className="ds-num-m text-fg-primary">{yours}</span>
          <span className="ds-body-m text-fg-secondary">{yours === 1 ? 'needs' : 'need'} you</span>
        </p>
        <Breakdown title={title} parts={parts} selected={chosen?.id ?? null} />
        <p className={`ds-body-m mt-auto rounded-lg rounded-tl-sm px-3 py-2 text-fg-primary ${identity.bubble}`}>{say(summary)}</p>
      </div>

      <div ref={cardsRef} className="relative flex min-w-0 flex-col gap-3">
        {listed.length === 0 ? (
          <div className="flex items-center gap-2 rounded-lg border border-ds-line bg-white/60 px-4 py-4">
            <Icon name="check_circle" size={20} fill className="text-ds-success" />
            <p className="ds-body-s text-fg-secondary">{empty}</p>
          </div>
        ) : (
          listed.map((group) => (
            <PartCard key={group.id} group={group} focused={group === chosen} keep={keep} pin={pin} onToggle={onToggle} onOpen={onOpen} onStep={onStep} />
          ))
        )}
      </div>
    </section>
  );
}

export default function SplitOverviewV2({
  queue,
  onOpen,
  onStep,
  onNotices,
}: {
  queue: Queue;
  /** Opens a request in the queue. */
  onOpen: (id: string) => void;
  /** Opens the queue on one of its views. */
  onStep: (step: StepId) => void;
  /** Opens the queue at what the agent noticed across requests. */
  onNotices: () => void;
}) {
  const { state } = useAgent();
  const say = useVoice();
  const { needs, entries, notices } = queue;
  const sides = useSides(queue);
  const keep = state.tutorial.active ? TOUR_RECORD : null;
  const working = entries.some((entry) => entry.holder === 'agent');
  const [open, setOpen] = useState<Omit<Pin, 'entry'> | null>(null);
  const pin = open ? { ...open, entry: entries.find((entry) => entry.id === open.id) } : null;
  // A request opens under its row. The tour follows its request into the queue, so while it runs a row opens there.
  const toggle = (group: Group, id: string) => {
    if (state.tutorial.active) {
      onOpen(id);
      return;
    }
    setOpen((before) =>
      before?.id === id ? null : { id, group: group.id, index: Math.max(0, group.entries.findIndex((entry) => entry.id === id)) },
    );
  };

  return (
    <div className="afd @container min-h-0 flex-1 overflow-y-auto bg-ds-1">
      <div className="flex w-full flex-col gap-4 px-4 py-6 @[640px]:px-8 @[1100px]:px-16 @[1400px]:px-24">
        <div className="flex items-center gap-3">
          <Mark size={40} live={working} />
          <div className="min-w-0">
            <p className="ds-label-s text-fg-secondary">{AUTH_AGENT_NAME}</p>
            <h1 className="ds-h3 text-fg-primary">
              {needs.length > 0 ? `${plural(needs.length, 'request')} ${needs.length === 1 ? 'needs' : 'need'} your decision` : 'Nothing needs you right now'}
            </h1>
          </div>
        </div>

        {/* The two sides share the grid's rows, so their names and summaries line up and their cards start level. */}
        <div className="grid gap-4 @[900px]:grid-cols-2">
          {/* What the tour points at: the names and summaries of both sides, which is the grid's first row. */}
          <div data-tour="agent-card-needs-you" aria-hidden="true" className="pointer-events-none col-span-full col-start-1 row-start-1" />
          <SideTray
            side="sent"
            place="col-start-1 row-start-1"
            title="Request already sent"
            sub="Requests that went to the payer, and what came of them"
            summary={sentSummary(sides.sent)}
            data={sides.sent}
            empty="Nothing that was sent has stopped or come back."
            keep={keep}
            pin={pin}
            onToggle={toggle}
            onOpen={onOpen}
            onStep={onStep}
          />
          <SideTray
            side="fresh"
            place="col-start-1 row-start-3 @[900px]:col-start-2 @[900px]:row-start-1"
            title="New requests"
            sub="Not sent yet. The agent prepares each one for you to approve"
            summary={freshSummary(sides.fresh)}
            data={sides.fresh}
            empty="No new request is waiting on you or a provider."
            keep={keep}
            pin={pin}
            onToggle={toggle}
            onOpen={onOpen}
            onStep={onStep}
          />
        </div>

        {notices.length > 0 && (
          <Alert
            tone="info"
            title={`The agent noticed ${plural(notices.length, 'pattern')} across requests`}
            actions={<Button onClick={onNotices}>See what it noticed</Button>}
          >
            {say(notices[0].headline)}
            {notices.length > 1 ? `, and ${notices.length - 1} more` : ''}
          </Alert>
        )}
      </div>
    </div>
  );
}
