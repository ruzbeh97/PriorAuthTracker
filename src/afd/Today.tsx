import { useEffect, useMemo, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import type { AuthRecord } from '../types';
import { useAgent } from '../agent/agentStore';
import { LEVEL_STEP, firstName, levelName } from '../agent/scripts';
import type { AgentLevel } from '../agent/types';
import { TRACK_GROUPS, digest } from '../agent4/attention';
import { bookedVisits } from '../agent4/schedule';
import Brief from './Brief';
import { Empty, ServiceLine, WhenTag } from './parts';
import { useQuickAction } from './quick';
import { ListRow, TrackRow } from './rows';
import { useUndoable } from './undo';
import { BatchNotice, Feed, PageBody, PageFrame, PageHeader, ScopeSwitch, SignOffSeveral, Welcome } from './Shell';
import { Assignee, Button, Emblem, Icon, IconButton, LinkButton, ScoreCard, Tag } from './ui';
import { countRows, markDone, nextOpen, shownRows, type AfdView, type Counts, type Shown } from './view';
import {
  AMOUNT_SOURCE,
  LANES,
  ME,
  exposure,
  inScope,
  money,
  needsYou,
  payerName,
  plural,
  polish,
  signOffLabel,
  workItems,
  type Lane,
  type Scope,
  type WorkItem,
} from './work';

const VIEWS = [
  { id: 'home' as const, label: 'Today', icon: 'wb_sunny' },
  { id: 'table' as const, label: 'All Authorizations', icon: 'table_rows' },
];

function greeting(): string {
  const hour = new Date().getHours();
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
}

/** How the day stands, in two sentences. */
function dayLine(counts: Counts): { lead: string; rest: string } {
  const now = counts.risk + counts.finish;
  const lead =
    now > 0
      ? `${plural(now, 'authorization')} ${now === 1 ? 'needs' : 'need'} you today${
          counts.risk > 0 ? `, ${counts.risk} of them at risk` : ''
        }${counts.soon > 0 ? `, and ${counts.soon} more ${counts.soon === 1 ? 'is' : 'are'} coming up` : ''}.`
      : counts.soon > 0
        ? `Nothing needs you right now. ${counts.soon} ${counts.soon === 1 ? 'is' : 'are'} coming up.`
        : 'You’re all caught up.';
  const dealt = counts.done > 0 ? ` You’ve dealt with ${counts.done} so far.` : '';
  const others =
    counts.track === 0
      ? ''
      : now + counts.soon > 0 || counts.done > 0
        ? ` The agents are handling the other ${counts.track}.`
        : ` The agents are handling all ${counts.track} open authorizations, and will bring you anything that needs a decision.`;
  return { lead, rest: `${dealt}${others}` };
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

function LaneHeading({ lane, count, done, children }: { lane: Lane; count: number; done: number; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-4 pb-1 pt-4">
      <h2 className="ds-label-m text-fg-primary">{LANES[lane].title}</h2>
      <span className="ds-body-s tabular-nums text-fg-tertiary">{count}</span>
      <span className="ds-support ml-auto text-fg-tertiary">{done > 0 ? `${done} done` : children ? null : LANES[lane].note}</span>
      {children}
    </div>
  );
}

/** The left column: what is at risk, what is ready to finish, what is coming up, and what the agents have in hand. */
function WorkList({
  rows,
  counts,
  view,
  scopeCounts,
  ended,
  onView,
  onOpen,
  onActed,
  onOpenTable,
}: {
  rows: Shown[];
  counts: Counts;
  view: AfdView;
  scopeCounts: Record<Scope, number>;
  /** Expired authorizations with nothing booked, which the agents leave alone. */
  ended: number;
  onView: Dispatch<SetStateAction<AfdView>>;
  onOpen: (id: string | null) => void;
  onActed: (items: WorkItem[]) => void;
  onOpenTable: () => void;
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
  // Live work shows even while the rest is folded away, and so does the row that is open on the right.
  const working = track.filter((row) => row.item.group === 'working' || (!view.trackOpen && row.item.id === view.open));
  const groups = TRACK_GROUPS.filter((group) => group.id !== 'working')
    .map((group) => ({ ...group, rows: track.filter((row) => row.item.group === group.id) }))
    .filter((group) => group.rows.length > 0);
  const batchable = inLane('finish')
    .filter((row) => !row.done && row.item.batchable)
    .map((row) => row.item);
  const chosen = batchable.filter((item) => picked.includes(item.id));
  const summary = [
    `${counts.risk} at risk`,
    `${counts.finish} ready to finish`,
    `${counts.soon} coming up`,
    `${counts.track} on track`,
  ].join(', ');

  const lane = (id: Exclude<Lane, 'track'>) => {
    const list = inLane(id);
    const done = list.filter((row) => row.done).length;
    if (id === 'soon' && list.length === 0) return null;
    return (
      <section aria-label={LANES[id].title}>
        <LaneHeading lane={id} count={list.length - done} done={done}>
          {id === 'finish' && batchable.length > 1 && (
            <LinkButton onClick={() => setBatch(chosen.length > 0 ? chosen : batchable)}>
              {signOffLabel(batchable.length, chosen.length)}
            </LinkButton>
          )}
        </LaneHeading>
        {list.length === 0 ? (
          <Empty>{EMPTY[id]}</Empty>
        ) : (
          <ul className="flex flex-col">
            {list.map((row) => {
              const action = row.done || !shortcuts ? null : quick(row.item);
              return (
                <ListRow
                  key={row.item.id}
                  item={row.item}
                  selected={view.open === row.item.id}
                  done={row.done}
                  onOpen={() => onOpen(row.item.id)}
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
                    id === 'finish' && batchable.length > 1 && row.item.batchable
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
    <nav aria-label="Authorizations by what they need" className="flex min-h-0 flex-1 flex-col overflow-y-auto pb-4">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-ds-line px-4 py-2">
        <ScopeSwitch
          scope={view.scope}
          counts={scopeCounts}
          onChange={(scope) => onView((before) => ({ ...before, scope, open: null }))}
        />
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

      <div data-tour="agent-card-needs-you">
        {lane('risk')}
        {lane('finish')}
      </div>
      {lane('soon')}

      <section aria-label={LANES.track.title}>
        <div className="flex items-center gap-2 px-4 pb-1 pt-4">
          <h2 className="ds-label-m text-fg-primary">{LANES.track.title}</h2>
          <span className="ds-body-s tabular-nums text-fg-tertiary">{track.length}</span>
          <LinkButton
            aria-expanded={view.trackOpen}
            onClick={() => onView((before) => ({ ...before, trackOpen: !before.trackOpen }))}
            className="ml-auto"
          >
            {view.trackOpen ? 'Hide' : 'Show All'}
            <Icon name={view.trackOpen ? 'keyboard_arrow_up' : 'keyboard_arrow_down'} size={16} />
          </LinkButton>
        </div>
        {working.length > 0 && (
          <ul className="flex flex-col">
            {working.map((row) => (
              <TrackRow key={row.item.id} item={row.item} selected={view.open === row.item.id} onOpen={() => onOpen(row.item.id)} />
            ))}
          </ul>
        )}
        {view.trackOpen ? (
          groups.map((group) => (
            <div key={group.id} className="flex flex-col">
              <h3 className="ds-support px-4 pb-1 pt-2.5 text-fg-tertiary">
                {group.label}, {group.rows.length}
              </h3>
              <ul className="flex flex-col">
                {group.rows.map((row) => (
                  <TrackRow key={row.item.id} item={row.item} selected={view.open === row.item.id} onOpen={() => onOpen(row.item.id)} />
                ))}
              </ul>
            </div>
          ))
        ) : (
          <p className="ds-body-s px-4 pt-1 text-fg-tertiary">
            {groups.length === 0
              ? working.length === 0
                ? 'Nothing else is open.'
                : ''
              : `${groups.map((group) => `${group.rows.length} ${group.label.toLowerCase()}`).join(', ')}. The agents bring one up here if it starts to need you.`}
          </p>
        )}
      </section>

      {ended > 0 && (
        <p className="ds-support mt-4 border-t border-ds-line px-4 pt-3 text-fg-tertiary">
          {plural(ended, 'expired authorization')} with nothing booked {ended === 1 ? 'isn’t' : 'aren’t'} listed here.{' '}
          <LinkButton onClick={onOpenTable}>See All Authorizations</LinkButton>
        </p>
      )}

      {batch && (
        <SignOffSeveral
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
function Summary({
  rows,
  items,
  counts,
  view,
  onView,
  onOpen,
}: {
  rows: Shown[];
  items: WorkItem[];
  counts: Counts;
  view: AfdView;
  onView: Dispatch<SetStateAction<AfdView>>;
  onOpen: (id: string) => void;
}) {
  const { state, level, levels, actions } = useAgent();
  const first = rows.find((row) => row.lane !== 'track' && !row.done)?.item;
  const open = exposure(items);
  const lines = digest(items, state);
  const cases = useMemo(() => items.map((item) => item.agentCase), [items]);
  const date = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date());
  const { lead, rest } = dayLine(counts);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-[1040px] flex-col gap-6 px-6 pb-10 pt-6">
        <header className="flex flex-col gap-1">
          <p className="ds-body-s text-fg-tertiary">{date}</p>
          <h2 className="ds-h2 text-balance text-fg-primary">
            {greeting()}, {firstName(ME)}.
          </h2>
          <p className="ds-body-l max-w-[62ch] text-fg-primary">
            {lead}
            <span className="text-fg-secondary">{rest}</span>
          </p>
        </header>

        {view.batchSent !== null && (
          <BatchNotice count={view.batchSent} onDismiss={() => onView((before) => ({ ...before, batchSent: null }))} />
        )}

        {first ? (
          <section aria-label="Where to start" className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-ds-accent/25 bg-ds-accent-5 p-4">
            <div className="flex min-w-[240px] flex-1 flex-col gap-1">
              <h3 className="ds-label-s flex items-center gap-1.5 text-fg-accent">
                <Emblem size={16} />
                {counts.done > 0 ? 'Next Up' : 'Start Here'}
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
              <p className="ds-body-s text-fg-tertiary">Nothing to report yet. The agents’ work for the day is summed up here.</p>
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

/**
 * The Today briefing, redone: what needs the authorizer, why, and what to do about it. Work that is
 * at risk is kept apart from work that only needs a sign-off, routine items take one click from
 * their row, and the list can be narrowed to one person's or the team's.
 */
export default function Today({
  records,
  view,
  onViewChange,
  onOpenTable,
  onOpenRecord,
}: {
  /** Authorizations on the tracker. The agents' requests for these are what the page ranks. */
  records: AuthRecord[];
  view: AfdView;
  onViewChange: Dispatch<SetStateAction<AfdView>>;
  onOpenTable: () => void;
  /** Opens the full request page, with the chart files, the agent's browser, and the chat. */
  onOpenRecord: (recordId: string) => void;
}) {
  const { on, level, state } = useAgent();
  const all = useMemo(() => workItems(records, state, level), [records, state, level]);
  const items = useMemo(() => all.filter((item) => inScope(item.record, view.scope)), [all, view.scope]);
  const rows = useMemo(() => shownRows(items, view.done), [items, view.done]);
  const counts = countRows(rows);
  const scopeCounts = useMemo(
    () =>
      Object.fromEntries(
        (['mine', 'team', 'all'] as Scope[]).map((scope) => [scope, needsYou(all.filter((item) => inScope(item.record, scope))).length]),
      ) as Record<Scope, number>,
    [all],
  );
  const current = rows.find((row) => row.item.id === view.open) ?? null;
  const next = nextOpen(rows, current?.item.id ?? null);
  const ended = useMemo(
    () =>
      records.filter((record) => record.status === 'Expired' && !state.cases[record.id] && bookedVisits(record).length === 0).length,
    [records, state.cases],
  );

  // The tour follows one request, which has to be on the list whoever it is assigned to.
  const tourStart = state.tutorial.active && state.tutorial.step === 2;
  useEffect(() => {
    if (tourStart) onViewChange((before) => ({ ...before, scope: 'all', open: null }));
  }, [tourStart, onViewChange]);

  const open = (id: string | null) => onViewChange((before) => ({ ...before, open: id }));
  const acted = (done: WorkItem[]) => onViewChange((before) => done.reduce(markDone, before));
  // Whether the item still waits on the authorizer, which decides how much the way onward is pressed.
  const waiting = !!current && current.lane !== 'track' && !current.done;

  return (
    <PageFrame title={on ? 'Today' : undefined}>
      <PageHeader views={VIEWS} view="home" onView={(to) => (to === 'table' ? onOpenTable() : open(null))} />
      <PageBody scroll={!on}>
        {!on ? (
          <Welcome title="Start each day knowing what needs you">
            Your authorization agents work every request in the tracker. They bring you the few that need a decision, say what is at
            risk, and do the work you hand them.
          </Welcome>
        ) : (
          <>
            {/* Below two columns the list gives way to the item that is open. */}
            <aside
              className={`min-h-0 w-full shrink-0 flex-col border-ds-line @min-[1040px]:flex @min-[1040px]:w-[400px] @min-[1040px]:border-r @min-[1400px]:w-[440px] ${
                current ? 'hidden' : 'flex'
              }`}
            >
              <WorkList
                rows={rows}
                counts={counts}
                view={view}
                scopeCounts={scopeCounts}
                ended={ended}
                onView={onViewChange}
                onOpen={open}
                onActed={acted}
                onOpenTable={onOpenTable}
              />
            </aside>

            <section
              data-tour="agent-case"
              aria-label={current ? current.item.facts.patient : 'Today’s summary'}
              className={`min-h-0 min-w-0 flex-1 flex-col @min-[1040px]:flex ${current ? 'flex' : 'hidden'}`}
            >
              {current ? (
                <>
                  <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-ds-line px-5 py-2.5">
                    <IconButton icon="arrow_back" label="Back to the list" onClick={() => open(null)} className="@min-[1040px]:hidden" />
                    <div className="min-w-0 flex-1">
                      <h2 className="ds-h4 truncate text-fg-primary">{current.item.facts.patient}</h2>
                      <p className="ds-support truncate text-fg-tertiary">
                        {current.item.facts.service}, {payerName(current.item.facts.payer)}, ordered by {current.item.facts.provider}
                      </p>
                    </div>
                    <Assignee name={current.item.assignees[0] ?? ''} showName />
                    <Button
                      icon="open_in_new"
                      title="The chart files, the agent’s browser, and the chat"
                      onClick={() => onOpenRecord(current.item.id)}
                    >
                      Open Full Request
                    </Button>
                  </div>

                  {/* Keyed by the item, so each one opens at its top and with nothing half-entered. */}
                  <div key={current.item.id} className="min-h-0 flex-1 overflow-y-auto">
                    <div className={`mx-auto w-full px-6 pb-10 pt-5 ${current.item.routine ? 'max-w-[720px]' : 'max-w-[1240px]'}`}>
                      <Brief item={current.item} layout="page" acted={current.done} onActed={() => acted([current.item])} />
                    </div>
                  </div>

                  <footer className="flex shrink-0 flex-wrap items-center gap-3 border-t border-ds-line px-5 py-2.5">
                    <LinkButton onClick={() => open(null)}>Back to Summary</LinkButton>
                    <span className="flex-1" />
                    {next ? (
                      <Button kind={waiting ? 'neutral' : 'primary'} size="m" onClick={() => open(next.item.id)}>
                        Next: {next.item.facts.patient}
                      </Button>
                    ) : (
                      <span className="ds-body-s text-fg-tertiary">
                        {waiting ? 'This is the last one that needs you.' : 'Nothing else needs you. You’re caught up.'}
                      </span>
                    )}
                  </footer>
                </>
              ) : (
                <Summary rows={rows} items={items} counts={counts} view={view} onView={onViewChange} onOpen={open} />
              )}
            </section>
          </>
        )}
      </PageBody>
    </PageFrame>
  );
}
