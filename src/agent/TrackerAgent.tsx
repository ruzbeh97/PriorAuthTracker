import { withExtensionDue } from '../agent3/model';
import { AGENT_COLOR, MARK_COLORS } from '../agent5/model';
import { Emblem } from '../agent5/parts';
import { hasAgentEmblems, hasExtensionsDue, hasPlainWording, isRedesign, usePrototypeVersion } from '../prototypeVersion';
import type { AuthRecord } from '../types';
import { criteriaWithRules, useAgent } from './agentStore';
import { LEVEL_STEP, NEEDS_YOU_SUB, bucketFor, caseSummary, levelName, stageChip } from './scripts';
import type { AgentBucket } from './types';
import { AgentChip, AgentMark } from './ui';
import { WaitingWaterCharacter, WritingFlameCharacter } from './AgentCharacter';

const CARDS: Array<{ bucket: AgentBucket; label: string; sub: string }> = [
  { bucket: 'needs-you', label: 'Needs your decision', sub: 'Drafts to review and denials' },
  { bucket: 'working', label: 'Agent working', sub: 'Checking on payer response' },
  { bucket: 'waiting-others', label: 'Waiting on others', sub: 'Tasks out to providers' },
  { bucket: 'resolved', label: 'Resolved by agent', sub: 'Approved and recorded' },
];

/** Agent 6's marks take the places of the characters: flame (response) over the decisions, water (drafting) over the work. */
const CARD_EMBLEM: Record<AgentBucket, string | [string, string, string, string]> = {
  'needs-you': AGENT_COLOR.drafting,
  working: AGENT_COLOR.response,
  'waiting-others': MARK_COLORS,
  resolved: MARK_COLORS,
};

const TEXT_BUTTON = 'text-[13px] font-medium text-primary hover:underline';

/**
 * Sits above the table in the Agent version: setup prompt first, then the agent's queue. Agent 4
 * leaves the queue's cards out, because its Today page is where the authorizer sees what needs them.
 */
export function AgentTrackerHeader({ records, cards = true }: { records: AuthRecord[]; cards?: boolean }) {
  const { on, level, levels, state, actions } = useAgent();
  // The redesigned versions speak of the agents in the plural and give one estimate, here as on their own pages.
  const { version } = usePrototypeVersion();
  const redesign = isRedesign(version);
  const emblems = hasAgentEmblems(version);

  if (!on) {
    return (
      <div className="px-4 pt-4">
        <div className="flex items-center gap-3 rounded-xl border border-primary/20 bg-[#f6f7ff] px-4 py-3">
          <AgentMark size={28} />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-text-primary">
              {redesign ? 'Set up the authorization agents' : 'Set up the authorization agent'}
            </p>
            <p className="text-[13px] leading-5 text-text-secondary">
              {redesign
                ? 'Connect your clinic inbox and payer portals. Setup and a short tour take about two minutes.'
                : 'Connect your clinic inbox and payer portals. It takes about a minute.'}
            </p>
          </div>
          <button type="button" onClick={actions.startTutorial} className={TEXT_BUTTON}>
            Show me how it works
          </button>
          <button
            type="button"
            onClick={() => actions.openSetup(0)}
            className="inline-flex h-8 shrink-0 items-center rounded-full bg-primary px-4 text-sm font-medium text-white transition-colors hover:bg-primary-hover"
          >
            Set up
          </button>
        </div>
      </div>
    );
  }

  const counts: Record<AgentBucket, number> = { 'needs-you': 0, working: 0, 'waiting-others': 0, resolved: 0 };
  for (const record of records) {
    const agentCase = state.cases[record.id];
    const bucket = agentCase ? bucketFor(agentCase.stage) : null;
    if (bucket) counts[bucket] += 1;
  }
  const portalCount = state.setup.portals.length;
  const character = levels && state.setup.showCharacter && !emblems;

  return (
    <div className="flex flex-col gap-3 px-4 pb-4 pt-4">
      <div className="flex items-center gap-2.5">
        <AgentMark size={22} />
        <p className="min-w-0 flex-1 truncate text-sm text-text-primary">
          <span className="font-medium">{redesign ? 'The agents are on.' : 'Agent is on.'}</span>{' '}
          <span className="text-text-secondary">
            Watching {portalCount} {portalCount === 1 ? 'portal' : 'portals'}, email, fax, and voicemail.
          </span>
        </p>
        <button type="button" onClick={actions.startTutorial} className={TEXT_BUTTON}>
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
          className="inline-flex h-7 shrink-0 items-center rounded-full border border-outline bg-white px-3.5 text-sm font-medium text-text-primary transition-colors hover:bg-surface-variant"
        >
          Agent settings
        </button>
      </div>

      {cards && (
      <div data-tour="agent-scorecards" className={`flex items-stretch gap-3 ${character ? 'mt-16' : ''}`}>
        {CARDS.map((card) => {
          const active = state.filter === card.bucket;
          return (
            <button
              key={card.bucket}
              type="button"
              data-tour={`agent-card-${card.bucket}`}
              aria-pressed={active}
              onClick={() => actions.setFilter(active ? null : card.bucket)}
              className={`relative flex w-[217px] flex-col items-start gap-1 rounded-[10px] p-4 text-left shadow-[0px_4px_10px_0px_rgba(0,0,0,0.06)] transition-colors ${
                active ? 'border-2 border-primary bg-[#e7eafd]' : 'border border-outline bg-white hover:border-primary/40'
              }`}
            >
              {character && card.bucket === 'needs-you' && (
                <WritingFlameCharacter className="pointer-events-none absolute -left-px -top-[69px] h-[110px] w-[217px]" />
              )}
              {character && card.bucket === 'working' && (
                <WaitingWaterCharacter className="pointer-events-none absolute -left-px -top-[69px] h-[110px] w-[217px]" />
              )}
              {emblems ? (
                <span className="flex items-center gap-2 text-sm font-medium text-text-primary">
                  <Emblem color={CARD_EMBLEM[card.bucket]} size={20} />
                  {card.label}
                </span>
              ) : (
                <span className="text-sm font-medium text-text-primary">{card.label}</span>
              )}
              <span className="text-[32px] leading-[38px] text-text-primary">{counts[card.bucket]}</span>
              <span className="text-[13px] leading-[18px] text-text-secondary">
                {card.bucket === 'needs-you' ? NEEDS_YOU_SUB[level] : card.sub}
              </span>
            </button>
          );
        })}
      </div>
      )}
    </div>
  );
}

/** What the agent is doing on one row of the tracker. */
export function AgentStatusCell({ record }: { record: AuthRecord }) {
  const { state } = useAgent();
  const { version } = usePrototypeVersion();
  const plain = hasPlainWording(version);
  const stored = state.cases[record.id];
  const agentCase = stored && hasExtensionsDue(version) ? withExtensionDue(stored, record) : stored;
  // Expired and archived authorizations have nothing left for the agent to do.
  const chip = agentCase ? stageChip(agentCase) : { label: 'Closed', tone: 'neutral' as const };
  const summary = agentCase
    ? caseSummary(agentCase, criteriaWithRules(agentCase, state.setup.payerRules), { plain })
    : 'Expired or archived';

  return (
    <div className="flex w-[218px] items-center gap-2" title={summary}>
      <AgentChip label={chip.label} tone={chip.tone} />
      <span className="min-w-0 flex-1 truncate text-xs text-text-secondary">{summary}</span>
    </div>
  );
}
