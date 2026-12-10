import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronRight, CircleAlert, Clock, Columns2, History, Plus, Rows3, Search, X, type LucideIcon } from 'lucide-react';
import { useAgent } from '../agent/agentStore';
import { connectionsBreakIn } from '../agent/connections';
import { LEVEL_STEP, NEEDS_YOU_SUB, formatWhen, levelName } from '../agent/scripts';
import { AgentChip } from '../agent/ui';
import { AUTH_AGENT_NAME, useVoice } from '../agent/voice';
import { AgentViewSwitch } from '../agent3/AgentDashboard';
import { dueLabel, type Alert, type AlertAction } from '../agent3/alerts';
import { buildFeed, dayLabel, patientList } from '../agent3/model';
import { PRIMARY_BUTTON, SECONDARY_BUTTON, TEXT_BUTTON } from '../agent3/styles';
import { matches, plural, type GroupTone } from '../agent5/model';
import { AuthorizationCell, GroupPill, OrderCell, PatientCell, StatusCell } from '../agent5/parts';
import RowPanel from '../agent5/RowPanel';
import { reviewKey } from '../agent5/view';
import { chipOf } from '../agent7/model';
import { Mark } from '../agent7/parts';
import { OPEN_CREATE_AUTH_EVENT } from '../components/CreateAuthDrawer';
import type { AuthRecord } from '../types';
import { INITIAL_QUEUE_VIEW, STEPS, entriesFor, headlineOf, nextAfter, stepForStages, stepInfo, useQueue, type Entry, type Queue, type QueueView, type StepId } from './model';
import { hasSplitDashboard, usePrototypeVersion, type DashboardVersion } from '../prototypeVersion';
import QueueFilters from '../agent62/QueueFilters';
import SplitOverview from '../agent62/SplitOverview';
import SplitOverviewV2 from '../agent62/SplitOverviewV2';
import { describeQuery, isEmpty, matchesQuery, readPrompt } from './activityPrompt';
import Overview from './Overview';
import { Who, WhoName } from './parts';
import RequestPane from './RequestPane';
import { DASHBOARD_TAB, QUEUE_TAB } from './view';

// Agent 6.1's home: a short dashboard, and the queue behind it. Agent 6 asked for attention in three places
// at once: the step counts, "Needs your decision", and Activity. Here the dashboard says what needs the
// authorizer and how far the agent has got, and the queue is the one place the work is done, already in the
// order to work it. The step counts sit above the queue as its filters, and a request opens in its row, or
// beside the list in the split view, so nothing sends the reader to a second list of the same requests.

const URGENCY_TEXT = { late: 'text-[#b3261e]', day: 'text-[#b3261e]', soon: 'text-[#8a5a00]', later: 'text-text-secondary' } as const;

const PILL = 'inline-flex h-8 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border px-2.5 text-[13px] transition-colors';
const PILL_ON = 'border-primary bg-[#eef1fe] font-medium text-primary';
const PILL_OFF = 'border-outline bg-white text-text-primary hover:bg-[#f6f7ff]';

/** The queue's filters: everything that waits on the authorizer, its three kinds, and the steps that need nothing from them. */
function StepBar({ queue, step, onStep, end }: { queue: Queue; step: StepId; onStep: (step: StepId) => void; end?: ReactNode }) {
  const group = (owner: 'you' | 'agent') =>
    STEPS.filter((info) => info.owner === owner).map((info) => {
      const pressed = step === info.id;
      const count = queue.counts[info.id];
      return (
        <button
          key={info.id}
          type="button"
          aria-pressed={pressed}
          onClick={() => onStep(pressed ? 'needs' : info.id)}
          title={pressed ? 'Back to everything that needs your decision' : info.sub}
          className={`${PILL} ${pressed ? PILL_ON : PILL_OFF}`}
        >
          {info.title}
          <span className={`tabular-nums ${pressed ? '' : owner === 'you' && count > 0 ? 'font-medium' : 'text-text-secondary'}`}>{count}</span>
        </button>
      );
    });
  const label = 'px-0.5 text-[11px] font-medium uppercase leading-4 tracking-wide text-text-secondary';
  return (
    <div role="group" aria-label="Show" className="flex shrink-0 flex-wrap items-end gap-x-6 gap-y-2 border-b border-outline bg-white px-4 py-2.5">
      <div className="flex flex-col gap-1">
        <p className={label}>Needs you</p>
        <div className="flex flex-wrap items-center gap-1">
          <button type="button" aria-pressed={step === 'needs'} onClick={() => onStep('needs')} className={`${PILL} ${step === 'needs' ? PILL_ON : PILL_OFF}`}>
            All
            <span className="tabular-nums font-medium">{queue.counts.needs}</span>
          </button>
          {group('you')}
        </div>
      </div>
      <div className="flex flex-col gap-1">
        <p className={label}>No action needed</p>
        <div className="flex flex-wrap items-center gap-1">{group('agent')}</div>
      </div>
      {end && <div className="ml-auto">{end}</div>}
    </div>
  );
}

function Row({ entry, selected, onSelect }: { entry: Entry; selected: boolean; onSelect: (id: string) => void }) {
  const say = useVoice();
  const chip = chipOf(entry);
  const { snapshot } = entry.agentCase;
  const dated = entry.due && entry.urgency && entry.urgency !== 'later';
  return (
    <li>
      <button
        type="button"
        data-tour={`agent-row-${entry.id}`}
        aria-current={selected}
        onClick={() => onSelect(entry.id)}
        className={`relative flex w-full flex-col gap-0.5 px-4 py-2.5 text-left transition-colors ${selected ? 'bg-[#eef1fe]' : 'hover:bg-[#f6f7ff]'}`}
      >
        {selected && <span aria-hidden className="absolute inset-y-0 left-0 w-[3px] bg-primary" />}
        <span className="flex items-center gap-2">
          <span className="min-w-0 truncate text-sm font-medium text-text-primary">{snapshot.patientName}</span>
          <AgentChip label={chip.label} tone={chip.tone} />
          <span className="flex-1" />
          {dated ? (
            <span title={entry.due!.headline} className={`inline-flex shrink-0 items-center gap-1 text-xs font-medium ${URGENCY_TEXT[entry.urgency!]}`}>
              <Clock className="h-3 w-3" strokeWidth={2.25} />
              {dueLabel(entry.due!.due)}
            </span>
          ) : (
            <span className="shrink-0 text-xs text-text-secondary">{formatWhen(entry.agentCase.updatedAt)}</span>
          )}
        </span>
        <span className="truncate text-xs leading-4 text-text-secondary">
          {snapshot.service} · {snapshot.payerName}
        </span>
        <span className="line-clamp-2 text-[13px] leading-5 text-text-primary">{say(dated ? entry.due!.headline : headlineOf(entry))}</span>
      </button>
    </li>
  );
}

function SubHeading({ title, count, note }: { title: string; count: number; note: string }) {
  return (
    <div className="border-t border-outline bg-[#fafbfe] px-4 pb-1.5 pt-3">
      <p className="flex items-baseline gap-1.5 text-xs font-medium uppercase tracking-wide text-text-secondary">
        {title}
        <span className="tabular-nums">{count}</span>
      </p>
      <p className="text-xs leading-4 text-text-secondary">{note}</p>
    </div>
  );
}

function Notice({ alert, onAction }: { alert: Alert; onAction: (action: AlertAction) => void }) {
  const { actions } = useAgent();
  const say = useVoice();
  return (
    <li className="flex flex-col gap-1 px-4 py-2.5">
      <p className="text-[13px] leading-5 text-text-primary">{say(alert.headline)}</p>
      <p className="text-xs leading-4 text-text-secondary">
        {alert.scope} · {formatWhen(alert.at)}
      </p>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <button type="button" onClick={() => onAction(alert.fix.action)} className={TEXT_BUTTON}>
          {alert.fix.label}
        </button>
        {alert.more && (
          <button type="button" onClick={() => onAction(alert.more!.action)} className="text-[13px] font-medium text-text-secondary hover:text-text-primary hover:underline">
            {alert.more.label}
          </button>
        )}
        {alert.sourceId && (
          <button type="button" onClick={() => actions.openSource(alert.sourceId!)} className="text-[13px] font-medium text-text-secondary hover:text-text-primary hover:underline">
            View source
          </button>
        )}
      </div>
    </li>
  );
}

/** Everything the agent and the authorizer did, newest first. Reference, not a list to work, so it stays out of the way. */
function ActivityDrawer({ queue, onOpen, onClose }: { queue: Queue; onOpen: (recordId: string) => void; onClose: () => void }) {
  const { actions } = useAgent();
  const say = useVoice();
  const all = useMemo(() => buildFeed(queue.cases), [queue.cases]);
  const [prompt, setPrompt] = useState('');
  const query = useMemo(() => readPrompt(prompt, queue.cases), [prompt, queue.cases]);
  const asking = !isEmpty(query);
  const found = useMemo(() => (asking ? all.filter((item) => matchesQuery(item, query)) : all), [all, query, asking]);
  const feed = found.slice(0, asking ? 200 : 80);
  // An example to try, named after a patient the agent has worked on.
  const example = all.find((item) => item.actor !== 'you' && item.cases.length === 1)?.cases[0].snapshot.patientName;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="absolute inset-0 z-20 flex justify-end bg-black/15" onClick={onClose} role="presentation">
      <aside
        aria-label="Activity log"
        onClick={(event) => event.stopPropagation()}
        className="flex h-full w-[440px] max-w-full flex-col border-l border-outline bg-white shadow-[-8px_0_24px_rgba(0,0,0,0.08)]"
      >
        <header className="flex shrink-0 items-center gap-2 border-b border-outline px-4 py-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-[15px] font-medium leading-5 text-text-primary">Activity log</h2>
            <p className="text-xs leading-4 text-text-secondary">What the agent and you did. Nothing here needs doing.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close the activity log"
            className="flex h-8 w-8 items-center justify-center rounded-md text-text-secondary hover:bg-surface-variant hover:text-text-primary"
          >
            <X className="h-4 w-4" />
          </button>
        </header>
        <form
          role="search"
          onSubmit={(event) => event.preventDefault()}
          className="flex shrink-0 flex-col gap-2 border-b border-outline px-4 py-3"
        >
          <label className="flex h-9 items-center gap-2 rounded-lg border border-black/15 bg-white px-3 focus-within:border-primary">
            <Search className="h-4 w-4 shrink-0 text-text-secondary" aria-hidden="true" />
            <input
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              aria-label="Ask the activity log"
              placeholder={example ? `Try "agent actions for ${example}"` : 'Ask the log what happened'}
              className="min-w-0 flex-1 bg-transparent text-[13px] text-text-primary outline-none placeholder:text-text-secondary"
            />
            {prompt && (
              <button type="button" onClick={() => setPrompt('')} aria-label="Clear" className="text-text-secondary hover:text-text-primary">
                <X className="h-4 w-4" />
              </button>
            )}
          </label>
          {asking ? (
            <p role="status" className="text-xs leading-4 text-text-secondary">
              {describeQuery(query, found.length)}
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {[example && `Agent actions for ${example}`, 'What I did today', 'Denied', 'Submitted'].filter(Boolean).map((suggestion) => (
                <button
                  key={suggestion as string}
                  type="button"
                  onClick={() => setPrompt(suggestion as string)}
                  className="rounded-full border border-outline px-2.5 py-0.5 text-xs leading-5 text-text-secondary hover:border-primary hover:text-primary"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          )}
        </form>
        {asking && found.length === 0 && (
          <p className="px-4 py-6 text-[13px] leading-5 text-text-secondary">
            Nothing in the log matches. Try a patient's name, a payer, or a word like denied, approved, or submitted.
          </p>
        )}
        <ul className="min-h-0 flex-1 divide-y divide-outline overflow-y-auto px-4">
          {feed.map((item, index) => {
            const day = dayLabel(item.at);
            const first = index === 0 || dayLabel(feed[index - 1].at) !== day;
            const only = item.cases.length === 1 ? item.cases[0] : null;
            return (
              <Fragment key={item.id}>
                {first && <li className="pb-1 pt-3 text-xs font-medium uppercase tracking-wide text-text-secondary">{day}</li>}
                <li className="flex items-start gap-2.5 py-2">
                  <span className="mt-0.5">
                    <Who actor={item.actor} size={20} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] leading-5 text-text-primary">
                      {say(item.text)}
                      {item.sourceId && (
                        <button type="button" onClick={() => actions.openSource(item.sourceId!)} className="ml-1.5 font-medium text-primary hover:underline">
                          View source
                        </button>
                      )}
                    </p>
                    <p className="flex items-center gap-1.5 text-xs leading-4 text-text-secondary">
                      <span className="shrink-0 font-medium text-text-primary">
                        <WhoName actor={item.actor} />
                      </span>
                      <span aria-hidden="true">·</span>
                      {only ? (
                        <button type="button" onClick={() => onOpen(only.recordId)} className="min-w-0 truncate hover:text-primary hover:underline">
                          {only.snapshot.patientName}
                        </button>
                      ) : (
                        <span className="min-w-0 truncate" title={item.cases.map((entry) => entry.snapshot.patientName).join(', ')}>
                          {item.cases.length} requests: {patientList(item.cases)}
                        </span>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="shrink-0">{formatWhen(item.at)}</span>
                    </p>
                  </div>
                </li>
              </Fragment>
            );
          })}
        </ul>
      </aside>
    </div>
  );
}

/** Shown in place of the dashboard until the agent is set up. */
function Welcome() {
  const { actions } = useAgent();
  return (
    <div className="mx-auto flex min-h-full w-full max-w-[560px] flex-col items-center justify-center gap-4 px-6 py-10 text-center">
      <Mark size={56} live />
      <h1 className="text-xl font-medium leading-7 text-text-primary">Meet your {AUTH_AGENT_NAME}</h1>
      <p className="text-sm leading-5 text-text-secondary">
        It takes each request from the signed order to the payer's answer: it builds the packet from the chart, submits it once you approve,
        watches for the reply, and records it on the tracker. It stops and asks whenever a decision is yours. Connect your clinic inbox and
        payer portals to turn it on. It takes about a minute.
      </p>
      <div className="flex items-center gap-4 pt-1">
        <button type="button" onClick={() => actions.openSetup(0)} className={PRIMARY_BUTTON}>
          Set up
        </button>
        <button type="button" onClick={actions.startTutorial} className={TEXT_BUTTON}>
          Show me how it works
        </button>
      </div>
    </div>
  );
}

/** The queue: the list on the left in the order to work it, and the request that is open beside it. */
function QueueScreen({
  queue,
  view,
  tools,
  onViewChange,
  onOpenRequest,
  onAct,
}: {
  queue: Queue;
  view: QueueView;
  tools: TableTools;
  onViewChange: (view: QueueView) => void;
  onOpenRequest: (recordId: string) => void;
  onAct: (action: AlertAction) => void;
}) {
  const { level, state } = useAgent();
  const list = entriesFor(queue, view.step);
  const chosen = view.open ? (queue.entries.find((entry) => entry.id === view.open) ?? null) : null;
  // With nothing chosen the first request listed is on screen, so the queue opens on work rather than on a
  // prompt to pick some. The tour chooses its own request, so it starts with none.
  const selected = chosen ?? (state.tutorial.active ? null : (list[0] ?? null));
  const next = nextAfter(queue.needs, selected?.id ?? null);
  const all = view.step === 'needs';
  const info = all ? null : stepInfo(view.step as Exclude<StepId, 'needs'>);
  const select = (id: string) => onViewChange({ ...view, open: id, reveal: undefined });

  // A request opened from somewhere else, such as the dashboard or a notification, may be far down the list.
  const scroller = useRef<HTMLDivElement>(null);
  const noticed = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scroller.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [view.open]);
  useEffect(() => {
    if (view.reveal === 'notices') noticed.current?.scrollIntoView({ block: 'start' });
  }, [view.reveal]);

  // Agent 6.2 draws the filters the way its dashboard draws a side.
  const Filters = hasSplitDashboard(usePrototypeVersion().version) ? QueueFilters : StepBar;
  return (
    <>
      <Filters
        queue={queue}
        step={view.step}
        onStep={(step) => onViewChange({ ...view, step, open: null, reveal: undefined })}
        end={<LayoutSwitch layout={view.layout} onChange={(layout) => onViewChange({ ...view, layout })} />}
      />

      {view.layout === 'list' ? (
        <QueueTable queue={queue} view={view} tools={tools} onViewChange={onViewChange} onOpenRequest={onOpenRequest} onAct={onAct} />
      ) : (
        <div className="@container flex min-h-0 flex-1 p-3">
          <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden rounded-[10px] border border-outline bg-white shadow-[0px_4px_10px_0px_rgba(0,0,0,0.06)]">
            <div className="flex min-h-0 w-[340px] shrink-0 flex-col border-r border-outline @[1080px]:w-[400px]">
              <div data-tour="agent-card-needs-you" className={`flex shrink-0 items-center gap-3 border-b border-outline px-4 py-2.5 ${all ? 'bg-[#eef1fe]' : 'bg-white'}`}>
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-[15px] font-medium leading-5 text-text-primary">{info ? info.title : 'Needs your decision'}</h2>
                  <p className="truncate text-xs leading-4 text-text-secondary" title={info?.sub}>
                    {info ? info.sub : `${NEEDS_YOU_SUB[level]}, most pressing first`}
                  </p>
                </div>
                <span className="text-[22px] leading-7 tabular-nums text-text-primary">{list.length}</span>
              </div>

              <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                {list.length === 0 ? (
                  <p className="px-4 py-8 text-center text-[13px] leading-5 text-text-secondary">
                    {info ? info.empty : 'Nothing needs you. Drafts and payer answers land here when the agent needs your call.'}
                  </p>
                ) : (
                  <ul className="flex flex-col divide-y divide-outline">
                    {list.map((entry) => (
                      <Row key={entry.id} entry={entry} selected={entry.id === selected?.id} onSelect={select} />
                    ))}
                  </ul>
                )}

                {all && queue.atRisk.length > 0 && (
                  <>
                    <SubHeading
                      title="Dates at risk"
                      count={queue.atRisk.length}
                      note="Not your move yet, but a visit or a deadline is close. A nudge may help."
                    />
                    <ul className="flex flex-col divide-y divide-outline border-t border-outline">
                      {queue.atRisk.map((entry) => (
                        <Row key={entry.id} entry={entry} selected={entry.id === selected?.id} onSelect={select} />
                      ))}
                    </ul>
                  </>
                )}

                {all && queue.notices.length > 0 && (
                  <div ref={noticed}>
                    <SubHeading
                      title="Noticed by the agent"
                      count={queue.notices.length}
                      note={`${plural(queue.notices.length, 'pattern')} across requests, each with a way to act on it.`}
                    />
                    <ul className="flex flex-col divide-y divide-outline border-t border-outline">
                      {queue.notices.map((alert) => (
                        <Notice key={alert.id} alert={alert} onAction={onAct} />
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>

            {selected ? (
              <RequestPane
                key={selected.id}
                entry={selected}
                next={next}
                onNext={() => next && onViewChange({ ...view, step: 'needs', open: next.id, reveal: undefined })}
                onOpenRequest={onOpenRequest}
                onPin={() => {
                  if (view.open !== selected.id) select(selected.id);
                }}
              />
            ) : (
              <div data-tour="agent-case" className="flex min-w-0 flex-1 flex-col items-center justify-center gap-1 px-8 text-center">
                <p className="text-sm font-medium text-text-primary">{list.length > 0 ? 'Choose a request' : 'You are caught up'}</p>
                <p className="max-w-[360px] text-[13px] leading-5 text-text-secondary">
                  {list.length > 0
                    ? 'It opens here with what the agent is asking and the evidence for it.'
                    : 'Nothing is waiting on you. Use the filters above to see what the agent and the payers are working on.'}
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

const LAYOUTS: Array<{ id: QueueView['layout']; label: string; Icon: LucideIcon }> = [
  { id: 'list', label: 'List', Icon: Rows3 },
  { id: 'split', label: 'Split view', Icon: Columns2 },
];

/** The queue as a table whose rows open in place, or as a list with the request open beside it, as Agent 6's list offers. */
function LayoutSwitch({ layout, onChange }: { layout: QueueView['layout']; onChange: (layout: QueueView['layout']) => void }) {
  return (
    <div role="radiogroup" aria-label="Queue layout" className="inline-flex h-8 shrink-0 items-center rounded-full border border-outline p-0.5">
      {LAYOUTS.map(({ id, label, Icon }) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={layout === id}
          onClick={() => onChange(id)}
          className={`inline-flex h-[26px] items-center gap-1.5 rounded-full px-2.5 text-xs font-medium transition-colors ${
            layout === id ? 'bg-[#e7eafd] text-primary' : 'text-text-secondary hover:text-text-primary'
          }`}
        >
          <Icon className="h-3.5 w-3.5" strokeWidth={2} />
          {label}
        </button>
      ))}
    </div>
  );
}

/** What the tracker lends the queue table, as it does Agent 6's list: selection for its bulk actions, and its assignee picker. */
export interface TableTools {
  selectedIds: Set<string>;
  onToggleSelect: (recordId: string) => void;
  onSelectMany: (recordIds: string[], selected: boolean) => void;
  renderAssignee: (record: AuthRecord) => ReactNode;
}

const COLUMNS = 8;
const ICON_BUTTON = 'flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-fg-secondary transition-colors hover:bg-black/5';
/** Columns the table gives up when it is narrow, as Agent 6's does: they shrink to a hairline so the group rows still line up. */
const NARROW = {
  authorization: { cell: '@max-[980px]:w-px @max-[980px]:border-l-0 @max-[980px]:p-0', content: 'block @max-[980px]:hidden' },
  status: { cell: '@max-[800px]:w-px @max-[800px]:border-l-0 @max-[800px]:p-0', content: 'block @max-[800px]:hidden' },
};

/** The colour of a status in Agent 6.2's table, by what the status means. These are the dashboard's colours, as text. */
const STATUS_TEXT: Record<ReturnType<typeof chipOf>['tone'], string> = {
  primary: 'text-fg-accent',
  danger: 'text-ds-danger',
  working: 'text-ds-info-fg',
  waiting: 'text-ds-warning-fg',
  success: 'text-ds-success-fg',
  neutral: 'text-fg-secondary',
};

/**
 * Agent 6.2's patient cell. Agent 6.1 sets the name and a status like "Extension due" in the same blue, so
 * the two read as one. Here the name is plain dark text, so the only colour in the cell is the status, and
 * the colour says what the status means.
 */
function TintedPatientCell({ entry }: { entry: Entry }) {
  const chip = chipOf(entry);
  return (
    <span className="flex min-w-0 flex-col">
      <span className="truncate text-[13px] leading-[18px] text-fg-primary">{entry.record.patient.name}</span>
      <span className={`truncate text-xs font-medium leading-4 ${STATUS_TEXT[chip.tone]}`}>{chip.label}</span>
    </span>
  );
}

function TableRow({
  entry,
  open,
  tools,
  onToggle,
  children,
}: {
  entry: Entry;
  open: boolean;
  tools: TableTools;
  onToggle: (id: string) => void;
  children: ReactNode;
}) {
  // Agent 6.2 tells the name and the status apart the way its dashboard does.
  const tinted = hasSplitDashboard(usePrototypeVersion().version);
  const { record } = entry;
  const id = entry.id;
  const name = record.patient.name;
  const selected = tools.selectedIds.has(id);
  return (
    <>
      <tr
        data-tour={`agent-row-${id}`}
        onClick={() => onToggle(id)}
        className={`h-11 cursor-pointer border-b border-black/10 transition-colors ${
          open ? 'bg-[#f3f3f3]' : selected ? 'bg-primary/[0.06]' : 'bg-white hover:bg-[#fafafa]'
        }`}
      >
        <td className={`px-1 ${open ? 'shadow-[inset_4px_0_0_0_#b9c4fb]' : ''}`}>
          <button
            type="button"
            aria-label={`${open ? 'Collapse' : 'Expand'} ${name}`}
            aria-expanded={open}
            aria-controls={`request-${id}`}
            onClick={(event) => {
              event.stopPropagation();
              onToggle(id);
            }}
            className={ICON_BUTTON}
          >
            <ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} strokeWidth={2} />
          </button>
        </td>
        <td className="pl-3" onClick={(event) => event.stopPropagation()}>
          <input
            type="checkbox"
            aria-label={`Select ${name}`}
            checked={selected}
            onChange={() => tools.onToggleSelect(id)}
            className="block h-4 w-4 cursor-pointer accent-primary"
          />
        </td>
        <td className="px-2">
          {tinted ? <TintedPatientCell entry={entry} /> : <PatientCell row={entry} />}
        </td>
        <td className="truncate px-2 text-primary">{record.payer.name}</td>
        <td className="px-2">
          <OrderCell row={entry} />
        </td>
        <td className={`px-2 ${NARROW.status.cell}`}>
          <span className={NARROW.status.content}>
            <StatusCell record={record} />
          </span>
        </td>
        <td className={`px-2 ${NARROW.authorization.cell}`}>
          <span className={NARROW.authorization.content}>
            <AuthorizationCell record={record} />
          </span>
        </td>
        <td className="px-2" onClick={(event) => event.stopPropagation()}>
          {tools.renderAssignee(record)}
        </td>
      </tr>
      {open && (
        <tr id={`request-${id}`} className="border-b border-black/10">
          <td colSpan={COLUMNS} className="bg-[#fafafa] p-0">
            {children}
          </td>
        </tr>
      )}
    </>
  );
}

interface Group {
  id: 'list' | 'at-risk';
  label: string;
  tone: GroupTone;
  sub: string;
  entries: Entry[];
}

/** The queue as Agent 6's list draws it: a table of requests in groups, where a row opens in place to be worked. */
function QueueTable({
  queue,
  view,
  tools,
  onViewChange,
  onOpenRequest,
  onAct,
}: {
  queue: Queue;
  view: QueueView;
  tools: TableTools;
  onViewChange: (view: QueueView) => void;
  onOpenRequest: (recordId: string) => void;
  onAct: (action: AlertAction) => void;
}) {
  const { level } = useAgent();
  const [query, setQuery] = useState('');
  const [closed, setClosed] = useState<Set<Group['id']>>(new Set());
  // Agent 6.2 opens a row the way Agent 6 does: what the agent did on the left, each way forward as its own card on the right.
  const agent6Rows = hasSplitDashboard(usePrototypeVersion().version);
  const [reviewed, setReviewed] = useState<Set<string>>(new Set());
  const list = entriesFor(queue, view.step);
  const all = view.step === 'needs';
  const info = all ? null : stepInfo(view.step as Exclude<StepId, 'needs'>);
  const chosen = view.open ? (queue.entries.find((entry) => entry.id === view.open) ?? null) : null;
  const atRisk = all ? queue.atRisk : [];
  const next = nextAfter(queue.needs, chosen?.id ?? null);

  // A request that is acted on can move to another step, such as with the payer once it is approved. It stays
  // where it was until it is closed, so the row being worked doesn't vanish from under the reader.
  const [anchor, setAnchor] = useState<{ id: string; index: number } | null>(null);
  const listed = !chosen || list.includes(chosen) || atRisk.includes(chosen);
  const at = chosen && anchor?.id === chosen.id ? Math.min(anchor.index, list.length) : 0;
  const rows = listed || !chosen ? list : [...list.slice(0, at), chosen, ...list.slice(at)];
  // The open request stays listed whatever the search says, so typing never closes what is being read.
  const shown = (entries: Entry[]) => entries.filter((entry) => entry.id === chosen?.id || matches(entry, query));

  const groups: Group[] = [
    {
      id: 'list',
      label: info ? info.title : 'Needs your decision',
      tone: all || info?.owner === 'you' ? 'blue' : view.step === 'build' ? 'violet' : view.step === 'approved' ? 'green' : 'amber',
      sub: info ? info.sub : `${NEEDS_YOU_SUB[level]}, most pressing first`,
      entries: shown(rows),
    },
    ...(atRisk.length > 0
      ? [{ id: 'at-risk' as const, label: 'Dates at risk', tone: 'amber' as const, sub: 'Not your move yet, but a visit or a deadline is close', entries: shown(atRisk) }]
      : []),
  ];
  const searching = query.trim() !== '';
  const ids = groups.flatMap((group) => group.entries.map((entry) => entry.id));
  const picked = ids.filter((id) => tools.selectedIds.has(id)).length;
  const everything = ids.length > 0 && picked === ids.length;

  const toggle = (id: string) => {
    setAnchor({ id, index: Math.max(0, list.findIndex((entry) => entry.id === id)) });
    onViewChange({ ...view, open: view.open === id ? null : id, reveal: undefined });
  };
  const toggleGroup = (id: Group['id']) =>
    setClosed((before) => {
      const after = new Set(before);
      if (after.has(id)) after.delete(id);
      else after.add(id);
      return after;
    });

  const noticed = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (view.reveal === 'notices') noticed.current?.scrollIntoView({ block: 'start' });
  }, [view.reveal]);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3">
      <section aria-label={info ? info.title : 'Needs your decision'} className="rounded-[14px] border border-black/10 bg-white pt-1">
        <div className="flex min-h-12 flex-wrap items-center justify-between gap-2 px-3 py-2">
          <p className="text-[13px] text-fg-secondary">
            <b className="font-medium text-fg-primary">{list.length}</b> {list.length === 1 ? 'request' : 'requests'}
            {atRisk.length > 0 && (
              <>
                {' '}
                and <b className="font-medium text-fg-primary">{atRisk.length}</b> with a date at risk
              </>
            )}
          </p>
          <label className="flex h-7 w-60 items-center gap-2 rounded-md bg-black/5 px-2 focus-within:ring-1 focus-within:ring-primary">
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              aria-label="Search the queue"
              placeholder="Search"
              className="min-w-0 flex-1 bg-transparent text-[13px] text-fg-primary outline-none placeholder:text-fg-tertiary"
            />
            {query ? (
              <button type="button" onClick={() => setQuery('')} aria-label="Clear search" className="text-fg-secondary">
                <X className="h-4 w-4" strokeWidth={1.75} />
              </button>
            ) : (
              <Search className="h-4 w-4 shrink-0 text-fg-secondary" strokeWidth={1.75} />
            )}
          </label>
        </div>

        <div className="mx-3 mb-3 overflow-hidden rounded-lg border border-black/10 bg-white">
          {/* A container, so the columns and an open request's panel can answer to the room the table has. */}
          <div className="@container overflow-x-auto">
            <table className="w-full min-w-[680px] table-fixed border-collapse text-[13px] text-fg-secondary">
              <thead>
                <tr className="h-7 border-b border-black/10 bg-[#f5f5f5] text-left text-fg-primary">
                  <th className="w-9" />
                  <th className="w-9 pl-3">
                    <input
                      type="checkbox"
                      aria-label="Select all"
                      checked={everything}
                      ref={(input) => {
                        if (input) input.indeterminate = picked > 0 && !everything;
                      }}
                      onChange={() => tools.onSelectMany(ids, !everything)}
                      className="block h-4 w-4 cursor-pointer accent-primary"
                    />
                  </th>
                  <th className="w-[170px] border-l border-black/10 px-2 font-normal">Patient</th>
                  <th className="w-[150px] border-l border-black/10 px-2 font-normal">Payer</th>
                  <th className="truncate border-l border-black/10 px-2 font-normal">Utilization/Orders</th>
                  <th className={`w-[120px] border-l border-black/10 px-2 font-normal ${NARROW.status.cell}`}>
                    <span className={NARROW.status.content}>Status</span>
                  </th>
                  <th className={`w-[180px] border-l border-black/10 px-2 font-normal ${NARROW.authorization.cell}`}>
                    <span className={NARROW.authorization.content}>Authorization</span>
                  </th>
                  <th className="w-20 border-l border-black/10 px-2 text-center font-normal">Assignee</th>
                </tr>
              </thead>
              <tbody className="[&>tr:last-child]:border-b-0 [&>tr:last-child>td]:border-b-0">
                {groups.map((group) => {
                  const empty = group.entries.length === 0;
                  const open = !empty && (!closed.has(group.id) || searching);
                  return (
                    <Fragment key={group.id}>
                      <tr
                        data-tour={group.id === 'list' ? 'agent-card-needs-you' : undefined}
                        onClick={empty ? undefined : () => toggleGroup(group.id)}
                        className={empty ? '' : 'cursor-pointer'}
                      >
                        <td colSpan={COLUMNS} className="h-[41px] border-b border-black/10 bg-[#fafafa] px-2">
                          <div className={`flex items-center gap-2.5 ${empty ? 'opacity-55' : ''}`}>
                            <button
                              type="button"
                              disabled={empty}
                              aria-label={`${open ? 'Collapse' : 'Expand'} ${group.label}`}
                              aria-expanded={open}
                              onClick={(event) => {
                                event.stopPropagation();
                                toggleGroup(group.id);
                              }}
                              className={`${ICON_BUTTON} disabled:hover:bg-transparent`}
                            >
                              <ChevronRight className={`h-4 w-4 transition-transform ${open ? 'rotate-90' : ''}`} strokeWidth={2} />
                            </button>
                            <GroupPill tone={group.tone} label={group.label} />
                            <span className="shrink-0 text-xs text-fg-secondary">
                              <b className="font-medium text-fg-primary">{group.entries.length}</b>{' '}
                              {group.entries.length === 1 ? 'authorization' : 'authorizations'}
                            </span>
                            <span className="min-w-0 truncate text-xs text-fg-tertiary">{group.sub}</span>
                          </div>
                        </td>
                      </tr>
                      {open &&
                        group.entries.map((entry) => (
                          <TableRow key={entry.id} entry={entry} open={entry.id === chosen?.id} tools={tools} onToggle={toggle}>
                            {agent6Rows ? (
                              <RowPanel
                                row={entry}
                                reviewed={reviewed.has(reviewKey(entry.agentCase))}
                                onReviewed={() => setReviewed((before) => new Set(before).add(reviewKey(entry.agentCase)))}
                                onOpenRequest={() => onOpenRequest(entry.id)}
                              />
                            ) : (
                              <RequestPane
                                entry={entry}
                                inline
                                next={next}
                                onNext={() => next && onViewChange({ ...view, step: 'needs', open: next.id, reveal: undefined })}
                                onOpenRequest={onOpenRequest}
                                onPin={() => {}}
                              />
                            )}
                          </TableRow>
                        ))}
                      {group.id === 'list' && empty && !searching && (
                        <tr>
                          <td colSpan={COLUMNS} className="h-11 border-b border-black/10 px-4 text-center text-fg-tertiary">
                            {info ? info.empty : 'Nothing needs you. Drafts and payer answers land here when the agent needs your call.'}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
                {searching && ids.length === 0 && (
                  <tr>
                    <td colSpan={COLUMNS} className="h-11 px-4 text-center text-fg-tertiary">
                      No authorizations match “{query.trim()}”.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {all && queue.notices.length > 0 && (
        <div ref={noticed} className="mt-3 overflow-hidden rounded-[14px] border border-black/10 bg-white">
          <div className="px-4 pb-1.5 pt-3">
            <p className="flex items-baseline gap-1.5 text-xs font-medium uppercase tracking-wide text-text-secondary">
              Noticed by the agent
              <span className="tabular-nums">{queue.notices.length}</span>
            </p>
            <p className="text-xs leading-4 text-text-secondary">{`${plural(queue.notices.length, 'pattern')} across requests, each with a way to act on it.`}</p>
          </div>
          <ul className="flex flex-col divide-y divide-outline border-t border-outline">
            {queue.notices.map((alert) => (
              <Notice key={alert.id} alert={alert} onAction={onAct} />
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Agent 6.2's dashboards, by the name the sidebar's picker gives each. V1 splits the day into sent and new. */
const DASHBOARDS_62: Record<DashboardVersion, typeof Overview> = { V1: SplitOverview, V2: SplitOverviewV2 };

export default function QueueHome({
  records,
  view,
  onViewChange,
  onOpenRequest,
  onOpenTable,
  ...tools
}: TableTools & {
  /** Authorizations on the tracker. The agent's requests for these are what the dashboard counts and the queue lists. */
  records: AuthRecord[];
  view: QueueView;
  onViewChange: (view: QueueView) => void;
  /** Opens a request's own page. */
  onOpenRequest: (recordId: string) => void;
  onOpenTable: () => void;
}) {
  const { on, level, levels, actions } = useAgent();
  const say = useVoice();
  // The eviCore sign-in and the fax inbox start out working, and fail once the prototype has been open a while.
  const [clock, setClock] = useState(0);
  useEffect(() => {
    const wait = connectionsBreakIn();
    if (wait === 0 || wait === Infinity) return;
    const timer = window.setTimeout(() => setClock((before) => before + 1), wait + 50);
    return () => window.clearTimeout(timer);
  }, []);
  const queue = useQueue(records, clock);
  const [logOpen, setLogOpen] = useState(false);
  const dashboard = view.screen === 'dashboard';
  const { version, dashboard: dashboardVersion } = usePrototypeVersion();
  // Agent 6.2 keeps everything of 6.1's but the dashboard, and has more than one dashboard to choose from.
  const Home = hasSplitDashboard(version) ? DASHBOARDS_62[dashboardVersion] : Overview;

  /** Opens a request in the queue, on the view of the queue that lists it. */
  const openInQueue = (id: string) => {
    const entry = queue.entries.find((candidate) => candidate.id === id);
    // What waits on the authorizer, and a date at risk, are both in the queue's first view. Anything else is on its own step.
    const own: StepId = !entry || entry.section === 'needs' || queue.atRisk.includes(entry) ? 'needs' : entry.step;
    const listed = !dashboard && entriesFor(queue, view.step).some((candidate) => candidate.id === id);
    onViewChange({ ...view, screen: 'queue', step: listed ? view.step : own, open: id, reveal: undefined });
  };
  const act = (action: AlertAction) => {
    if (action.kind === 'record') openInQueue(action.recordId);
    else if (action.kind === 'setup') actions.openSetup(action.step, action.agent);
    else onViewChange({ ...view, screen: 'queue', step: stepForStages(action.stages), open: null, reveal: undefined });
  };

  return (
    <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-lg border border-outline bg-[#fafbfe]">
      <header className="flex shrink-0 flex-wrap items-center gap-2.5 border-b border-outline bg-white px-4 py-2.5">
        <AgentViewSwitch
          view={dashboard ? 'agents' : 'second'}
          home={DASHBOARD_TAB}
          second={{ ...QUEUE_TAB, onSelect: () => onViewChange({ ...view, screen: 'queue', reveal: undefined }) }}
          onChange={(nextView) => (nextView === 'table' ? onOpenTable() : onViewChange({ ...view, screen: 'dashboard', reveal: undefined }))}
        />
        <span className="flex-1" />
        {on && (
          <>
            <button type="button" onClick={() => setLogOpen(true)} className={`${TEXT_BUTTON} inline-flex items-center gap-1`}>
              <History className="h-3.5 w-3.5" strokeWidth={2} />
              Activity log
            </button>
            <button
              type="button"
              onClick={() => {
                // The tour starts on the dashboard, which is where its first request is always in view.
                onViewChange({ ...INITIAL_QUEUE_VIEW, layout: view.layout });
                actions.startTutorial();
              }}
              className={TEXT_BUTTON}
            >
              Replay tutorial
            </button>
            {levels && (
              <button
                type="button"
                data-tour="agent-level"
                onClick={() => actions.openSetup(LEVEL_STEP)}
                title="Change the agent level"
                className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-[#e7eafd] px-3 text-[13px] font-medium text-primary transition-colors hover:bg-[#dbe0fc]"
              >
                Level {level}
                <span className="font-normal text-[#1d2a6b]">· {levelName(level)}</span>
              </button>
            )}
            <button type="button" onClick={() => actions.openSetup(0)} className={SECONDARY_BUTTON}>
              Agent settings
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent(OPEN_CREATE_AUTH_EVENT))}
          className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-primary px-3.5 text-sm font-medium text-white transition-colors hover:bg-primary-hover"
        >
          <Plus className="h-3.5 w-3.5" />
          Create Authorization
        </button>
      </header>

      {!on ? (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <Welcome />
        </div>
      ) : (
        <>
          {queue.connections.length > 0 && (
            <div role="alert" className="flex shrink-0 flex-wrap items-center gap-x-6 gap-y-1.5 border-b border-[#f3c5c2] bg-[#fde8e7] px-4 py-2 text-[13px] leading-5 text-[#5c1512]">
              {queue.connections.map((alert) => (
                <div key={alert.id} className="flex min-w-[360px] flex-1 items-center gap-2.5">
                  <CircleAlert className="h-4 w-4 shrink-0 text-[#b3261e]" strokeWidth={2} />
                  <p className="min-w-0 flex-1 font-medium">{say(alert.headline)}</p>
                  <button
                    type="button"
                    onClick={() => act(alert.fix.action)}
                    className="inline-flex h-7 shrink-0 items-center rounded-full border border-[#b3261e]/40 bg-white px-3 text-[13px] font-medium text-[#b3261e] transition-colors hover:bg-[#fff5f4]"
                  >
                    {alert.fix.label}
                  </button>
                </div>
              ))}
            </div>
          )}

          {dashboard ? (
            <Home
              queue={queue}
              onOpen={openInQueue}
              onStep={(step) => onViewChange({ ...view, screen: 'queue', step, open: null, reveal: undefined })}
              onNotices={() => onViewChange({ ...view, screen: 'queue', step: 'needs', open: null, reveal: 'notices' })}
            />
          ) : (
            <QueueScreen queue={queue}
              tools={tools} view={view} onViewChange={onViewChange} onOpenRequest={onOpenRequest} onAct={act} />
          )}

          {logOpen && (
            <ActivityDrawer
              queue={queue}
              onOpen={(recordId) => {
                openInQueue(recordId);
                setLogOpen(false);
              }}
              onClose={() => setLogOpen(false)}
            />
          )}
        </>
      )}
    </div>
  );
}
