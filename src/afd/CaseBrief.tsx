import type { DecisionHandlers } from '../agent2/AgentCasePage';
import { phaseStart } from '../agent/portalRun';
import type { AgentStage } from '../agent/types';
import { PHASES, phaseIndex } from '../agent3/model';
import { stateOf } from '../afd42/queue';
import { hasReviewFixes, usePrototypeVersion } from '../prototypeVersion';
import Brief from './Brief';
import { StateStatus, WhenTag } from './parts';
import { Icon, LinkButton, Stepper, type StepState } from './ui';
import { polish, type WorkItem } from './work';

function stepsFor(stage: AgentStage): Array<{ label: string; state: StepState }> {
  const at = phaseIndex(stage);
  const finished = stage === 'approved' || stage === 'monitoring';
  return PHASES.map((phase, index) => ({
    label: phase.label,
    state: finished || index < at ? 'done' : index > at ? 'future' : stage === 'blocked' ? 'error' : 'active',
  }));
}

/**
 * A request on its own page, told the way it is told everywhere else in these versions, and sized
 * for the agent's column. The files and the agent's browser sit beside it, so this is where the
 * evidence is checked.
 */
export function CaseBrief({ item, handlers, onActed }: { item: WorkItem; handlers: DecisionHandlers; onActed?: () => void }) {
  const stopped = item.agentCase.recordings?.findLast((run) => run.result === 'stopped');
  const issue = stopped?.issue;
  return (
    <section aria-label="Where this request stands" className="flex flex-col gap-4 rounded-xl border border-ds-line bg-ds-base p-4 shadow-ds-xs">
      {item.agentCase.stage !== 'monitoring' && <Stepper label="Progress of this request" steps={stepsFor(item.agentCase.stage)} />}
      <Brief
        item={item}
        layout="card"
        paced
        onActed={onActed}
        onEvidence={handlers.onEvidence}
        onWatchLive={handlers.onWatchLive}
        onWatchStop={stopped && issue ? () => handlers.onReplay(stopped, phaseStart(stopped, issue.step)) : undefined}
      />
      <LinkButton onClick={handlers.onOpenFiles} className="self-start">
        <Icon name="attach_file" size={16} />
        Open the Packet and Chart Files
      </LinkButton>
    </section>
  );
}

/** The request's one status for the page header: the tracker's State, with what the agents are doing about it in words. */
export function CaseStatus({ item }: { item: WorkItem }) {
  const { version } = usePrototypeVersion();
  // Agent 4.2's State already names an appeal or extension in flight, so the words beside it would only say it again.
  const said = hasReviewFixes(version) && stateOf(item).label.includes(' · ');
  return (
    <span className="flex shrink-0 flex-wrap items-center justify-end gap-x-3 gap-y-1">
      {item.lane !== 'track' && <WhenTag item={item} />}
      <StateStatus item={item} />
      {!said && <span className="ds-body-s hidden max-w-[320px] truncate text-fg-secondary min-[1280px]:inline">{polish(item.status)}</span>}
    </span>
  );
}
