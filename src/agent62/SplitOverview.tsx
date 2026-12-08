import { useMemo, type ReactNode } from 'react';
import { useAgent } from '../agent/agentStore';
import { TOUR_RECORD, type ChipTone } from '../agent/scripts';
import { AUTH_AGENT_NAME, useVoice } from '../agent/voice';
import { Alert, Button, Icon, LinkButton, Tag } from '../afd/ui';
import { dueLabel } from '../agent3/alerts';
import { formatMinutes, plural } from '../agent5/model';
import { chipOf } from '../agent7/model';
import { Mark } from '../agent7/parts';
import { dayWorkOf, headlineOf, type Entry, type Queue, type StepId } from '../agent61/model';
import { firstFew, useSides, type Group, type Quiet } from './sides';

// Agent 6.2's dashboard. An authorizer carries two lists in mind: the requests already sent, which they
// are waiting to hear back on, and the new requests still to send. Agent 6.1's dashboard put both in one
// list of decisions. This one gives each its own side. On each side, what waits on the authorizer comes
// first, then what waits on someone else, then a count of what needs nobody at the clinic.
//
// It is drawn in Design System 3.0: each side is the system's chart-widget card (a bordered card with no
// shadow, the title in Label/L, the figure in the numeric style, a bar and its legend), and the rows use
// its Link, Button and Alert, its Material Symbols icons, and its semantic colours.

/** What a part of a side means for the authorizer, in the system's semantic colours. */
type Tone = 'alert' | 'you' | 'others' | 'payer' | 'done' | 'agent';

const TONE: Record<Tone, { fill: string; text: string }> = {
  alert: { fill: 'bg-ds-danger', text: 'text-ds-danger' },
  you: { fill: 'bg-ds-accent', text: 'text-fg-accent' },
  others: { fill: 'bg-ds-warning', text: 'text-ds-warning-fg' },
  payer: { fill: 'bg-fg-tertiary', text: 'text-fg-secondary' },
  done: { fill: 'bg-ds-success', text: 'text-ds-success-fg' },
  agent: { fill: 'bg-ds-violet', text: 'text-ds-violet' },
};

/** The colour of a request's status, by what the status means. The queue's table uses the same ones. */
const STATUS_TEXT: Record<ChipTone, string> = {
  primary: 'text-fg-accent',
  danger: 'text-ds-danger',
  working: 'text-ds-info-fg',
  waiting: 'text-ds-warning-fg',
  success: 'text-ds-success-fg',
  neutral: 'text-fg-secondary',
};

/** One request on a side: who it is for, where it stands, and the date that matters when there is one. */
export function RequestRow({
  entry,
  onOpen,
  expanded,
  children,
}: {
  entry: Entry;
  onOpen: (id: string) => void;
  /** Set where the row opens in place rather than in the queue. What it opens to is its children. */
  expanded?: boolean;
  children?: ReactNode;
}) {
  const say = useVoice();
  const chip = chipOf(entry);
  const dated = entry.due && entry.urgency && entry.urgency !== 'later';
  const inPlace = expanded !== undefined;
  return (
    <li>
      <button
        type="button"
        data-tour={`agent-row-${entry.id}`}
        onClick={() => onOpen(entry.id)}
        aria-expanded={expanded}
        aria-controls={inPlace ? `side-request-${entry.id}` : undefined}
        className={`flex w-full items-center gap-3 px-4 py-2 text-left hover:bg-ds-hover active:bg-ds-press ${expanded ? 'bg-ds-1' : ''}`}
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex items-baseline gap-2">
            <span className="ds-label-s min-w-0 truncate text-fg-primary">{entry.agentCase.snapshot.patientName}</span>
            <span className={`ds-label-s shrink-0 ${STATUS_TEXT[chip.tone]}`}>{chip.label}</span>
          </span>
          <span className="ds-body-s truncate text-fg-secondary">{say(dated ? entry.due!.headline : headlineOf(entry))}</span>
        </span>
        {dated && (
          <Tag size="xs" icon="schedule" tone={entry.urgency === 'soon' ? 'warning' : 'danger'}>
            {dueLabel(entry.due!.due)}
          </Tag>
        )}
        <Icon name={inPlace ? (expanded ? 'expand_less' : 'expand_more') : 'chevron_right'} size={20} className="text-fg-tertiary" />
      </button>
      {expanded && children}
    </li>
  );
}

function GroupBlock({ group, keep, onOpen, onStep }: { group: Group; keep: string | null; onOpen: (id: string) => void; onStep: (step: StepId) => void }) {
  const shown = firstFew(group.entries, keep);
  const rest = group.entries.length - shown.length;
  return (
    <section id={`side-${group.id}`} aria-label={group.title} className="scroll-mt-4 border-t border-ds-line">
      <header className="flex min-h-9 items-center gap-2 bg-ds-1 px-4 py-1">
        <Icon name={group.icon} size={18} className={TONE[group.tone].text} />
        <h3 className="ds-label-s text-fg-primary">{group.title}</h3>
        <span className="ds-body-s tabular-nums text-fg-tertiary">{group.entries.length}</span>
        <span className="ds-support min-w-0 flex-1 truncate text-right text-fg-tertiary">{group.sub}</span>
      </header>
      <ul className="flex flex-col divide-y divide-ds-line border-t border-ds-line">
        {shown.map((entry) => (
          <RequestRow key={entry.id} entry={entry} onOpen={onOpen} />
        ))}
      </ul>
      {rest > 0 && (
        <div className="border-t border-ds-line px-4 py-1.5">
          <LinkButton onClick={() => (group.step ? onStep(group.step) : onOpen(group.entries[shown.length].id))}>
            See {rest} more
            <Icon name="arrow_forward" size={16} />
          </LinkButton>
        </div>
      )}
    </section>
  );
}

/** One part of a side, as the breakdown draws it. */
export interface Part {
  id: string;
  label: string;
  /** The glyph of the card the part opens, drawn as that card draws it, in place of the swatch. */
  icon?: { name: string; badge: string };
  hint: string;
  tone: Tone;
  count: number;
  go: () => void;
}

/**
 * The side at a glance, as the system's charts draw one: a bar cut in proportion to its parts, and under it
 * a legend whose swatches match the bar. Each legend item carries its count and is a button.
 */
export function Breakdown({ title, parts, selected }: { title: string; parts: Part[]; /** The part the side is showing first, when one is. */ selected?: string | null }) {
  const total = parts.reduce((sum, part) => sum + part.count, 0);
  return (
    <div className="flex flex-col gap-3">
      <div
        role="img"
        aria-label={`${title}: ${parts.map((part) => `${part.count} ${part.label.toLowerCase()}`).join(', ')}`}
        className="flex h-3 gap-px overflow-hidden rounded-md bg-ds-2"
      >
        {total > 0 && parts.map((part) => part.count > 0 && <span key={part.id} className={TONE[part.tone].fill} style={{ flexGrow: part.count }} />)}
      </div>
      <ul className="grid items-stretch gap-2" style={{ gridTemplateColumns: `repeat(${parts.length}, minmax(0, 1fr))` }}>
        {parts.map((part) => (
          <li key={part.id}>
            <button
              type="button"
              onClick={part.go}
              disabled={part.count === 0}
              title={part.hint}
              aria-pressed={selected === undefined ? undefined : selected === part.id}
              className={`flex h-full w-full flex-col rounded-lg border px-3 py-2 text-left disabled:bg-ds-1 ${
                selected === part.id
                  ? 'border-ds-accent bg-ds-accent-10 shadow-[inset_0_0_0_1px_var(--color-ds-accent)]'
                  : 'border-ds-line bg-ds-base enabled:hover:bg-ds-hover enabled:active:bg-ds-press'
              }`}
            >
              <span className="flex items-center gap-1.5">
                {part.icon ? (
                  <span aria-hidden="true" className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${part.icon.badge}`}>
                    <Icon name={part.icon.name} size={16} />
                  </span>
                ) : (
                  <span aria-hidden="true" className={`h-[9px] w-[9px] shrink-0 rounded-sm ${TONE[part.tone].fill}`} />
                )}
                <span className={`ds-num-s ${part.count === 0 ? 'text-fg-tertiary' : 'text-fg-primary'}`}>{part.count}</span>
              </span>
              <span className="ds-label-s text-fg-secondary">{part.label}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SideCard({
  title,
  sub,
  groups,
  quiet,
  empty,
  keep,
  onOpen,
  onStep,
}: {
  title: string;
  sub: string;
  groups: Group[];
  /** What is on this side and needs nobody at the clinic, as counts. */
  quiet: Quiet[];
  /** Said when nothing on this side waits on anyone at the clinic. */
  empty: string;
  keep: string | null;
  onOpen: (id: string) => void;
  onStep: (step: StepId) => void;
}) {
  const listed = groups.filter((group) => group.entries.length > 0);
  const yours = groups.filter((group) => group.tone !== 'others').reduce((sum, group) => sum + group.entries.length, 0);
  // A part that is listed below is jumped to. One that only has a count opens in the queue.
  const parts: Part[] = [
    ...groups.map((group) => ({
      id: group.id,
      label: group.short,
      hint: group.sub,
      tone: group.tone,
      count: group.entries.length,
      go: () => document.getElementById(`side-${group.id}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }),
    })),
    ...quiet.map((item) => ({
      id: item.id,
      label: item.label,
      hint: 'No action needed. Opens these in the queue',
      tone: item.tone,
      count: item.count,
      go: () => onStep(item.step),
    })),
  ];
  return (
    <section aria-label={title} className="flex flex-col overflow-hidden rounded-lg border border-ds-line bg-ds-base">
      <div className="flex flex-col gap-2 p-4">
        <header className="flex flex-col">
          <h2 className="ds-label-l text-fg-primary">{title}</h2>
          <p className="ds-body-s text-fg-secondary">{sub}</p>
        </header>
        <p className="flex items-baseline gap-2">
          <span className="ds-num-m text-fg-primary">{yours}</span>
          <span className="ds-body-m text-fg-secondary">{yours === 1 ? 'needs' : 'need'} you</span>
        </p>
        <Breakdown title={title} parts={parts} />
      </div>

      {listed.length === 0 ? (
        <div className="flex items-center gap-2 border-t border-ds-line px-4 py-4">
          <Icon name="check_circle" size={20} fill className="text-ds-success" />
          <p className="ds-body-s text-fg-secondary">{empty}</p>
        </div>
      ) : (
        listed.map((group) => <GroupBlock key={group.id} group={group} keep={keep} onOpen={onOpen} onStep={onStep} />)
      )}
    </section>
  );
}

export default function SplitOverview({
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
  const work = useMemo(() => dayWorkOf(queue.cases), [queue.cases]);
  const keep = state.tutorial.active ? TOUR_RECORD : null;
  const working = entries.some((entry) => entry.holder === 'agent');

  const sides = useSides(queue);

  return (
    <div className="afd @container min-h-0 flex-1 overflow-y-auto bg-ds-1">
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-4 p-6">
        <div className="flex items-center gap-3">
          <Mark size={40} live={working} />
          <div className="min-w-0">
            <p className="ds-label-s text-fg-secondary">{AUTH_AGENT_NAME}</p>
            <h1 className="ds-h3 text-fg-primary">
              {needs.length > 0 ? `${plural(needs.length, 'request')} ${needs.length === 1 ? 'needs' : 'need'} your decision` : 'Nothing needs you right now'}
            </h1>
            <p className="ds-body-s text-fg-secondary">
              {needs.length > 0
                ? `${sides.sent.needs} on requests already sent, and ${sides.fresh.needs} new ${sides.fresh.needs === 1 ? 'request' : 'requests'} to send.`
                : 'The agent brings a request here when a decision is yours.'}
            </p>
          </div>
        </div>

        <div data-tour="agent-card-needs-you" className="grid items-start gap-4 @[900px]:grid-cols-2">
          <SideCard
            title="Already sent"
            sub="Requests that went to the payer, and what came of them"
            groups={sides.sent.groups}
            quiet={sides.sent.quiet}
            empty="Nothing that was sent has stopped or come back. The agent is watching for the answers."
            keep={keep}
            onOpen={onOpen}
            onStep={onStep}
          />
          <SideCard
            title="New requests"
            sub="Not sent yet. The agent prepares each one for you to approve"
            groups={sides.fresh.groups}
            quiet={sides.fresh.quiet}
            empty="No new request is waiting on you or a provider."
            keep={keep}
            onOpen={onOpen}
            onStep={onStep}
          />
        </div>

        <section aria-label="Done by the agent today" className="flex flex-wrap items-baseline gap-x-6 gap-y-1 rounded-lg border border-ds-line bg-ds-base px-4 py-3">
          <h2 className="ds-label-m text-fg-primary">Done by the agent today</h2>
          {[
            { label: work.drafted === 1 ? 'request drafted' : 'requests drafted', value: work.drafted },
            { label: 'submitted', value: work.submitted },
            { label: work.answers === 1 ? 'payer answer read' : 'payer answers read', value: work.answers },
          ].map((stat) => (
            <p key={stat.label} className="flex items-baseline gap-1.5">
              <span className="ds-num-s text-fg-primary">{stat.value}</span>
              <span className="ds-body-s text-fg-secondary">{stat.label}</span>
            </p>
          ))}
          {work.minutes > 0 && <p className="ds-support ml-auto text-fg-tertiary">About {formatMinutes(work.minutes)} of work by hand. An estimate.</p>}
        </section>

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
