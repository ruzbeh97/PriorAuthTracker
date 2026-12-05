import { useEffect, useState, type ReactNode } from 'react';
import { ArrowUpRight, Check, ChevronDown, ChevronRight, History, Settings, TriangleAlert, User, Users, X } from 'lucide-react';
import { CriteriaList } from '../agent/AgentCasePanel';
import { useAgent } from '../agent/agentStore';
import { LEVEL_STEP, PORTALS, formatWhen, levelName } from '../agent/scripts';
import { AgentChip } from '../agent/ui';
import { oneAgent } from '../agent/voice';
import { AgentViewSwitch } from '../agent3/AgentDashboard';
import { activityAlerts, type Alert } from '../agent3/alerts';
import { actorOf, buildFeed, dayLabel, isLogEvent, patientList, type Actor } from '../agent3/model';
import { MARK_COLORS } from '../agent5/model';
import { Emblem } from '../agent5/parts';
import Standing from '../agent5/Standing';
import type { AuthRecord } from '../types';
import { AGENT_HOME } from './view';
import Decide, { PRIMARY, SECONDARY } from './Decide';
import { chipOf, headlineOf, nextOf, statusOf, subtitleOf, type Item } from './model';

/** What every Agent 7 home is given. The tracker keeps `open`, so a trip to a request's page comes back to the same place. */
export interface HomeProps {
  items: Item[];
  records: AuthRecord[];
  /** The request open on the home, if any. */
  open: string | null;
  onOpen: (recordId: string | null) => void;
  /** Opens the request's own page, with every chart file, the agent's browser, and the chat. */
  onOpenRequest: (recordId: string) => void;
  onOpenTable: () => void;
}

export const CARD = 'rounded-xl border border-outline bg-white';
export const LINK = 'text-[13px] font-medium text-primary hover:underline';
const ICON_BUTTON =
  'inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-medium text-text-secondary transition-colors hover:bg-black/5 hover:text-text-primary';

/** The agent's mark, in the four colours the two agents used to share. */
export function Mark({ size = 24, live = false }: { size?: number; live?: boolean }) {
  return <Emblem color={MARK_COLORS} size={size} live={live} />;
}

/**
 * The one header every Agent 7 home has: the agent, what it is doing in a sentence, and the way to the
 * authorization table, the activity log, and settings.
 */
export function AgentHeader({
  items,
  status,
  onOpenTable,
  onOpenRecord,
  children,
}: {
  items: Item[];
  /** Replaces the sentence under the agent's name. */
  status?: string;
  onOpenTable: () => void;
  onOpenRecord: (recordId: string) => void;
  /** Controls a home adds beside the view switch. */
  children?: ReactNode;
}) {
  const { level, levels, actions } = useAgent();
  const [activity, setActivity] = useState(false);
  const working = items.some((item) => item.holder === 'agent');
  return (
    <header className="flex min-h-[56px] shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-outline px-4 py-2">
      <Mark size={26} live={working} />
      <div className="min-w-0 flex-1">
        <h1 className="text-[15px] font-medium leading-5 text-text-primary">Authorization agent</h1>
        <p className="truncate text-[13px] leading-5 text-text-secondary">{status ?? statusOf(items)}</p>
      </div>
      {children}
      <AgentViewSwitch view="agents" home={AGENT_HOME} onChange={(to) => to === 'table' && onOpenTable()} />
      <button type="button" onClick={() => setActivity(true)} className={ICON_BUTTON}>
        <History className="h-4 w-4" strokeWidth={1.75} />
        Activity
      </button>
      {levels && (
        <button type="button" onClick={() => actions.openSetup(LEVEL_STEP)} title="Change how much the agent does on its own" className={ICON_BUTTON}>
          Level {level} · {levelName(level)}
        </button>
      )}
      <button type="button" onClick={() => actions.openSetup(0)} aria-label="Agent settings" title="Agent settings" className={`${ICON_BUTTON} w-8 justify-center px-0`}>
        <Settings className="h-4 w-4" strokeWidth={1.75} />
      </button>
      {activity && (
        <ActivityLog
          items={items}
          onClose={() => setActivity(false)}
          onOpenRecord={(recordId) => {
            setActivity(false);
            onOpenRecord(recordId);
          }}
        />
      )}
    </header>
  );
}

/** The page frame: one white card that fills the tracker's main area. */
export function Page({ children }: { children: ReactNode }) {
  return <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-lg border border-outline bg-white">{children}</div>;
}

/** Shown in place of a home until the agent is on. */
export function Welcome({ about }: { about: string }) {
  const { state, actions } = useAgent();
  const turnOn = () =>
    actions.patchSetup({
      emailConnected: true,
      portals: PORTALS.map((portal) => portal.id),
      complete: true,
    });
  return (
    <div className="flex min-h-0 flex-1 items-center justify-center overflow-y-auto bg-[#fafafb] p-8">
      <div className="flex w-full max-w-[520px] flex-col items-center gap-5 text-center">
        <Mark size={56} live />
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-medium leading-8 text-text-primary">Meet your authorization agent</h1>
          <p className="text-sm leading-6 text-text-secondary">
            One agent takes each request from the signed order to the payer's answer. It builds the packet, submits it once you approve, watches
            for the reply, and records it. It stops and asks whenever a decision is yours.
          </p>
          <p className="text-[13px] leading-5 text-text-secondary">{about}</p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button type="button" onClick={turnOn} className={PRIMARY}>
            Turn the agent on
          </button>
          <button type="button" onClick={() => actions.openSetup(0)} className={SECONDARY}>
            Set up step by step
          </button>
        </div>
        <p className="text-xs leading-4 text-text-secondary">
          Prototype: turning it on uses demo sign-ins for {state.setup.emailAddress || 'the clinic inbox'} and every payer portal. All patients are
          made up.
        </p>
      </div>
    </div>
  );
}

function runFix(alert: Alert, actions: ReturnType<typeof useAgent>['actions'], onOpenRecord: (recordId: string) => void) {
  const { action } = alert.fix;
  if (action.kind === 'setup') actions.openSetup(action.step, action.agent);
  else if (action.kind === 'record') onOpenRecord(action.recordId);
}

/** Connection problems, which hold up every request behind them, so they sit above the requests. */
export function Connections({ items, onOpenRecord }: { items: Item[]; onOpenRecord: (recordId: string) => void }) {
  const { state, actions } = useAgent();
  const alerts = activityAlerts(
    items.map((item) => item.agentCase),
    state.setup,
    state.messages,
  ).filter((alert) => alert.kind === 'day');
  if (alerts.length === 0) return null;
  return (
    <ul aria-label="Connection problems" className="flex flex-col gap-2">
      {alerts.map((alert) => (
        <li key={alert.id} className="flex items-center gap-3 rounded-xl border border-[#f0d9a8] bg-[#fff8e6] px-3.5 py-2.5">
          <TriangleAlert className="h-4 w-4 shrink-0 text-[#9a6407]" strokeWidth={2} />
          <p className="min-w-0 flex-1 text-[13px] leading-5 text-[#3d2900]">{oneAgent(alert.headline)}.</p>
          <button type="button" onClick={() => runFix(alert, actions, onOpenRecord)} className={`${SECONDARY} h-8 px-3.5 text-[13px]`}>
            {alert.fix.label}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** One request in a list: who, what for, and the one line that says what it needs. */
export function ItemRow({
  item,
  open = false,
  selected = false,
  onClick,
  trailing,
}: {
  item: Item;
  /** True when the request's details are open under the row. */
  open?: boolean;
  /** True when the request is shown somewhere beside the list. */
  selected?: boolean;
  onClick: () => void;
  trailing?: ReactNode;
}) {
  const chip = chipOf(item);
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={open}
      className={`flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors ${
        selected || open ? 'bg-[#f3f5ff]' : 'hover:bg-[#f7f8fc]'
      }`}
    >
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex items-baseline gap-2">
          <span className="shrink-0 text-sm font-medium leading-5 text-text-primary">{item.record.patient.name}</span>
          <span className="min-w-0 truncate text-[13px] leading-5 text-text-secondary">{subtitleOf(item)}</span>
        </span>
        <span className="truncate text-[13px] leading-5 text-text-secondary">{headlineOf(item)}</span>
      </span>
      <AgentChip label={chip.label} tone={chip.tone} />
      {trailing ?? (
        <ChevronRight className={`h-4 w-4 shrink-0 text-text-secondary transition-transform ${open ? 'rotate-90' : ''}`} strokeWidth={2} />
      )}
    </button>
  );
}

const ACTOR_ICON: Record<Exclude<Actor, 'drafting' | 'response'>, typeof User> = { you: User, others: Users };

function ActorMark({ actor }: { actor: Actor }) {
  if (actor === 'drafting' || actor === 'response') return <Mark size={18} />;
  const Icon = ACTOR_ICON[actor];
  return (
    <span className="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full bg-[#eceef6] text-text-secondary">
      <Icon className="h-3 w-3" strokeWidth={2} />
    </span>
  );
}

const ACTOR_NAME: Record<Actor, string> = { drafting: 'Agent', response: 'Agent', you: 'You', others: 'Provider or patient' };

/** What has happened on one request so far, newest first. */
export function Steps({ item }: { item: Item }) {
  const { actions } = useAgent();
  const events = item.agentCase.events.filter(isLogEvent).reverse();
  if (events.length === 0) return null;
  return (
    <ol className="flex flex-col gap-2">
      {events.map((event) => {
        const actor = actorOf(event);
        return (
          <li key={event.id} className="flex items-start gap-2">
            <span className="mt-0.5">
              <ActorMark actor={actor} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] leading-5 text-text-primary">
                {oneAgent(event.text)}
                {event.sourceId && (
                  <button type="button" onClick={() => actions.openSource(event.sourceId!)} className="ml-1.5 font-medium text-primary hover:underline">
                    View source
                  </button>
                )}
              </p>
              <p className="text-xs leading-4 text-text-secondary">
                {ACTOR_NAME[actor]} · {formatWhen(event.at)}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function Fold({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      <button type="button" onClick={() => setOpen((before) => !before)} aria-expanded={open} className={`inline-flex items-center gap-1 self-start ${LINK}`}>
        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? '' : '-rotate-90'}`} strokeWidth={2} />
        {label}
      </button>
      {open && <div className="rounded-lg border border-outline bg-white p-3">{children}</div>}
    </div>
  );
}

/** The evidence behind a request: what the agent found, where it came from, and what it has done. */
export function Evidence({ item, onOpenRequest }: { item: Item; onOpenRequest?: () => void }) {
  const { agentCase, criteria } = item;
  const met = criteria.filter((entry) => entry.met).length;
  const steps = agentCase.events.filter(isLogEvent).length;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <Standing row={item} criteria={criteria} plain />
      <div className="flex flex-col gap-2">
        {criteria.length > 0 && (
          <Fold label={`${agentCase.snapshot.payerName} criteria (${met} of ${criteria.length} met)`}>
            <CriteriaList agentCase={agentCase} />
          </Fold>
        )}
        {steps > 0 && (
          <Fold label={`Steps so far (${steps})`}>
            <Steps item={item} />
          </Fold>
        )}
        {onOpenRequest && (
          <button
            type="button"
            onClick={onOpenRequest}
            title="The request's own page, with every chart file, the agent's browser, and the chat"
            className={`inline-flex items-center gap-0.5 self-start ${LINK}`}
          >
            Open the full request
            <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={2} />
          </button>
        )}
      </div>
    </div>
  );
}

/** One request, opened: the evidence on the left and the decision it is waiting for on the right. */
export function ItemDetail({ item, onOpenRequest, stacked = false }: { item: Item; onOpenRequest?: () => void; stacked?: boolean }) {
  const { state, level } = useAgent();
  return (
    <div className={`flex gap-6 ${stacked ? 'flex-col-reverse gap-4' : 'flex-col @min-[820px]:flex-row'}`}>
      <div className="min-w-0 flex-1">
        <Evidence item={item} onOpenRequest={onOpenRequest} />
      </div>
      <div className={`flex min-w-0 flex-col gap-2 ${stacked ? '' : 'flex-1'}`}>
        <p className="text-xs font-medium text-text-secondary">{item.section === 'needs' ? 'Your decision' : 'What happens next'}</p>
        {item.section !== 'needs' && <p className="text-[13px] leading-5 text-text-primary">{nextOf(item, state.setup, level)}</p>}
        <Decide item={item} />
      </div>
    </div>
  );
}

/** Shown where a list of decisions would be, once there are none left. */
export function CaughtUp({ items }: { items: Item[] }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#e3f4e4] text-[#256b2a]">
        <Check className="h-5 w-5" strokeWidth={2.5} />
      </span>
      <p className="text-base font-medium text-text-primary">Nothing needs you</p>
      <p className="text-[13px] leading-5 text-text-secondary">{statusOf(items)} The agent tells you when a decision is yours.</p>
    </div>
  );
}

/** Everything the agent, the authorizer, and everyone else did today and before, newest first. */
export function ActivityLog({
  items,
  onClose,
  onOpenRecord,
}: {
  items: Item[];
  onClose: () => void;
  onOpenRecord: (recordId: string) => void;
}) {
  const { actions } = useAgent();
  const feed = buildFeed(items.map((item) => item.agentCase)).slice(0, 80);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/20" onClick={onClose}>
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Activity"
        onClick={(event) => event.stopPropagation()}
        className="flex h-full w-[440px] max-w-full flex-col bg-white shadow-[-8px_0_32px_rgba(0,0,0,0.12)]"
      >
        <header className="flex shrink-0 items-center gap-2 border-b border-outline px-4 py-3">
          <h2 className="flex-1 text-[15px] font-medium text-text-primary">Activity</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-8 w-8 items-center justify-center rounded-lg text-text-secondary hover:bg-black/5">
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </header>
        <ol className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-2">
          {feed.map((entry, index) => {
            const day = dayLabel(entry.at);
            const heading = index === 0 || day !== dayLabel(feed[index - 1].at);
            const only = entry.cases.length === 1 ? entry.cases[0] : null;
            return (
              <li key={entry.id} className="flex flex-col">
                {heading && <p className="pb-1 pt-3 text-xs font-medium text-text-secondary">{day}</p>}
                <div className="flex items-start gap-2 py-1.5">
                  <span className="mt-0.5">
                    <ActorMark actor={entry.actor} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] leading-5 text-text-primary">
                      {oneAgent(entry.text)}
                      {entry.sourceId && (
                        <button type="button" onClick={() => actions.openSource(entry.sourceId!)} className="ml-1.5 font-medium text-primary hover:underline">
                          View source
                        </button>
                      )}
                    </p>
                    <p className="flex items-center gap-1.5 text-xs leading-4 text-text-secondary">
                      {only ? (
                        <button type="button" onClick={() => onOpenRecord(only.recordId)} className="min-w-0 truncate hover:text-primary hover:underline">
                          {only.snapshot.patientName}
                        </button>
                      ) : (
                        <span className="min-w-0 truncate">
                          {entry.cases.length} requests: {patientList(entry.cases)}
                        </span>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="shrink-0">{formatWhen(entry.at)}</span>
                    </p>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      </aside>
    </div>
  );
}
