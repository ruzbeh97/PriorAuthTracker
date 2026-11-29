import { Droplet, Flame, User, Users } from 'lucide-react';
import { useAgent } from '../agent/agentStore';
import { formatWhen } from '../agent/scripts';
import type { AgentStage } from '../agent/types';
import { AGENT_COLOR } from '../agent5/model';
import { Emblem } from '../agent5/parts';
import { hasAgentEmblems, hasDraftingGroups, usePrototypeVersion } from '../prototypeVersion';
import { ACTOR_LABEL, PHASES, patientList, phaseIndex, type Actor, type AgentId, type FeedItem, type Turn } from './model';

const ACTOR_TONE: Record<Actor, string> = {
  drafting: 'bg-[#e0f0ff] text-[#1273c4]',
  response: 'bg-[#ffe9d6] text-[#d9480f]',
  you: 'bg-[#e7eafd] text-primary',
  others: 'bg-[#efefef] text-text-secondary',
};

/** Water for the drafting agent and flame for the payer response agent, matching their characters. Agent 6 draws Agent 5's mark instead. */
export function ActorAvatar({ actor, size = 24 }: { actor: Actor; size?: number }) {
  const emblems = hasAgentEmblems(usePrototypeVersion().version);
  if (emblems && (actor === 'drafting' || actor === 'response')) {
    return (
      <span role="img" aria-label={ACTOR_LABEL[actor]} title={ACTOR_LABEL[actor]} className="inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
        <Emblem color={AGENT_COLOR[actor]} size={size} />
      </span>
    );
  }
  const Icon = actor === 'drafting' ? Droplet : actor === 'response' ? Flame : actor === 'you' ? User : Users;
  return (
    <span
      role="img"
      aria-label={ACTOR_LABEL[actor]}
      title={ACTOR_LABEL[actor]}
      className={`inline-flex shrink-0 items-center justify-center rounded-full ${ACTOR_TONE[actor]}`}
      style={{ width: size, height: size }}
    >
      <Icon style={{ width: size * 0.56, height: size * 0.56 }} strokeWidth={2} />
    </span>
  );
}

const AGENT_DOT: Record<AgentId, string> = { drafting: 'bg-[#2b8fe0]', response: 'bg-[#f0742b]' };

const TURN_DOT: Record<Exclude<Turn, 'agent'>, string> = {
  you: 'bg-primary',
  others: 'bg-[#d99a00]',
  done: 'bg-[#2e9e44]',
  watch: 'bg-black/30',
};

/** Marks whose move a stage is. It takes the agent's color, and pulses, while the agent is the one working. */
export function TurnDot({ turn, agent, active }: { turn: Turn; agent: AgentId; active: boolean }) {
  // Agent 6 shows "Agent working" in one purple for both agents, grey when nothing is being worked.
  const purple = hasDraftingGroups(usePrototypeVersion().version);
  const working = purple ? 'bg-[#7b4de0]' : AGENT_DOT[agent];
  const tone = !active ? 'bg-black/15' : turn === 'agent' ? `${working} animate-pulse` : TURN_DOT[turn];
  return <span className={`h-2 w-2 shrink-0 rounded-full ${tone}`} />;
}

/** The request's five steps as a strip, for rows too small for the labelled track. */
export function MiniTrack({ stage }: { stage: AgentStage }) {
  const active = phaseIndex(stage);
  const finished = stage === 'approved' || stage === 'monitoring' || stage === 'extension_due';
  return (
    <span
      role="img"
      aria-label={finished ? 'All 5 steps done' : `Step ${active + 1} of 5: ${PHASES[active].label}`}
      className="flex w-[76px] shrink-0 items-center gap-0.5"
    >
      {PHASES.map((phase, index) => (
        <span
          key={phase.id}
          className={`h-1 flex-1 rounded-full ${
            finished || index < active
              ? 'bg-primary'
              : index !== active
                ? 'bg-black/10'
                : stage === 'blocked'
                  ? 'bg-[#b3261e]'
                  : 'bg-primary/50'
          }`}
        />
      ))}
    </span>
  );
}

/** One line of the activity log: who did it, what, which request, and when. */
export function FeedRow({
  item,
  onOpenRecord,
  showRequest = true,
}: {
  item: FeedItem;
  onOpenRecord: (recordId: string) => void;
  showRequest?: boolean;
}) {
  const { actions } = useAgent();
  const only = item.cases.length === 1 ? item.cases[0] : null;
  return (
    <li className="flex items-start gap-2.5 py-2">
      <ActorAvatar actor={item.actor} size={22} />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] leading-5 text-text-primary">
          {item.text}
          {item.sourceId && (
            <button
              type="button"
              onClick={() => actions.openSource(item.sourceId!)}
              className="ml-1.5 font-medium text-primary hover:underline"
            >
              View source
            </button>
          )}
        </p>
        <p className="flex items-center gap-1.5 text-xs leading-4 text-text-secondary">
          <span className="shrink-0 font-medium text-text-primary">{ACTOR_LABEL[item.actor]}</span>
          <span aria-hidden="true">·</span>
          {showRequest &&
            (only ? (
              <button
                type="button"
                onClick={() => onOpenRecord(only.recordId)}
                className="min-w-0 truncate hover:text-primary hover:underline"
              >
                {only.snapshot.patientName}
              </button>
            ) : (
              <span className="min-w-0 truncate" title={item.cases.map((entry) => entry.snapshot.patientName).join(', ')}>
                {item.cases.length} requests: {patientList(item.cases)}
              </span>
            ))}
          {showRequest && <span aria-hidden="true">·</span>}
          <span className="shrink-0">{formatWhen(item.at)}</span>
        </p>
      </div>
    </li>
  );
}
