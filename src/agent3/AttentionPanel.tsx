import { useMemo, useState, type ReactNode } from 'react';
import { CalendarClock, Unplug, Zap } from 'lucide-react';
import type { AuthRecord } from '../types';
import { useAgent } from '../agent/agentStore';
import { formatWhen } from '../agent/scripts';
import type { AgentCase, AgentStage } from '../agent/types';
import { activityAlerts, comingUp, dueLabel, urgencyOf, type Alert, type AlertAction, type DueItem, type Urgency } from './alerts';
import { AGENTS, buildFeed, type AgentId } from './model';
import { ActorAvatar, FeedRow } from './parts';
import { CARD, TEXT_BUTTON } from './styles';

type Mode = 'activity' | 'coming';

const MODE_KEY = 'prior-auth:agent6-activity-view';
/** Rows each view lists before "Show more". */
const SHOWN = 8;
const FEED_PAGE = 10;

const FIX = 'ml-1.5 font-medium text-primary hover:underline';
const SOURCE = 'ml-2 text-xs font-medium text-text-secondary hover:text-primary hover:underline';

const URGENCY_DOT: Record<Urgency, string> = {
  late: 'bg-[#b3261e]',
  day: 'bg-[#b3261e]',
  soon: 'bg-[#d99a00]',
  later: 'bg-black/20',
};

const URGENCY_TEXT: Record<Urgency, string> = {
  late: 'text-[#b3261e]',
  day: 'text-[#b3261e]',
  soon: 'text-[#8a5a00]',
  later: 'text-text-secondary',
};

function loadMode(): Mode {
  try {
    return window.localStorage.getItem(MODE_KEY) === 'coming' ? 'coming' : 'activity';
  } catch {
    return 'activity';
  }
}

function Meta({ agent, scope, recordId, at, onOpenRecord }: {
  agent: AgentId;
  scope: string;
  recordId?: string;
  at?: string;
  onOpenRecord: (recordId: string) => void;
}) {
  return (
    <p className="flex items-center gap-1.5 text-xs leading-4 text-text-secondary">
      <span className="shrink-0 font-medium text-text-primary">{AGENTS[agent].name}</span>
      <span aria-hidden="true">·</span>
      {recordId ? (
        <button type="button" onClick={() => onOpenRecord(recordId)} className="min-w-0 truncate hover:text-primary hover:underline">
          {scope}
        </button>
      ) : (
        <span className="min-w-0 truncate">{scope}</span>
      )}
      {at && (
        <>
          <span aria-hidden="true">·</span>
          <span className="shrink-0">{formatWhen(at)}</span>
        </>
      )}
    </p>
  );
}

function AlertRow({ alert, run, onOpenRecord }: { alert: Alert; run: (action: AlertAction) => void; onOpenRecord: (recordId: string) => void }) {
  const { actions } = useAgent();
  return (
    <li className="flex break-inside-avoid items-start gap-2.5 py-2">
      {alert.kind === 'day' ? (
        <span className="inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full bg-[#fde7e7] text-[#b3261e]">
          <Unplug className="h-3 w-3" strokeWidth={2.25} />
        </span>
      ) : (
        <ActorAvatar actor={alert.agent} size={22} />
      )}
      <div className="min-w-0 flex-1">
        <p className="text-[13px] leading-5 text-text-primary">
          {alert.headline}
          <button type="button" onClick={() => run(alert.fix.action)} className={FIX}>
            {alert.fix.label}
          </button>
          {alert.more && (
            <button type="button" onClick={() => run(alert.more!.action)} className={SOURCE}>
              {alert.more.label}
            </button>
          )}
          {alert.sourceId && (
            <button type="button" onClick={() => actions.openSource(alert.sourceId!)} className={SOURCE}>
              View source
            </button>
          )}
        </p>
        <Meta agent={alert.agent} scope={alert.scope} recordId={alert.recordId} at={alert.at} onOpenRecord={onOpenRecord} />
      </div>
    </li>
  );
}

function DueRow({ item, run, onOpenRecord }: { item: DueItem; run: (action: AlertAction) => void; onOpenRecord: (recordId: string) => void }) {
  const urgency = urgencyOf(item.due);
  return (
    <li className="flex break-inside-avoid items-start gap-2.5 py-2">
      <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${URGENCY_DOT[urgency]}`} />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] leading-5 text-text-primary">
          {item.headline}
          <button type="button" onClick={() => run(item.fix.action)} className={FIX}>
            {item.fix.label}
          </button>
        </p>
        <Meta agent={item.agent} scope={`${item.patient} · ${item.payer}`} recordId={item.recordId} onOpenRecord={onOpenRecord} />
      </div>
      <span
        title={item.due.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}
        className={`shrink-0 pt-0.5 text-xs font-medium tabular-nums ${URGENCY_TEXT[urgency]}`}
      >
        {dueLabel(item.due)}
      </span>
    </li>
  );
}

function GroupHeading({ icon, label, count }: { icon: ReactNode; label: string; count: number }) {
  return (
    <h3 className="flex break-after-avoid items-center gap-1.5 pb-0.5 pt-2 text-xs font-medium text-text-secondary">
      {icon}
      {label}
      <span className="tabular-nums">{count}</span>
    </h3>
  );
}

/**
 * Agent 6's Activity panel. "Activity" lists only what went off script and what changes the day, each with the
 * likely fix. "Coming up" lists dates at risk, soonest first. The full log is one link away for anyone auditing.
 */
export default function AttentionPanel({
  cases,
  records,
  onOpenRecord,
  onOpenList,
  className,
}: {
  cases: AgentCase[];
  records: AuthRecord[];
  onOpenRecord: (recordId: string) => void;
  onOpenList: (agent: AgentId, stages: AgentStage[]) => void;
  className: string;
}) {
  const { state, actions } = useAgent();
  const [mode, setModeState] = useState<Mode>(loadMode);
  const [expanded, setExpanded] = useState(false);
  const [log, setLog] = useState(false);
  const [limit, setLimit] = useState(FEED_PAGE);

  const alerts = useMemo(() => activityAlerts(cases, state.setup, state.messages), [cases, state.setup, state.messages]);
  const due = useMemo(() => comingUp(cases, records, state.messages), [cases, records, state.messages]);
  const feed = useMemo(() => (log ? buildFeed(cases) : []), [cases, log]);
  const urgent = due.filter((item) => {
    const urgency = urgencyOf(item.due);
    return urgency === 'late' || urgency === 'day';
  }).length;

  const setMode = (next: Mode) => {
    setModeState(next);
    setExpanded(false);
    setLog(false);
    try {
      window.localStorage.setItem(MODE_KEY, next);
    } catch {
      // Storage can be unavailable in private browsing; the choice still holds while the page is open.
    }
  };
  const run = (action: AlertAction) => {
    if (action.kind === 'record') onOpenRecord(action.recordId);
    else if (action.kind === 'setup') actions.openSetup(action.step, action.agent);
    else onOpenList(action.agent, action.stages);
  };

  const day = alerts.filter((alert) => alert.kind === 'day');
  const surprises = alerts.filter((alert) => alert.kind === 'surprise');
  // What changes the day always shows. Surprises fill the rest of the rows.
  const surprisesShown = expanded ? surprises : surprises.slice(0, Math.max(0, SHOWN - day.length));
  const dueShown = expanded ? due : due.slice(0, SHOWN);
  const hidden = mode === 'activity' ? surprises.length - surprisesShown.length : due.length - dueShown.length;

  const tabs: Array<{ id: Mode; label: string; count: number; alarm: boolean }> = [
    { id: 'activity', label: 'Activity', count: alerts.length, alarm: false },
    { id: 'coming', label: 'Coming up', count: due.length, alarm: urgent > 0 },
  ];

  return (
    <section aria-label="Activity" className={`flex min-w-0 flex-col ${CARD} ${className}`}>
      <div className="flex flex-col items-start gap-1 px-4 pt-3.5">
        <div role="tablist" aria-label="Show" className="inline-flex h-7 shrink-0 items-center rounded-full bg-[#eceef6] p-0.5">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={mode === tab.id}
              onClick={() => setMode(tab.id)}
              className={`inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium transition-colors ${
                mode === tab.id ? 'bg-white text-primary shadow-sm' : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              {tab.label}
              <span
                className={`min-w-4 rounded-full px-1 text-[11px] leading-4 tabular-nums ${
                  tab.alarm ? 'bg-[#fde7e7] text-[#b3261e]' : mode === tab.id ? 'bg-[#e7eafd] text-primary' : 'bg-black/5'
                }`}
              >
                {tab.count}
              </span>
            </button>
          ))}
        </div>
        <p className="text-xs leading-4 text-text-secondary">
          {log ? 'Every step the agents logged' : mode === 'activity' ? 'Only what went off script' : 'Dates at risk, soonest first'}
        </p>
      </div>

      {mode === 'activity' && log ? (
        <>
          <ol className="px-4 pb-2 pt-1 @min-[720px]:columns-2 @min-[720px]:gap-8 @min-[1600px]:columns-1">
            {feed.slice(0, limit).map((item) => (
              <FeedRow key={item.id} item={item} onOpenRecord={onOpenRecord} />
            ))}
          </ol>
          {feed.length > limit && (
            <button type="button" onClick={() => setLimit((current) => current + FEED_PAGE)} className={`mb-1 ml-4 self-start ${TEXT_BUTTON}`}>
              Show more
            </button>
          )}
        </>
      ) : mode === 'activity' ? (
        alerts.length === 0 ? (
          <p className="px-4 py-6 text-center text-[13px] leading-5 text-text-secondary">
            Nothing unusual. The agents are working as expected. Requests that need you are in Needs your decision.
          </p>
        ) : (
          <div className="px-4 pb-1 pt-1 @min-[720px]:columns-2 @min-[720px]:gap-8 @min-[1600px]:columns-1">
            {day.length > 0 && (
              <>
                <GroupHeading icon={<Unplug className="h-3.5 w-3.5 text-[#b3261e]" strokeWidth={2} />} label="Agent connections" count={day.length} />
                <ol>
                  {day.map((alert) => (
                    <AlertRow key={alert.id} alert={alert} run={run} onOpenRecord={onOpenRecord} />
                  ))}
                </ol>
              </>
            )}
            {surprisesShown.length > 0 && (
              <>
                <GroupHeading icon={<Zap className="h-3.5 w-3.5 text-[#8a5a00]" strokeWidth={2} />} label="Unexpected" count={surprises.length} />
                <ol>
                  {surprisesShown.map((alert) => (
                    <AlertRow key={alert.id} alert={alert} run={run} onOpenRecord={onOpenRecord} />
                  ))}
                </ol>
              </>
            )}
          </div>
        )
      ) : due.length === 0 ? (
        <p className="flex items-center justify-center gap-2 px-4 py-6 text-center text-[13px] leading-5 text-text-secondary">
          <CalendarClock className="h-4 w-4" strokeWidth={2} />
          Nothing due soon. Visits, approvals, and payer deadlines show here as they get close.
        </p>
      ) : (
        <ol className="px-4 pb-1 pt-1 @min-[720px]:columns-2 @min-[720px]:gap-8 @min-[1600px]:columns-1">
          {dueShown.map((item) => (
            <DueRow key={item.id} item={item} run={run} onOpenRecord={onOpenRecord} />
          ))}
        </ol>
      )}

      <div className="flex items-center gap-4 px-4 pb-3 pt-1">
        {!log && hidden > 0 && (
          <button type="button" onClick={() => setExpanded(true)} className={TEXT_BUTTON}>
            Show {hidden} more
          </button>
        )}
        {mode === 'activity' && (
          <button
            type="button"
            onClick={() => {
              setLog((before) => !before);
              setLimit(FEED_PAGE);
            }}
            className="ml-auto text-xs font-medium text-text-secondary hover:text-primary hover:underline"
          >
            {log ? 'Back to what needs a look' : 'All activity'}
          </button>
        )}
      </div>
    </section>
  );
}
