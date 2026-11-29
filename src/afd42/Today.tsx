import { useMemo, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { useAgent } from '../agent/agentStore';
import { LEVEL_STEP, firstName, levelName } from '../agent/scripts';
import type { AgentLevel } from '../agent/types';
import { Empty, ServiceLine, WhenTag } from '../afd/parts';
import { useQuickAction } from '../afd/quick';
import { BatchNotice, Feed, ScopeSwitch } from '../afd/Shell';
import { Button, Emblem, Icon, LinkButton, ScoreCard, Tag } from '../afd/ui';
import { useUndoable } from '../afd/undo';
import type { AfdView, Shown } from '../afd/view';
import { AMOUNT_SOURCE, LANES, ME, exposure, money, plural, polish, signOffLabel, type Lane, type Scope, type WorkItem } from '../afd/work';
import { TRACK_GROUPS, bucketOf, digestOf, type Counts } from './queue';
import { ReadyRow, RiskRow, TrackRow } from './rows';
import { SignOff } from './SignOff';

function greeting(): string {
  const hour = new Date().getHours();
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
}

/** How the day stands, in two sentences. Every number in it is one the list and the other tabs show too. */
function dayLine(counts: Counts, dealt: number): { lead: string; rest: string } {
  const { needsYou, atRisk, comingUp, onTrack } = counts;
  const lead =
    needsYou > 0
      ? `${plural(needsYou, 'authorization')} ${needsYou === 1 ? 'needs' : 'need'} you today${atRisk > 0 ? `, ${atRisk} of them at risk` : ''}${
          comingUp > 0 ? `, and ${comingUp} more ${comingUp === 1 ? 'is' : 'are'} coming up` : ''
        }.`
      : comingUp > 0
        ? `Nothing needs you right now. ${comingUp} ${comingUp === 1 ? 'is' : 'are'} coming up.`
        : 'You’re all caught up.';
  const done = dealt > 0 ? ` You’ve handed ${dealt} back to the agents so far.` : '';
  const others =
    onTrack === 0
      ? ''
      : needsYou + comingUp > 0
        ? ` The agents are handling the other ${onTrack}.`
        : ` The agents are handling all ${onTrack} open authorizations, and will bring you anything that needs a decision.`;
  return { lead, rest: `${done}${others}` };
}

const LEVEL_LINE: Record<AgentLevel, string> = {
  1: 'The agents draft, check, and read. You submit each request, and nothing is written to the tracker until you confirm it.',
  2: 'Nothing goes to a payer or a patient until you approve it. The agents record answers and finish the steps that need no judgment.',
  3: 'The agents submit complete requests and text patients by themselves. Anything with a gap or a judgment call still comes to you.',
};

const EMPTY: Record<Exclude<Lane, 'track'>, string> = {
  risk: 'Nothing is at risk. An approval running out, a visit with no approval, or a draft that would bounce lands here.',
  finish: 'No sign-offs are waiting. Clean drafts, approvals to record, and texts to send land here.',
  soon: 'Nothing is coming up.',
};

/** A lane's heading. It stays at the top of the list while its rows scroll under it, so the count and Sign Off All never leave. */
function LaneHeading({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return (
    <div className="sticky top-0 z-10 flex min-h-10 flex-wrap items-center gap-x-2 border-b border-ds-line bg-ds-1 px-4 py-1 shadow-[0_-1px_0_0_var(--color-ds-line)]">
      <h2 className="ds-label-m text-fg-primary">{title}</h2>
      <span className="ds-body-s tabular-nums text-fg-secondary">{count}</span>
      <span className="ml-auto flex items-center">{children}</span>
    </div>
  );
}

/** The left column: what is at risk, what is ready to finish, what is coming up, and what the agents have in hand. */
export function WorkList({
  rows,
  counts,
  view,
  scopeCounts,
  onView,
  onOpen,
  onActed,
  onShowExpired,
}: {
  rows: Shown[];
  counts: Counts;
  view: AfdView;
  scopeCounts: Record<Scope, number>;
  onView: Dispatch<SetStateAction<AfdView>>;
  onOpen: (id: string | null) => void;
  onActed: (items: WorkItem[]) => void;
  /** Opens the table at the expired authorizations, which this list leaves out. */
  onShowExpired: () => void;
}) {
  const { state } = useAgent();
  const quick = useQuickAction();
  const undoable = useUndoable();
  const [picked, setPicked] = useState<string[]>([]);
  const [batch, setBatch] = useState<WorkItem[] | null>(null);
  // The tour walks through opening a request, so the shortcut around that is put away while it runs.
  const shortcuts = !state.tutorial.active;
  const inLane = (lane: Lane) => rows.filter((row) => row.lane === lane);
  const track = inLane('track');
  const batchable = inLane('finish')
    .filter((row) => !row.done && row.item.batchable)
    .map((row) => row.item);
  const chosen = batchable.filter((item) => picked.includes(item.id));
  const several = batchable.length > 1;
  const summary = [
    `${counts.atRisk} at risk`,
    `${counts.readyToFinish} ready to finish`,
    `${counts.comingUp} coming up`,
    `${counts.onTrack} on track`,
  ].join(', ');
  // What is on track, by the same groups and the same counts the table uses.
  const groups = TRACK_GROUPS.map((group) => ({
    ...group,
    total: group.count(counts),
    rows: track.filter((row) => group.buckets.includes(bucketOf(row.item))),
  })).filter((group) => group.total > 0 || group.rows.length > 0);
  // Live work shows even while the rest is folded away, and so does the row that is open on the right.
  const live = track.filter((row) => bucketOf(row.item) === 'working' || row.item.id === view.open);

  const count: Record<Exclude<Lane, 'track'>, number> = { risk: counts.atRisk, finish: counts.readyToFinish, soon: counts.comingUp };

  const lane = (id: Exclude<Lane, 'track'>) => {
    const list = inLane(id);
    if (id === 'soon' && list.length === 0) return null;
    return (
      <section aria-label={LANES[id].title}>
        <LaneHeading title={LANES[id].title} count={count[id]}>
          {id === 'finish' && several ? (
            <LinkButton onClick={() => setBatch(chosen.length > 0 ? chosen : batchable)}>{signOffLabel(batchable.length, chosen.length)}</LinkButton>
          ) : (
            <span className="ds-support text-fg-secondary">{LANES[id].note}</span>
          )}
        </LaneHeading>
        {list.length === 0 ? (
          <Empty>{EMPTY[id]}</Empty>
        ) : (
          <ul className="flex flex-col divide-y divide-ds-line">
            {list.map((row) => {
              const open = () => onOpen(row.item.id);
              if (id !== 'finish') return <RiskRow key={row.item.id} item={row.item} selected={view.open === row.item.id} done={row.done} onOpen={open} />;
              const action = row.done || !shortcuts ? null : quick(row.item);
              return (
                <ReadyRow
                  key={row.item.id}
                  item={row.item}
                  selected={view.open === row.item.id}
                  done={row.done}
                  onOpen={open}
                  gutter={shortcuts && several}
                  quick={action}
                  waiting={undoable.pending[row.item.id]}
                  onUndo={() => undoable.undo(row.item.id)}
                  onQuick={() =>
                    action &&
                    undoable.start(row.item.id, action.waiting, () => {
                      action.run();
                      onActed([row.item]);
                    })
                  }
                  pick={
                    shortcuts && several && row.item.batchable
                      ? {
                          checked: picked.includes(row.item.id),
                          onChange: (checked) =>
                            setPicked((before) => (checked ? [...before, row.item.id] : before.filter((entry) => entry !== row.item.id))),
                        }
                      : undefined
                  }
                />
              );
            })}
          </ul>
        )}
      </section>
    );
  };

  return (
    <nav aria-label="Authorizations by what they need" className="flex min-h-0 flex-1 flex-col">
      {/* The list's own header stays put: whose work this is, and the way back to the summary. */}
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-ds-line px-4 py-2">
        <ScopeSwitch scope={view.scope} counts={scopeCounts} onChange={(scope) => onView((before) => ({ ...before, scope, open: null, spot: null }))} />
      </div>
      <button
        type="button"
        aria-current={view.open === null ? 'true' : undefined}
        onClick={() => onOpen(null)}
        className={`hidden shrink-0 items-center gap-3 border-b border-ds-line px-4 py-2.5 text-left @min-[1040px]:flex ${
          view.open === null ? 'bg-ds-accent-5 shadow-[inset_3px_0_0_0_var(--color-ds-accent)]' : 'hover:bg-ds-1'
        }`}
      >
        <Icon name="wb_sunny" size={20} className="text-fg-accent" />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="ds-label-m text-fg-primary">Today’s Summary</span>
          <span className="ds-support truncate text-fg-secondary">{summary}</span>
        </span>
      </button>

      {/* The scroll padding keeps a row that takes the keyboard's focus clear of the heading pinned above it. */}
      <div data-pinned-headings className="min-h-0 flex-1 scroll-pt-10 overflow-y-auto overscroll-contain pb-4">
        <div data-tour="agent-card-needs-you">
          {lane('risk')}
          {lane('finish')}
        </div>
        {lane('soon')}

        <section aria-label={LANES.track.title}>
          <LaneHeading title={LANES.track.title} count={counts.onTrack}>
            <LinkButton aria-expanded={view.trackOpen} onClick={() => onView((before) => ({ ...before, trackOpen: !before.trackOpen }))}>
              {view.trackOpen ? 'Hide' : 'Show All'}
              <Icon name={view.trackOpen ? 'keyboard_arrow_up' : 'keyboard_arrow_down'} size={16} />
            </LinkButton>
          </LaneHeading>
          {view.trackOpen ? (
            groups.map((group) => (
              <div key={group.id} className="flex flex-col">
                <h3 className="ds-support px-4 pb-1 pt-2.5 text-fg-secondary">
                  {group.label}, {group.total}
                </h3>
                <ul className="flex flex-col">
                  {group.rows.map((row) => (
                    <TrackRow key={row.item.id} item={row.item} selected={view.open === row.item.id} onOpen={() => onOpen(row.item.id)} />
                  ))}
                </ul>
              </div>
            ))
          ) : (
            <>
              {live.length > 0 && (
                <ul className="flex flex-col pt-1">
                  {live.map((row) => (
                    <TrackRow key={row.item.id} item={row.item} selected={view.open === row.item.id} onOpen={() => onOpen(row.item.id)} />
                  ))}
                </ul>
              )}
              <p className="ds-body-s px-4 pt-2 text-fg-secondary">
                {groups.length === 0
                  ? 'Nothing else is open.'
                  : `${groups.map((group) => `${group.total} ${group.label.toLowerCase()}`).join(', ')}. The agents bring one up here if it starts to need you.`}
              </p>
            </>
          )}
        </section>

        {counts.expired > 0 && (
          <p className="ds-support mt-4 border-t border-ds-line px-4 pt-3 text-fg-secondary">
            {plural(counts.expired, 'expired authorization')} with nothing booked {counts.expired === 1 ? 'isn’t' : 'aren’t'} listed here.{' '}
            <LinkButton onClick={onShowExpired}>See Them in All Authorizations</LinkButton>
          </p>
        )}
      </div>

      {batch && (
        <SignOff
          items={batch}
          onClose={() => setBatch(null)}
          onSigned={(items) => {
            setPicked([]);
            onActed(items);
            onView((before) => ({ ...before, batchSent: items.length }));
          }}
        />
      )}
    </nav>
  );
}

/** The page before anything is opened: how the day looks, where to start, and what the agents did. */
export function Summary({
  rows,
  items,
  counts,
  dealt,
  view,
  onView,
  onOpen,
}: {
  rows: Shown[];
  items: WorkItem[];
  counts: Counts;
  /** How many items the authorizer has acted on in this sitting. */
  dealt: number;
  view: AfdView;
  onView: Dispatch<SetStateAction<AfdView>>;
  onOpen: (id: string) => void;
}) {
  const { state, level, levels, actions } = useAgent();
  const first = rows.find((row) => row.lane !== 'track' && !row.done)?.item;
  const open = exposure(items);
  const lines = digestOf(items, state, counts);
  const cases = useMemo(() => items.map((item) => item.agentCase), [items]);
  const date = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date());
  const { lead, rest } = dayLine(counts, dealt);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-[1040px] flex-col gap-6 px-6 pb-10 pt-6">
        <header className="flex flex-col gap-1">
          <p className="ds-body-s text-fg-secondary">{date}</p>
          <h2 className="ds-h2 text-balance text-fg-primary">
            {greeting()}, {firstName(ME)}.
          </h2>
          <p className="ds-body-l max-w-[62ch] text-fg-primary">
            {lead}
            <span className="text-fg-secondary">{rest}</span>
          </p>
        </header>

        {view.batchSent !== null && <BatchNotice count={view.batchSent} onDismiss={() => onView((before) => ({ ...before, batchSent: null }))} />}

        {first ? (
          <section aria-label="Where to start" className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-ds-accent/25 bg-ds-accent-5 p-4">
            <div className="flex min-w-[240px] flex-1 flex-col gap-1">
              <h3 className="ds-label-s flex items-center gap-1.5 text-fg-accent">
                <Emblem size={16} />
                {dealt > 0 ? 'Next Up' : 'Start Here'}
              </h3>
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="ds-label-l text-fg-primary">{first.facts.patient}</span>
                <WhenTag item={first} />
              </p>
              <p className="ds-body-m text-fg-primary">{polish(first.headline)}</p>
              <ServiceLine item={first} onTint />
            </div>
            <Button kind="primary" size="m" onClick={() => onOpen(first.id)}>
              Open {first.facts.first}’s Request
            </Button>
          </section>
        ) : (
          <section aria-label="Where to start" className="flex items-start gap-3 rounded-xl border border-ds-line p-4">
            <Icon name="check_circle" size={24} className="text-ds-success-fg" />
            <p className="ds-body-m text-fg-primary">
              Nothing is waiting on you. New drafts, payer answers, and anything at risk will show up in the list.
            </p>
          </section>
        )}

        <div className="grid grid-cols-1 gap-3 @min-[900px]:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <ScoreCard
            title="Visits at Risk"
            subtitle="Booked visits with no approval yet"
            value={String(open.visits)}
            unit={open.visits === 1 ? 'visit' : 'visits'}
            info={AMOUNT_SOURCE}
          >
            {open.visits > 0 ? (
              <>
                {open.amount > 0 && <Tag tone="warning">About {money(open.amount)}</Tag>}
                <span>
                  {plural(open.patients.length, 'patient')}: {open.patients.join(', ')}.
                  {open.inHand > 0 &&
                    ` The agents are already working on ${
                      open.inHand < open.patients.length ? `${open.inHand} of them` : open.inHand === 1 ? 'it' : 'all of them'
                    }.`}
                </span>
              </>
            ) : (
              <span>Every visit on the schedule is covered by an approval.</span>
            )}
          </ScoreCard>

          <section aria-label="What the agents noticed and did" className="flex flex-col gap-2 rounded-[10px] border border-ds-line p-5">
            <h3 className="ds-label-m flex items-center gap-2 text-fg-primary">
              <Emblem size={18} />
              What the Agents Noticed and Did
            </h3>
            {lines.length === 0 ? (
              <p className="ds-body-s text-fg-secondary">Nothing to report yet. The agents’ work for the day is summed up here.</p>
            ) : (
              <ul className="ds-body-s flex list-disc flex-col gap-1 pl-5 text-fg-primary marker:text-fg-tertiary">
                {lines.map((line) => (
                  <li key={line}>{polish(line)}</li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <section aria-label="Latest activity" className="flex flex-col gap-1">
          <h3 className="ds-label-m text-fg-primary">Latest Activity</h3>
          <Feed cases={cases} onOpenRecord={onOpen} />
        </section>

        {levels && (
          <p className="ds-body-s max-w-[72ch] text-fg-secondary">
            <span className="font-medium text-fg-primary">
              Level {level}, {levelName(level)}.
            </span>{' '}
            {LEVEL_LINE[level]} <LinkButton onClick={() => actions.openSetup(LEVEL_STEP)}>Change Level</LinkButton>
          </p>
        )}
      </div>
    </div>
  );
}
