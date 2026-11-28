import { useState } from 'react';
import { CalendarDays, CircleCheck, CircleDollarSign, Clock, FileText, HeartPulse, Paperclip } from 'lucide-react';
import type { DecisionHandlers } from '../agent2/AgentCasePage';
import { CriteriaList, SourceCard } from '../agent/AgentCasePanel';
import { useAgent } from '../agent/agentStore';
import { phaseStart } from '../agent/portalRun';
import { formatWhen, stageChip } from '../agent/scripts';
import type { AgentCase, AgentStage, CommMessage } from '../agent/types';
import { AgentChip } from '../agent/ui';
import { formatAuthDateFromDate } from '../utils';
import { teamNotes, type AttentionItem, type Stake } from './attention';
import Options from './Options';
import { ConfidenceNote, ContextLabel, KindIcon, Standing, Step } from './parts';
import { shortDate } from './schedule';
import { LINK_BUTTON } from './styles';

const STAKE_ROWS = [
  { key: 'care', label: 'Care', Icon: HeartPulse },
  { key: 'payment', label: 'Payment', Icon: CircleDollarSign },
  { key: 'timing', label: 'Timing', Icon: Clock },
] as const;

/** What is at risk if the item waits: the patient's care, the clinic's payment, and the clock. */
function StakeList({ stake, narrow = false }: { stake: Stake; narrow?: boolean }) {
  const rows = STAKE_ROWS.filter((row) => stake[row.key]);
  if (rows.length === 0) return null;
  return (
    <dl className="flex flex-col divide-y divide-outline rounded-lg border border-outline bg-white">
      {rows.map(({ key, label, Icon }) => (
        <div key={key} className={`flex gap-x-3 gap-y-0.5 px-3 py-2 ${narrow ? 'flex-col' : 'items-start'}`}>
          <dt className="flex w-[78px] shrink-0 items-center gap-1.5 text-xs leading-5 text-text-secondary">
            <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
            {label}
          </dt>
          <dd className="min-w-0 flex-1 text-[13px] leading-5 text-text-primary">{stake[key]}</dd>
        </div>
      ))}
    </dl>
  );
}

function messagesFor(ids: string[], messages: CommMessage[]): CommMessage[] {
  return ids.flatMap((id) => messages.find((message) => message.id === id) ?? []);
}

const CRITERIA_STAGES = new Set<AgentStage>(['draft_ready', 'needs_info', 'assembling', 'submitting', 'blocked']);
const PACKET_STAGES = new Set<AgentStage>(['draft_ready', 'submitting', 'blocked']);

function longDay(date: Date): string {
  return date.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
}

/** The evidence behind the item: criteria, packet, the approval and the schedule, messages, and team notes. */
function Context({ item }: { item: AttentionItem }) {
  const { state } = useAgent();
  const { record, agentCase, facts } = item;
  const { coverage } = facts;
  const shown = new Set(item.sourceIds);
  const messages = state.messages
    .filter((message) => message.recordId === record.id && !shown.has(message.id))
    .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt))
    .slice(0, 3);
  const notes = teamNotes(record);
  const showCriteria = CRITERIA_STAGES.has(agentCase.stage) && facts.criteria.length > 0;
  const showPacket = PACKET_STAGES.has(agentCase.stage) && agentCase.packet.length > 0;
  const showApproval = coverage.approved && (coverage.tracksVisits || !!coverage.end);
  const used = record.visitsAuthorized > 0 ? Math.min(1, record.visitsCompleted / record.visitsAuthorized) : 0;

  if (!showCriteria && !showPacket && !showApproval && coverage.booked.length === 0 && messages.length === 0 && notes.length === 0) {
    return null;
  }

  return (
    <section aria-label="Supporting context" className="flex flex-col gap-4">
      <h3 className="text-xs font-medium uppercase leading-5 tracking-wide text-text-secondary">Supporting context</h3>

      {showCriteria && (
        <div className="flex flex-col gap-2">
          <ContextLabel>{`${facts.payer} criteria, matched to the chart · ${facts.met} of ${facts.criteria.length} met`}</ContextLabel>
          <CriteriaList agentCase={agentCase} />
        </div>
      )}

      {showPacket && (
        <div className="flex flex-col gap-2">
          <ContextLabel count={agentCase.packet.length}>
            {agentCase.round === 'appeal' ? 'Appeal packet' : agentCase.round === 'extension' ? 'Extension packet' : 'Packet'}
          </ContextLabel>
          <div className="flex flex-wrap gap-1.5">
            {agentCase.packet.map((name) => {
              const added = name === agentCase.packetAdded;
              return (
                <span
                  key={name}
                  className={`inline-flex h-6 items-center gap-1 rounded-md border bg-white px-2 text-xs text-text-primary ${
                    added ? 'border-[#256b2a]' : 'border-outline'
                  }`}
                >
                  <Paperclip className={`h-3 w-3 ${added ? 'text-[#256b2a]' : 'text-text-secondary'}`} strokeWidth={1.75} />
                  {name}
                  {added && (
                    <span className="rounded bg-[#e3f4e4] px-1 text-[10px] font-medium leading-4 text-[#256b2a]">Added</span>
                  )}
                </span>
              );
            })}
          </div>
        </div>
      )}

      {showApproval && (
        <div className="flex flex-col gap-2">
          <ContextLabel>Approval on the tracker</ContextLabel>
          <div className="flex flex-col gap-2 rounded-lg border border-outline bg-white p-3">
            {coverage.tracksVisits && (
              <>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[13px] font-medium tabular-nums text-text-primary">
                    {record.visitsCompleted} of {record.visitsAuthorized} visits used
                  </span>
                  <span className="text-xs tabular-nums text-text-secondary">{coverage.visitsLeft} left</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-black/10">
                  <div
                    className={`h-full rounded-full ${coverage.visitsLeft <= 3 ? 'bg-[#d99a00]' : 'bg-primary'}`}
                    style={{ width: `${used * 100}%` }}
                  />
                </div>
              </>
            )}
            <p className="text-xs leading-[18px] text-text-secondary">
              {record.authNumber ? `Authorization ${record.authNumber}` : 'Authorization on file'}
              {coverage.end ? ` · ends ${formatAuthDateFromDate(coverage.end)}` : ''}
            </p>
          </div>
        </div>
      )}

      {coverage.booked.length > 0 && (
        <div className="flex flex-col gap-2">
          <ContextLabel count={coverage.booked.length}>Visits on the schedule</ContextLabel>
          <ul className="flex flex-col divide-y divide-outline rounded-lg border border-outline bg-white">
            {coverage.booked.map((date) => {
              const covered = !coverage.uncovered.includes(date);
              return (
                <li key={date.getTime()} className="flex items-center gap-2 px-3 py-1.5">
                  <CalendarDays className="h-3.5 w-3.5 shrink-0 text-text-secondary" strokeWidth={1.75} />
                  <span className="min-w-0 flex-1 text-[13px] leading-5 text-text-primary">{longDay(date)}</span>
                  <span
                    className={`inline-flex h-5 shrink-0 items-center rounded px-1.5 text-[11px] font-medium ${
                      covered ? 'bg-[#e3f4e4] text-[#256b2a]' : 'bg-[#fde8e7] text-[#b3261e]'
                    }`}
                  >
                    {covered ? 'Covered' : coverage.approved ? 'Not covered' : 'Not covered yet'}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {messages.length > 0 && (
        <div className="flex flex-col gap-2">
          <ContextLabel>Messages about this authorization</ContextLabel>
          {messages.map((message) => (
            <SourceCard key={message.id} message={message} />
          ))}
        </div>
      )}

      {notes.length > 0 && (
        <div className="flex flex-col gap-2">
          <ContextLabel count={notes.length}>Team notes on the record</ContextLabel>
          <ul className="flex flex-col gap-2">
            {notes.slice(0, 3).map((note) => (
              <li key={note.id} className="border-l-2 border-outline pl-2.5">
                <p className="text-[13px] leading-5 text-text-primary">{note.text}</p>
                <p className="text-xs leading-4 text-text-secondary">
                  {note.author} · {shortDate(note.timestamp)}
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

const RECENT_EVENTS = 4;

/** Everything the agent and the authorizer did on this request, so nothing it did is out of sight. */
function Activity({ agentCase }: { agentCase: AgentCase }) {
  const { actions } = useAgent();
  const [all, setAll] = useState(false);
  const events = agentCase.events.filter((entry) => !entry.chat);
  if (events.length === 0) return null;
  const shown = all ? events : events.slice(-RECENT_EVENTS);

  return (
    <section aria-label="What the agent did" className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <h3 className="text-xs font-medium uppercase leading-5 tracking-wide text-text-secondary">What was done</h3>
        <span className="text-xs tabular-nums text-text-secondary">({events.length})</span>
        {events.length > RECENT_EVENTS && (
          <button type="button" onClick={() => setAll((current) => !current)} className={`ml-auto ${LINK_BUTTON}`}>
            {all ? 'Show recent' : 'Show all'}
          </button>
        )}
      </div>
      <ol className="flex flex-col gap-1.5">
        {shown.map((entry) => (
          <li key={entry.id} className="flex items-start gap-2">
            <span
              className={`mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full ${entry.byUser ? 'bg-text-primary' : 'bg-primary'}`}
            />
            <span className="min-w-0 flex-1 text-[13px] leading-5 text-text-primary">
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
            <span className="shrink-0 text-xs leading-5 text-text-secondary">{formatWhen(entry.at)}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** A line of closure once the authorizer has dealt with an item and the agents have it again. */
function HandledBanner({ item }: { item: AttentionItem }) {
  return (
    <div className="flex items-start gap-2 rounded-lg bg-[#e3f4e4] px-3 py-2">
      <CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#256b2a]" strokeWidth={2} />
      <p className="text-[13px] leading-5 text-[#173d1a]">
        {item.kind === 'working'
          ? 'Done. The agent is on it now, and nothing more is needed from you.'
          : 'Done. Nothing more is needed from you here.'}
      </p>
    </div>
  );
}

/**
 * Two columns wherever there is room, so what the authorizer can do sits beside the explanation and
 * is on screen without scrolling. On a laptop the action column gives up width before it gives up its place.
 */
const COLUMNS =
  'grid grid-cols-1 gap-x-7 gap-y-5 @min-[760px]:grid-cols-[minmax(0,1fr)_300px] @min-[1180px]:grid-cols-[minmax(0,1fr)_340px] @min-[1180px]:gap-x-8 @min-[1400px]:grid-cols-[minmax(0,1fr)_400px] @min-[1400px]:gap-x-10';

interface BriefProps {
  item: AttentionItem;
  /** True once the authorizer has acted on this item in this sitting. */
  acted?: boolean;
  onActed?: () => void;
}

/**
 * One authorization, told the same way every time: what happened, what it means, and what the
 * authorizer can do about it, with the evidence alongside.
 */
export default function Brief({ item, acted = false, onActed }: BriefProps) {
  const { state } = useAgent();
  const attention = item.section !== 'track';
  const sources = messagesFor(item.sourceIds, state.messages).slice(0, 2);
  const hasMeaning = !!item.why || !!item.confidence || STAKE_ROWS.some((row) => item.stake[row.key]);

  return (
    <article className="flex flex-col gap-5">
      <header className="flex items-start gap-3">
        <KindIcon item={item} size={36} />
        <h2 className="min-w-0 flex-1 pt-1 text-lg font-medium leading-7 text-text-primary">{item.headline}</h2>
      </header>

      {acted && !attention && <HandledBanner item={item} />}

      {/* Reading runs left to right: what the agent knows, then what the authorizer can do about it. */}
      <div className={COLUMNS}>
        <div className="flex min-w-0 flex-col gap-5">
          <Step number={1} title="What happened">
            <p className="text-sm leading-[22px] text-text-primary">{item.happened}</p>
            {sources.length > 0 && (
              <div data-tour="agent-source" className="flex flex-col gap-2">
                {sources.map((message) => (
                  <SourceCard key={message.id} message={message} />
                ))}
              </div>
            )}
          </Step>

          {hasMeaning && (
            <Step number={2} title="What it means">
              {item.why && <p className="text-sm leading-[22px] text-text-primary">{item.why}</p>}
              <StakeList stake={item.stake} />
              {item.confidence && <ConfidenceNote confidence={item.confidence} />}
            </Step>
          )}
        </div>

        <div className="min-w-0">
          <Step number={hasMeaning ? 3 : 2} title={attention ? 'What you can do' : 'What happens next'}>
            <Options item={item} paced={false} onActed={onActed} />
          </Step>
        </div>
      </div>

      <div className={`${COLUMNS} border-t border-outline pt-5`}>
        <Context item={item} />
        <Activity agentCase={item.agentCase} />
      </div>
    </article>
  );
}

/** The same brief sized for the request page's chat column, where the browser and the files sit beside it. */
export function BriefCard({
  item,
  handlers,
  onActed,
}: {
  item: AttentionItem;
  handlers: DecisionHandlers;
  onActed?: () => void;
}) {
  const { agentCase } = item;
  const chip = stageChip(agentCase);
  const stopped = agentCase.recordings?.findLast((run) => run.result === 'stopped');
  const stoppedIssue = stopped?.issue;

  return (
    <section className="flex flex-col gap-3 rounded-2xl rounded-tl-md border border-primary/20 bg-[#f6f7ff] p-3">
      <div className="flex items-center gap-2">
        <span className="text-xs font-medium uppercase tracking-wide text-text-secondary">Where it stands</span>
        <span className="ml-auto">
          {item.section === 'track' ? <AgentChip label={chip.label} tone={chip.tone} /> : <Standing item={item} />}
        </span>
      </div>
      <p className="text-sm font-medium leading-5 text-text-primary">{item.headline}</p>
      <p className="text-[13px] leading-5 text-text-primary">{item.happened}</p>
      {item.why && <p className="text-[13px] leading-5 text-text-secondary">{item.why}</p>}
      <StakeList stake={item.stake} narrow />
      {item.confidence && <ConfidenceNote confidence={item.confidence} />}
      <Options
        item={item}
        paced
        onTint
        onActed={onActed}
        onWatchLive={handlers.onWatchLive}
        onWatchStop={
          stopped && stoppedIssue ? () => handlers.onReplay(stopped, phaseStart(stopped, stoppedIssue.step)) : undefined
        }
      />
      <button type="button" onClick={handlers.onOpenFiles} className={`inline-flex items-center gap-1 self-start ${LINK_BUTTON}`}>
        <FileText className="h-3.5 w-3.5" strokeWidth={1.75} />
        Criteria, packet, and chart files
      </button>
    </section>
  );
}