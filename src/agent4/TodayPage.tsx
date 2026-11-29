import { useEffect, useMemo, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  ExternalLink,
  Eye,
  Hand,
  Lightbulb,
  Plus,
  Sun,
  type LucideIcon,
} from 'lucide-react';
import type { AuthRecord } from '../types';
import { OPEN_CREATE_AUTH_EVENT } from '../components/CreateAuthDrawer';
import AgentCharacter from '../agent/AgentCharacter';
import { useAgent } from '../agent/agentStore';
import { LEVEL_STEP, formatWhen, levelName } from '../agent/scripts';
import type { AgentLevel } from '../agent/types';
import { AgentMark } from '../agent/ui';
import { AgentViewSwitch } from '../agent3/AgentDashboard';
import { ACTOR_LABEL, buildFeed, patientList } from '../agent3/model';
import QueryContainer from '../agent3/QueryContainer';
import { CURRENT_USER } from '../tasks';
import { TRACK_GROUPS, attentionItems, digest, type AttentionItem } from './attention';
import Brief from './Brief';
import { DoneTick, DueChip, KindIcon } from './parts';
import { bookedVisits } from './schedule';
import { LINK_BUTTON, PRIMARY_BUTTON, SECONDARY_BUTTON, SMALL_BUTTON } from './styles';
import { TODAY_HOME, countRows, markDone, nextOpen, openRows, rowsFor, type Counts, type Row, type TodayView } from './view';

function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

function greeting(): string {
  const hour = new Date().getHours();
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
}

function userName(): string {
  return CURRENT_USER.split(' ')[0];
}

/** How the day stands, in two sentences. */
function dayLine(counts: Counts): { lead: string; rest: string } {
  const open = counts.now + counts.soon;
  const lead =
    counts.now > 0
      ? `${plural(counts.now, 'authorization')} ${counts.now === 1 ? 'needs' : 'need'} you today${
          counts.soon > 0 ? `, and ${counts.soon} more ${counts.soon === 1 ? 'is' : 'are'} coming up` : ''
        }.`
      : counts.soon > 0
        ? `Nothing needs you right now. ${counts.soon} ${counts.soon === 1 ? 'is' : 'are'} coming up.`
        : "You're all caught up.";
  const dealt = counts.done > 0 ? ` You've dealt with ${counts.done} so far.` : '';
  const others =
    counts.track === 0
      ? ''
      : open > 0 || counts.done > 0
        ? ` The agents are handling the other ${counts.track}.`
        : ` The agents are handling all ${counts.track} open authorizations, and will bring you anything that needs a decision.`;
  return { lead, rest: `${dealt}${others}` };
}

const SELECTED_BAR = 'absolute inset-y-0 left-0 w-[3px] bg-primary';

/** Keeps the open item's row in view when it is opened from somewhere other than the list. */
function useInView(selected: boolean) {
  const row = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (selected) row.current?.scrollIntoView({ block: 'nearest' });
  }, [selected]);
  return row;
}

/** One authorization that needs the authorizer: who, why, and by when. */
function AttentionRow({ row, selected, onSelect }: { row: Row; selected: boolean; onSelect: () => void }) {
  const { item, checked } = row;
  const button = useInView(selected);
  return (
    <li>
      <button
        ref={button}
        type="button"
        data-tour={`agent-row-${item.id}`}
        aria-current={selected ? 'true' : undefined}
        onClick={onSelect}
        className={`relative flex w-full items-start gap-3 px-4 py-2.5 text-left transition-colors ${
          selected ? 'bg-[#eef1fe]' : 'hover:bg-[#f6f7ff]'
        }`}
      >
        {selected && <span className={SELECTED_BAR} />}
        {checked ? <DoneTick /> : <KindIcon item={item} />}
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-center gap-2">
            <span
              className={`min-w-0 flex-1 truncate text-sm font-medium ${checked ? 'text-text-secondary' : 'text-text-primary'}`}
            >
              {item.facts.patient}
            </span>
            {!checked && item.due && <DueChip due={item.due} />}
          </span>
          {checked ? (
            <span className="truncate text-[13px] leading-5 text-text-secondary">Done · {item.status}</span>
          ) : (
            <span className="line-clamp-2 text-[13px] leading-5 text-text-primary">{item.headline}</span>
          )}
          <span className="truncate text-xs leading-4 text-text-secondary">
            {item.facts.service} · {item.facts.payer}
          </span>
        </span>
      </button>
    </li>
  );
}

/** One authorization the agents have in hand: who, and where it stands. */
function TrackRow({ item, selected, onSelect }: { item: AttentionItem; selected: boolean; onSelect: () => void }) {
  const button = useInView(selected);
  return (
    <li>
      <button
        ref={button}
        type="button"
        aria-current={selected ? 'true' : undefined}
        onClick={onSelect}
        className={`relative flex w-full items-center gap-2.5 px-4 py-1.5 text-left transition-colors ${
          selected ? 'bg-[#eef1fe]' : 'hover:bg-[#f6f7ff]'
        }`}
      >
        {selected && <span className={SELECTED_BAR} />}
        <KindIcon item={item} size={22} />
        <span className="min-w-0 flex-1 truncate text-[13px] font-medium leading-5 text-text-primary">
          {item.facts.patient}
        </span>
        <span className="max-w-[58%] shrink-0 truncate text-xs leading-5 text-text-secondary">{item.status}</span>
      </button>
    </li>
  );
}

function SectionHeading({ title, count, note }: { title: string; count: number; note?: string }) {
  return (
    <div className="flex items-baseline gap-2 px-4 pb-1.5 pt-4">
      <h2 className="text-xs font-semibold uppercase tracking-wide text-text-primary">{title}</h2>
      <span className="text-xs tabular-nums text-text-secondary">{count}</span>
      {note && <span className="ml-auto truncate text-xs text-text-secondary">{note}</span>}
    </div>
  );
}

function doneNote(rows: Row[], fallback: string): string {
  const done = rows.filter((row) => row.checked).length;
  return done > 0 ? `${done} done` : fallback;
}

/** The left column: what needs the authorizer now, what is coming up, and what the agents have in hand. */
function AttentionList({
  rows,
  counts,
  view,
  ended,
  onSelect,
  onToggleTrack,
  onOpenTable,
}: {
  rows: Row[];
  counts: Counts;
  view: TodayView;
  /** Expired authorizations with nothing booked, which the agents leave alone. */
  ended: number;
  onSelect: (id: string | null) => void;
  onToggleTrack: () => void;
  onOpenTable: () => void;
}) {
  const { lead, rest } = dayLine(counts);
  const now = rows.filter((row) => row.section === 'now');
  const soon = rows.filter((row) => row.section === 'soon');
  const track = rows.filter((row) => row.section === 'track');
  // Live work shows even while the rest is folded away, and so does the row that is open on the right.
  const working = track.filter(
    (row) => row.item.group === 'working' || (!view.trackOpen && row.item.id === view.selected),
  );
  const groups = TRACK_GROUPS.filter((group) => group.id !== 'working')
    .map((group) => ({ ...group, rows: track.filter((row) => row.item.group === group.id) }))
    .filter((group) => group.rows.length > 0);
  const Chevron = view.trackOpen ? ChevronDown : ChevronRight;
  const summary = [
    `${counts.now} need you`,
    `${counts.soon} coming up`,
    counts.done > 0 ? `${counts.done} done` : '',
    `${counts.track} on track`,
  ].filter(Boolean);

  return (
    <nav aria-label="Authorizations by what they need" className="flex min-h-0 flex-1 flex-col overflow-y-auto pb-4">
      {/* With no room for the summary beside the list, the list opens with its first lines. */}
      <div className="flex shrink-0 flex-col gap-0.5 border-b border-outline px-4 py-3 @min-[1040px]:hidden">
        <p className="text-sm font-medium text-text-primary">
          {greeting()}, {userName()}.
        </p>
        <p className="text-[13px] leading-5 text-text-secondary">
          {lead}
          {rest}
        </p>
      </div>
      <button
        type="button"
        aria-current={view.selected === null ? 'true' : undefined}
        onClick={() => onSelect(null)}
        className={`relative hidden shrink-0 items-center gap-3 border-b border-outline px-4 py-3 text-left transition-colors @min-[1040px]:flex ${
          view.selected === null ? 'bg-[#eef1fe]' : 'hover:bg-[#f6f7ff]'
        }`}
      >
        {view.selected === null && <span className={SELECTED_BAR} />}
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#e7eafd] text-primary">
          <Sun className="h-4 w-4" strokeWidth={1.75} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-sm font-medium text-text-primary">Today's summary</span>
          <span className="truncate text-xs text-text-secondary">{summary.join(' · ')}</span>
        </span>
      </button>

      <section data-tour="agent-card-needs-you" aria-label="Needs you now">
        <SectionHeading title="Needs you now" count={counts.now} note={doneNote(now, '')} />
        {now.length === 0 ? (
          <p className="px-4 py-2 text-[13px] leading-5 text-text-secondary">
            Nothing needs you right now. Drafts, payer answers, and anything at risk land here.
          </p>
        ) : (
          <ul className="flex flex-col">
            {now.map((row) => (
              <AttentionRow
                key={row.item.id}
                row={row}
                selected={view.selected === row.item.id}
                onSelect={() => onSelect(row.item.id)}
              />
            ))}
          </ul>
        )}
      </section>

      {soon.length > 0 && (
        <section aria-label="Coming up">
          <SectionHeading title="Coming up" count={counts.soon} note={doneNote(soon, 'Can wait a day or two')} />
          <ul className="flex flex-col">
            {soon.map((row) => (
              <AttentionRow
                key={row.item.id}
                row={row}
                selected={view.selected === row.item.id}
                onSelect={() => onSelect(row.item.id)}
              />
            ))}
          </ul>
        </section>
      )}

      <section aria-label="On track">
        <button
          type="button"
          aria-expanded={view.trackOpen}
          onClick={onToggleTrack}
          className="flex w-full items-baseline gap-2 px-4 pb-1.5 pt-4 text-left"
        >
          <span className="text-xs font-semibold uppercase tracking-wide text-text-primary">On track</span>
          <span className="text-xs tabular-nums text-text-secondary">{track.length}</span>
          <span className="ml-auto flex items-center gap-1 self-center text-xs font-medium text-primary">
            {view.trackOpen ? 'Hide' : 'Show all'}
            <Chevron className="h-3.5 w-3.5" strokeWidth={2} />
          </span>
        </button>

        {working.length > 0 && (
          <ul className="flex flex-col">
            {working.map((row) => (
              <TrackRow
                key={row.item.id}
                item={row.item}
                selected={view.selected === row.item.id}
                onSelect={() => onSelect(row.item.id)}
              />
            ))}
          </ul>
        )}

        {view.trackOpen ? (
          groups.map((group) => (
            <div key={group.id} className="flex flex-col">
              <p className="px-4 pb-1 pt-2.5 text-xs text-text-secondary">
                {group.label} · {group.rows.length}
              </p>
              <ul className="flex flex-col">
                {group.rows.map((row) => (
                  <TrackRow
                    key={row.item.id}
                    item={row.item}
                    selected={view.selected === row.item.id}
                    onSelect={() => onSelect(row.item.id)}
                  />
                ))}
              </ul>
            </div>
          ))
        ) : (
          <p className="px-4 pt-1 text-[13px] leading-5 text-text-secondary">
            {groups.length === 0
              ? working.length === 0
                ? 'Nothing else is open.'
                : ''
              : `${groups.map((group) => `${group.rows.length} ${group.label.toLowerCase()}`).join(', ')}. The agents bring one up here if it starts to need you.`}
          </p>
        )}
      </section>

      {ended > 0 && (
        <p className="mt-4 border-t border-outline px-4 pt-3 text-xs leading-[18px] text-text-secondary">
          {plural(ended, 'expired authorization')} with nothing booked {ended === 1 ? "isn't" : "aren't"} listed here.{' '}
          <button type="button" onClick={onOpenTable} className="font-medium text-primary hover:underline">
            See all authorizations
          </button>
        </p>
      )}
    </nav>
  );
}

const LEVEL_LINE: Record<AgentLevel, string> = {
  1: 'The agents draft, check, and read. You submit each request, and nothing is written to the tracker until you confirm it.',
  2: 'Nothing goes to a payer or a patient until you approve it. The agents record answers and finish the steps that need no judgment.',
  3: 'The agents submit complete requests and text patients by themselves. Anything with a gap or a judgment call still comes to you.',
};

function Card({ children, accent = false, className = '' }: { children: ReactNode; accent?: boolean; className?: string }) {
  return (
    <section
      className={`rounded-[10px] border bg-white shadow-[0px_4px_10px_0px_rgba(0,0,0,0.06)] ${
        accent ? 'border-primary/35' : 'border-outline'
      } ${className}`}
    >
      {children}
    </section>
  );
}

const CARD_LABEL = 'text-xs font-medium uppercase tracking-wide text-text-secondary';

const FEED_PAGE = 6;

/** The page before anything is opened: how the day looks, where to start, and what the agents did. */
function Briefing({
  rows,
  items,
  counts,
  onSelect,
}: {
  rows: Row[];
  items: AttentionItem[];
  counts: Counts;
  onSelect: (id: string) => void;
}) {
  const { state, level, levels, actions } = useAgent();
  const [limit, setLimit] = useState(FEED_PAGE);
  const first = openRows(rows)[0]?.item;
  // A visit stays uncovered until the payer says yes, whoever is chasing it, so every item counts here.
  const atRisk = rows.filter((row) => row.item.uncovered.visits > 0);
  const visits = atRisk.reduce((sum, row) => sum + row.item.uncovered.visits, 0);
  const inHand = atRisk.filter((row) => row.section === 'track' || row.checked).length;
  const lines = digest(items, state);
  const feed = useMemo(() => buildFeed(items.map((item) => item.agentCase)), [items]);
  const date = new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
  const { lead, rest } = dayLine(counts);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-[1040px] flex-col gap-5 px-6 pb-8 pt-6">
        <div className="flex flex-col gap-1">
          <p className={CARD_LABEL}>{date}</p>
          <h1 className="text-[22px] font-medium leading-8 text-text-primary">
            {greeting()}, {userName()}.
          </h1>
          <p className="text-[15px] leading-6 text-text-primary">
            {lead}
            <span className="text-text-secondary">{rest}</span>
          </p>
        </div>

        {first ? (
          <Card accent>
            <button
              type="button"
              onClick={() => onSelect(first.id)}
              className="group flex w-full items-center gap-3 rounded-[10px] px-4 py-3.5 text-left transition-colors hover:bg-[#f6f7ff]"
            >
              <KindIcon item={first} size={36} />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-xs font-medium uppercase tracking-wide text-primary">
                  {counts.done > 0 ? 'Next up' : 'Start here'}
                </span>
                <span className="flex items-center gap-2">
                  <span className="truncate text-[15px] font-medium text-text-primary">{first.facts.patient}</span>
                  {first.due && <DueChip due={first.due} />}
                </span>
                <span className="text-[13px] leading-5 text-text-primary">{first.headline}</span>
              </span>
              <span className={`${PRIMARY_BUTTON} group-hover:bg-primary-hover`}>
                Open
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
              </span>
            </button>
          </Card>
        ) : (
          <Card>
            <div className="flex items-center gap-3 px-4 py-3.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#e3f4e4] text-[#256b2a]">
                <CircleCheck className="h-5 w-5" strokeWidth={1.75} />
              </span>
              <p className="text-sm leading-5 text-text-primary">
                Nothing is waiting on you. New drafts, payer answers, and anything at risk will show up on the left.
              </p>
            </div>
          </Card>
        )}

        <div className="grid grid-cols-1 gap-4 @min-[1180px]:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <Card className="flex flex-col gap-1 px-4 py-3.5">
            <p className={CARD_LABEL}>What is at risk</p>
            {visits > 0 ? (
              <>
                <p className="flex items-baseline gap-2">
                  <span className="text-[32px] leading-10 tabular-nums text-text-primary">{visits}</span>
                  <span className="text-sm font-medium text-text-primary">
                    booked {visits === 1 ? "visit isn't" : "visits aren't"} covered yet
                  </span>
                </p>
                <p className="text-[13px] leading-5 text-text-secondary">
                  Across 
                  {plural(atRisk.length, 'patient')}: {atRisk.map((row) => row.item.facts.first).join(', ')}.
                  {inHand > 0 &&
                    ` The agents are already working on ${
                      inHand < atRisk.length ? `${inHand} of them` : inHand === 1 ? 'it' : 'all of them'
                    }.`}
                </p>
              </>
            ) : (
              <p className="pt-1 text-sm leading-5 text-text-primary">Every visit on the schedule is covered by an approval.</p>
            )}
          </Card>

          <Card className="flex flex-col gap-2 px-4 py-3.5">
            <p className={`flex items-center gap-2 ${CARD_LABEL}`}>
              <AgentMark size={16} />
              What the agents noticed and did
            </p>
            {lines.length === 0 ? (
              <p className="text-[13px] leading-5 text-text-secondary">Nothing to report yet.</p>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {lines.map((line) => (
                  <li key={line} className="flex items-start gap-2 text-[13px] leading-5 text-text-primary">
                    <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                    {line}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <Card className="flex flex-col px-4 py-3.5">
          <p className={CARD_LABEL}>Latest activity</p>
          {feed.length === 0 ? (
            <p className="pt-2 text-[13px] leading-5 text-text-secondary">Nothing logged yet.</p>
          ) : (
            <ol className="flex flex-col divide-y divide-outline">
              {feed.slice(0, limit).map((entry) => {
                const only = entry.cases.length === 1 ? entry.cases[0] : null;
                return (
                  <li key={entry.id} className="flex items-start gap-2.5 py-2">
                    <span
                      className={`mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full ${
                        entry.actor === 'you' ? 'bg-text-primary' : entry.actor === 'others' ? 'bg-[#d99a00]' : 'bg-primary'
                      }`}
                    />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-[13px] leading-5 text-text-primary">
                        {entry.text}
                        {entry.sourceId && (
                          <button
                            type="button"
                            onClick={() => actions.openSource(entry.sourceId!)}
                            className="ml-1.5 text-xs font-medium text-primary hover:underline"
                          >
                            View source
                          </button>
                        )}
                      </span>
                      <span className="flex items-center gap-1.5 text-xs leading-4 text-text-secondary">
                        <span className="shrink-0 font-medium text-text-primary">{ACTOR_LABEL[entry.actor]}</span>
                        <span aria-hidden="true">·</span>
                        {only ? (
                          <button
                            type="button"
                            onClick={() => onSelect(only.recordId)}
                            className="min-w-0 truncate hover:text-primary hover:underline"
                          >
                            {only.snapshot.patientName}
                          </button>
                        ) : (
                          <span className="min-w-0 truncate">
                            {entry.cases.length} requests: {patientList(entry.cases)}
                          </span>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="shrink-0">{formatWhen(entry.at)}</span>
                      </span>
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
          {feed.length > limit && (
            <button type="button" onClick={() => setLimit((current) => current + FEED_PAGE)} className={`self-start pt-1 ${LINK_BUTTON}`}>
              Show more
            </button>
          )}
        </Card>

        {levels && (
          <p className="text-[13px] leading-5 text-text-secondary">
            <span className="font-medium text-text-primary">
              Level {level} · {levelName(level)}.
            </span>{' '}
            {LEVEL_LINE[level]}{' '}
            <button type="button" onClick={() => actions.openSetup(LEVEL_STEP)} className="font-medium text-primary hover:underline">
              Change
            </button>
          </p>
        )}
      </div>
    </div>
  );
}

const ROLES: Array<{ Icon: LucideIcon; title: string; text: string }> = [
  { Icon: Eye, title: 'They notice', text: 'Every authorization, payer reply, and booked visit is watched. You see the few that need you.' },
  { Icon: Lightbulb, title: 'They explain', text: 'What happened, what is at risk, and how sure they are, with the original one click away.' },
  { Icon: Hand, title: 'They act', text: 'They draft, submit, follow up, and route tasks once you say so. Anything consequential waits for you.' },
];

/** Shown until setup is finished, since the agents hold no requests before then. */
function Welcome() {
  const { actions } = useAgent();
  return (
    <div className="mx-auto flex min-h-full w-full max-w-[760px] flex-col items-center justify-center gap-5 px-6 py-10 text-center">
      <div className="flex items-end gap-8">
        <AgentCharacter variant="water" className="h-[132px] w-[102px]" />
        <AgentCharacter variant="flame" className="h-[132px] w-[102px]" />
      </div>
      <div className="flex flex-col gap-2">
        <h1 className="text-xl font-medium leading-7 text-text-primary">Start each day knowing what needs you</h1>
        <p className="text-sm leading-5 text-text-secondary">
          Your authorization agents work every request in the tracker. Connect your clinic inbox and payer portals to
          turn them on. It takes about a minute.
        </p>
      </div>
      <ul className="grid w-full grid-cols-1 gap-3 text-left @min-[720px]:grid-cols-3">
        {ROLES.map(({ Icon, title, text }) => (
          <li key={title} className="flex flex-col gap-1.5 rounded-[10px] border border-outline bg-white p-3.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#e7eafd] text-primary">
              <Icon className="h-4 w-4" strokeWidth={1.75} />
            </span>
            <span className="text-sm font-medium text-text-primary">{title}</span>
            <span className="text-[13px] leading-5 text-text-secondary">{text}</span>
          </li>
        ))}
      </ul>
      <div className="flex items-center gap-4 pt-1">
        <button type="button" onClick={() => actions.openSetup(0)} className={PRIMARY_BUTTON}>
          Set up
        </button>
        <button type="button" onClick={actions.startTutorial} className="text-[13px] font-medium text-primary hover:underline">
          Show me how it works
        </button>
      </div>
    </div>
  );
}

/** The Agent 4 main page: what needs the authorizer, why, and what to do about it, one item at a time. */
export default function TodayPage({
  records,
  view,
  onViewChange,
  onOpenTable,
  onOpenRecord,
}: {
  /** Authorizations on the tracker. The agents' requests for these are what the page ranks. */
  records: AuthRecord[];
  view: TodayView;
  onViewChange: Dispatch<SetStateAction<TodayView>>;
  onOpenTable: () => void;
  /** Opens the full request page, with the chart files, the agent's browser, and the chat. */
  onOpenRecord: (recordId: string) => void;
}) {
  const { on, level, levels, proactive, state, actions } = useAgent();
  const items = useMemo(() => attentionItems(records, state, level, proactive), [records, state, level, proactive]);
  const rows = useMemo(() => rowsFor(items, view.done), [items, view.done]);
  const counts = countRows(rows);
  const current = rows.find((row) => row.item.id === view.selected) ?? null;
  const next = nextOpen(rows, current?.item.id ?? null);
  const ended = useMemo(
    () =>
      records.filter((record) => record.status === 'Expired' && !state.cases[record.id] && bookedVisits(record).length === 0)
        .length,
    [records, state.cases],
  );

  const select = (id: string | null) => onViewChange((before) => ({ ...before, selected: id }));
  // Whether the item still waits on the authorizer, which decides how much the way onward is pressed.
  const waiting = !!current && current.section !== 'track' && !current.checked;

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-lg border border-outline bg-[#fafbfe]">
      <header className="flex shrink-0 flex-wrap items-center gap-2.5 border-b border-outline bg-white px-4 py-2.5">
        <AgentViewSwitch view="agents" home={TODAY_HOME} onChange={(to) => (to === 'table' ? onOpenTable() : select(null))} />
        <span className="flex-1" />
        {on && (
          <>
            {/* The first thing to go on a small window. It is also under Help in the sidebar. */}
            <button
              type="button"
              onClick={actions.startTutorial}
              className="hidden text-[13px] font-medium text-primary hover:underline min-[1180px]:inline"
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
            <button
              type="button"
              onClick={() => actions.openSetup(0)}
              className="inline-flex h-7 shrink-0 items-center justify-center gap-1.5 rounded-full border border-outline bg-white px-3.5 text-sm font-medium text-text-primary transition-colors hover:bg-surface-variant"
            >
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

      <QueryContainer
        className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
        containerClassName={on ? 'flex min-h-0 flex-1' : 'min-h-0 flex-1 overflow-y-auto'}
      >
        {!on ? (
          <Welcome />
        ) : (
          <>
            {/* Below two columns the list gives way to the item that is open. */}
            <aside
              className={`min-h-0 w-full shrink-0 flex-col border-outline bg-white @min-[1040px]:flex @min-[1040px]:w-[320px] @min-[1180px]:w-[360px] @min-[1040px]:border-r @min-[1400px]:w-[400px] ${
                current ? 'hidden' : 'flex'
              }`}
            >
              <AttentionList
                rows={rows}
                counts={counts}
                view={view}
                ended={ended}
                onSelect={select}
                onToggleTrack={() => onViewChange((before) => ({ ...before, trackOpen: !before.trackOpen }))}
                onOpenTable={onOpenTable}
              />
            </aside>

            <section
              data-tour="agent-case"
              aria-label={current ? current.item.facts.patient : "Today's summary"}
              className={`min-h-0 min-w-0 flex-1 flex-col @min-[1040px]:flex ${current ? 'flex' : 'hidden'}`}
            >
              {current ? (
                <>
                  <div className="flex shrink-0 items-center gap-3 border-b border-outline bg-white px-5 py-2.5">
                    <button
                      type="button"
                      onClick={() => select(null)}
                      aria-label="Back to the list"
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-text-secondary hover:bg-surface-hover hover:text-text-primary @min-[1040px]:hidden"
                    >
                      <ArrowLeft className="h-4 w-4" />
                    </button>
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-2">
                        <span className="truncate text-base font-medium text-text-primary">{current.item.facts.patient}</span>
                        {waiting && current.item.due && <DueChip due={current.item.due} />}
                      </p>
                      <p className="truncate text-xs text-text-secondary">
                        {current.item.facts.service} · {current.item.facts.payer} · {current.item.facts.provider}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenRecord(current.item.id)}
                      title="Chart files, the agent's browser, and chat"
                      className={SMALL_BUTTON}
                    >
                      Open full request
                      <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>
                  </div>

                  {/* Keyed by the item, so each one opens at its top and with nothing half-entered. */}
                  <div key={current.item.id} className="min-h-0 flex-1 overflow-y-auto">
                    <div className="mx-auto w-full max-w-[1240px] px-6 pb-8 pt-5">
                      <Brief
                        item={current.item}
                        acted={current.checked}
                        onActed={() => onViewChange((before) => markDone(before, current.item))}
                      />
                    </div>
                  </div>

                  <footer className="flex shrink-0 items-center gap-3 border-t border-outline bg-white px-5 py-2.5">
                    <button type="button" onClick={() => select(null)} className="text-[13px] font-medium text-primary hover:underline">
                      Back to summary
                    </button>
                    <span className="flex-1" />
                    {next ? (
                      <button
                        type="button"
                        onClick={() => select(next.item.id)}
                        className={waiting ? SECONDARY_BUTTON : PRIMARY_BUTTON}
                      >
                        Next: {next.item.facts.patient}
                        <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
                      </button>
                    ) : (
                      <span className="text-[13px] text-text-secondary">
                        {waiting ? 'This is the last one that needs you.' : "Nothing else needs you. You're caught up."}
                      </span>
                    )}
                  </footer>
                </>
              ) : (
                <Briefing rows={rows} items={items} counts={counts} onSelect={select} />
              )}
            </section>
          </>
        )}
      </QueryContainer>
    </div>
  );
}
