import { useState } from 'react';
import { History, Settings } from 'lucide-react';
import { useAgent } from '../agent/agentStore';
import { LEVEL_STEP, PORTALS, levelName } from '../agent/scripts';
import { AgentChip } from '../agent/ui';
import { AgentViewSwitch } from '../agent3/AgentDashboard';
import type { AuthRecord } from '../types';
import { PRIMARY, SECONDARY } from './Decide';
import { chipOf, countItems, headlineOf, itemFor, needsPhrase, nextNeeding, inSection, statusOf, useItems, type Section } from './model';
import { ActivityLog, Connections, ItemDetail, Mark } from './parts';
import { AGENT_HOME } from './view';

const FILTERS: Array<{ id: Section; label: string }> = [
  { id: 'needs', label: 'Needs you' },
  { id: 'progress', label: 'In progress' },
  { id: 'done', label: 'Done' },
  { id: 'watching', label: 'Active approvals' },
];

const CHIP =
  'inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-medium text-text-secondary transition-colors hover:bg-black/5 hover:text-text-primary';

/**
 * The agent, above the authorization table. In 7.4 this is all there is of it: one line saying what it is doing,
 * and four counts that filter the table to who has the next move. The other Agent 7 versions show the same bar
 * when the table is open, with the way back to their home.
 */
export function TrackerBar({
  records,
  filter,
  onFilter,
  onOpenHome,
  onOpenRecord,
}: {
  records: AuthRecord[];
  filter: Section | null;
  onFilter: (section: Section | null) => void;
  /** Set in the versions that have a home of their own to go back to. */
  onOpenHome?: () => void;
  onOpenRecord: (recordId: string) => void;
}) {
  const { on, level, levels, actions } = useAgent();
  const items = useItems(records);
  const [activity, setActivity] = useState(false);
  const counts = countItems(items);
  const viewSwitch = onOpenHome && (
    <AgentViewSwitch view="table" home={AGENT_HOME} onChange={(to) => to === 'agents' && onOpenHome()} />
  );

  if (!on) {
    return (
      <div className="flex flex-col gap-3 px-4 pt-3">
        {viewSwitch && <div>{viewSwitch}</div>}
        <div className="flex items-center gap-3 rounded-xl border border-primary/20 bg-[#f6f7ff] px-4 py-3">
          <Mark size={28} />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-text-primary">Turn on the authorization agent</p>
            <p className="text-[13px] leading-5 text-text-secondary">
              It works from this table. Each row says what the agent is doing, and the ones that need you come first.
            </p>
          </div>
          <button type="button" onClick={() => actions.openSetup(0)} className={SECONDARY}>
            Set up step by step
          </button>
          <button
            type="button"
            onClick={() => actions.patchSetup({ emailConnected: true, portals: PORTALS.map((portal) => portal.id), complete: true })}
            className={PRIMARY}
          >
            Turn the agent on
          </button>
        </div>
      </div>
    );
  }

  const needs = inSection(items, 'needs');
  return (
    <div className="flex flex-col gap-3 px-4 pb-3 pt-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Mark size={24} live={counts.working > 0} />
        <p className="min-w-0 flex-1 truncate text-sm text-text-primary">
          <span className="font-medium">Authorization agent.</span>{' '}
          <span className="text-text-secondary">
            {needs.length > 0 ? `${needsPhrase(needs)} for you. ` : ''}
            {statusOf(items)}
          </span>
        </p>
        {viewSwitch}
        <button type="button" onClick={() => setActivity(true)} className={CHIP}>
          <History className="h-4 w-4" strokeWidth={1.75} />
          Activity
        </button>
        {levels && (
          <button type="button" onClick={() => actions.openSetup(LEVEL_STEP)} title="Change how much the agent does on its own" className={CHIP}>
            Level {level} · {levelName(level)}
          </button>
        )}
        <button type="button" onClick={() => actions.openSetup(0)} aria-label="Agent settings" title="Agent settings" className={`${CHIP} w-8 justify-center px-0`}>
          <Settings className="h-4 w-4" strokeWidth={1.75} />
        </button>
      </div>

      <Connections items={items} onOpenRecord={onOpenRecord} />

      <div role="group" aria-label="Show" className="flex flex-wrap items-center gap-1.5">
        {FILTERS.map((entry) => {
          const active = filter === entry.id;
          return (
            <button
              key={entry.id}
              type="button"
              aria-pressed={active}
              onClick={() => onFilter(active ? null : entry.id)}
              className={`inline-flex h-8 items-center gap-2 rounded-full border px-3 text-[13px] transition-colors ${
                active
                  ? 'border-primary bg-[#e7eafd] font-medium text-primary'
                  : 'border-outline bg-white text-text-secondary hover:border-primary/40 hover:text-text-primary'
              }`}
            >
              {entry.label}
              <span className="tabular-nums">{counts[entry.id]}</span>
            </button>
          );
        })}
        {filter && (
          <button type="button" onClick={() => onFilter(null)} className="ml-1 text-[13px] font-medium text-primary hover:underline">
            Show all
          </button>
        )}
      </div>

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
    </div>
  );
}

/** What the agent says about one row of the table: its chip and the one line that says what the request needs. */
export function TrackerCell({ record }: { record: AuthRecord }) {
  const { state, level } = useAgent();
  const stored = state.cases[record.id];
  if (!stored) {
    return (
      <div className="flex w-[348px] items-center gap-2" title="Expired or archived">
        <AgentChip label="Closed" tone="neutral" />
        <span className="min-w-0 flex-1 truncate text-xs text-text-secondary">Expired or archived</span>
      </div>
    );
  }
  const item = itemFor(record, stored, level, state.setup);
  const chip = chipOf(item);
  const line = headlineOf(item);
  return (
    <div className="flex w-[348px] items-center gap-2" title={line}>
      <AgentChip label={chip.label} tone={chip.tone} />
      <span className="min-w-0 flex-1 truncate text-xs text-text-secondary">{line}</span>
    </div>
  );
}

/** The agent's part of the panel that opens beside the table: the decision, then the evidence behind it. */
export function TrackerPanel({
  record,
  records,
  onOpen,
  onOpenRequest,
}: {
  record: AuthRecord;
  records: AuthRecord[];
  /** Opens another request in the panel. */
  onOpen: (recordId: string) => void;
  onOpenRequest: () => void;
}) {
  const { on, state, level } = useAgent();
  const items = useItems(records);
  const stored = on ? state.cases[record.id] : undefined;
  if (!stored) return null;
  const item = itemFor(record, stored, level, state.setup);
  const chip = chipOf(item);
  const next = item.section === 'needs' ? null : nextNeeding(items, item.id);
  return (
    <section aria-label="Authorization agent" className="mx-4 mt-3 flex flex-col gap-3 rounded-xl border border-primary/20 bg-[#f8f9ff] p-3">
      <div className="flex items-center gap-2">
        <Mark size={20} />
        <span className="text-sm font-medium text-text-primary">Authorization agent</span>
        <span className="ml-auto">
          <AgentChip label={chip.label} tone={chip.tone} />
        </span>
      </div>
      <ItemDetail item={item} onOpenRequest={onOpenRequest} stacked />
      {next && (
        <button type="button" onClick={() => onOpen(next.id)} className={`${PRIMARY} self-start`}>
          Next: {next.agentCase.snapshot.patientName}
        </button>
      )}
    </section>
  );
}
