import { useMemo } from 'react';
import { ArrowRight, Check, ChevronRight, Clock, Lightbulb } from 'lucide-react';
import { useAgent } from '../agent/agentStore';
import { NEEDS_YOU_SUB, TOUR_RECORD, firstName } from '../agent/scripts';
import { AgentChip } from '../agent/ui';
import { AUTH_AGENT_NAME, useVoice } from '../agent/voice';
import { dueLabel } from '../agent3/alerts';
import { TEXT_BUTTON } from '../agent3/styles';
import { formatMinutes, plural } from '../agent5/model';
import { PRIMARY } from '../agent7/Decide';
import { chipOf } from '../agent7/model';
import { Mark } from '../agent7/parts';
import { dayWorkOf, headlineOf, stagesOf, statusOf, stepInfo, type Entry, type Queue, type Stage, type StepId } from './model';

// Agent 6.1's dashboard. Agent 6's had a status line, a strip of step counts, a queue, a card for each agent
// and an Activity panel, all asking to be read first. This one answers two questions and stops: what needs
// the authorizer, and how far the agent has got. Everything on it opens the queue, where the work is done.

const CARD = 'flex flex-col rounded-xl border border-outline bg-white shadow-[0px_4px_10px_0px_rgba(0,0,0,0.04)]';
const URGENCY_TEXT = { late: 'text-[#b3261e]', day: 'text-[#b3261e]', soon: 'text-[#8a5a00]', later: 'text-text-secondary' } as const;
/** How many requests the dashboard names. The rest are a count, and a click away. */
const SHOWN = 5;

const STAGE_TONE: Record<Stage['id'], string> = {
  build: 'bg-[#7b4de0]',
  needs: 'bg-primary',
  payer: 'bg-[#d99a00]',
  approved: 'bg-[#2e9e44]',
};

/** The first few requests to work. The tour follows one request, so while it runs that one is always among them. */
function firstFew(needs: Entry[], keep: string | null): Entry[] {
  const first = needs.slice(0, SHOWN);
  const kept = keep ? needs.find((entry) => entry.id === keep) : undefined;
  if (!kept || first.includes(kept)) return first;
  return [...first.slice(0, SHOWN - 1), kept];
}

function NeedRow({ entry, onOpen }: { entry: Entry; onOpen: (id: string) => void }) {
  const say = useVoice();
  const chip = chipOf(entry);
  const dated = entry.due && entry.urgency && entry.urgency !== 'later';
  return (
    <li>
      <button
        type="button"
        data-tour={`agent-row-${entry.id}`}
        onClick={() => onOpen(entry.id)}
        className="group flex w-full items-center gap-3 px-5 py-2.5 text-left transition-colors hover:bg-[#f6f7ff]"
      >
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-center gap-2">
            <span className="min-w-0 truncate text-sm font-medium text-text-primary">{entry.agentCase.snapshot.patientName}</span>
            <AgentChip label={chip.label} tone={chip.tone} />
          </span>
          <span className="truncate text-[13px] leading-5 text-text-secondary">{say(dated ? entry.due!.headline : headlineOf(entry))}</span>
        </span>
        {dated && (
          <span className={`inline-flex shrink-0 items-center gap-1 text-xs font-medium ${URGENCY_TEXT[entry.urgency!]}`}>
            <Clock className="h-3 w-3" strokeWidth={2.25} />
            {dueLabel(entry.due!.due)}
          </span>
        )}
        <ChevronRight className="h-4 w-4 shrink-0 text-black/25 transition-colors group-hover:text-primary" strokeWidth={2} />
      </button>
    </li>
  );
}

export default function Overview({
  queue,
  onOpen,
  onStep,
  onNotices,
}: {
  queue: Queue;
  /** Opens a request in the queue. */
  onOpen: (id: string) => void;
  /** Opens the queue on one of its views. */
  onStep: (step: StepId) => void;
  /** Opens the queue at what the agent noticed across requests. */
  onNotices: () => void;
}) {
  const { state, level } = useAgent();
  const say = useVoice();
  const { needs, counts, notices } = queue;
  const stages = stagesOf(queue);
  const work = useMemo(() => dayWorkOf(queue.cases), [queue.cases]);
  const shown = firstFew(needs, state.tutorial.active ? TOUR_RECORD : null);
  const working = queue.entries.some((entry) => entry.holder === 'agent');
  const yours = (['ready', 'stopped', 'back'] as const).filter((step) => counts[step] > 0);

  return (
    <div className="@container min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-[1080px] flex-col gap-5 px-6 py-6">
        <div className="flex items-center gap-3.5">
          <Mark size={40} live={working} />
          <div className="min-w-0">
            <p className="text-[13px] font-medium leading-5 text-text-secondary">{AUTH_AGENT_NAME}</p>
            <h1 className="text-[22px] font-medium leading-7 text-text-primary">
              {needs.length > 0 ? `${plural(needs.length, 'request')} ${needs.length === 1 ? 'needs' : 'need'} your decision` : 'Nothing needs you right now'}
            </h1>
            <p className="text-sm leading-5 text-text-secondary">{statusOf(queue)}</p>
          </div>
        </div>

        <div className="grid items-start gap-4 @[880px]:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <section aria-label="Needs your decision" data-tour="agent-card-needs-you" className={`${CARD} overflow-hidden`}>
            <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-outline px-5 py-3.5">
              <div className="min-w-0 flex-1">
                <h2 className="text-[15px] font-medium leading-5 text-text-primary">Needs your decision</h2>
                <p className="text-[13px] leading-5 text-text-secondary">{NEEDS_YOU_SUB[level]}, most pressing first</p>
              </div>
              {needs.length > 0 && (
                <button type="button" onClick={() => onOpen(needs[0].id)} className={`${PRIMARY} gap-1.5`}>
                  Start with {firstName(needs[0].agentCase.snapshot.patientName)}
                  <ArrowRight className="h-4 w-4" strokeWidth={2} />
                </button>
              )}
            </header>

            {needs.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#e3f4e4] text-[#256b2a]">
                  <Check className="h-5 w-5" strokeWidth={2.5} />
                </span>
                <p className="text-sm font-medium text-text-primary">You are caught up</p>
                <p className="max-w-[360px] text-[13px] leading-5 text-text-secondary">
                  The agent brings a request here when a decision is yours: a draft to approve, a question it can't answer, or a payer's answer to check.
                </p>
              </div>
            ) : (
              <>
                <ul className="flex flex-col divide-y divide-outline">
                  {shown.map((entry) => (
                    <NeedRow key={entry.id} entry={entry} onOpen={onOpen} />
                  ))}
                </ul>
                <footer className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-outline bg-[#fafbfe] px-5 py-3 text-[13px] leading-5">
                  <p className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 text-text-secondary">
                    {yours.map((step, index) => (
                      <span key={step} className="inline-flex items-center gap-1.5">
                        {index > 0 && <span aria-hidden="true">·</span>}
                        <button type="button" onClick={() => onStep(step)} title={stepInfo(step).sub} className="hover:text-primary hover:underline">
                          <span className="font-medium tabular-nums text-text-primary">{counts[step]}</span> {stepInfo(step).title.toLowerCase()}
                        </button>
                      </span>
                    ))}
                  </p>
                  <button type="button" onClick={() => onStep('needs')} className={`${TEXT_BUTTON} inline-flex shrink-0 items-center gap-1`}>
                    Open the queue
                    <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
                  </button>
                </footer>
              </>
            )}
          </section>

          <section aria-label="Agent progress" className={CARD}>
            <header className="px-5 pb-3 pt-3.5">
              <h2 className="text-[15px] font-medium leading-5 text-text-primary">Agent progress</h2>
              <p className="text-[13px] leading-5 text-text-secondary">
                {plural(queue.entries.length, 'open request')}, from the signed order to the payer's answer
              </p>
            </header>
            <div className="flex flex-col gap-2 px-5 pb-3">
              <div
                role="img"
                aria-label={stages.map((stage) => `${stage.label}: ${stage.count}`).join(', ')}
                className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-black/5"
              >
                {stages.map((stage) => stage.count > 0 && <span key={stage.id} className={STAGE_TONE[stage.id]} style={{ flexGrow: stage.count }} />)}
              </div>
              <ul className="-mx-2 flex flex-col">
                {stages.map((stage) => (
                  <li key={stage.id}>
                    <button
                      type="button"
                      onClick={() => onStep(stage.step)}
                      className="group flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-[#f6f7ff]"
                    >
                      <span aria-hidden className={`h-2.5 w-2.5 shrink-0 rounded-full ${STAGE_TONE[stage.id]}`} />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="text-sm font-medium leading-5 text-text-primary">{stage.label}</span>
                        <span className="truncate text-[13px] leading-5 text-text-secondary">{stage.detail}</span>
                      </span>
                      <span className={`text-lg leading-6 tabular-nums ${stage.id === 'needs' && stage.count > 0 ? 'font-medium text-primary' : 'text-text-primary'}`}>
                        {stage.count}
                      </span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-black/25 transition-colors group-hover:text-primary" strokeWidth={2} />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
            <footer className="flex flex-col gap-2 rounded-b-xl border-t border-outline bg-[#fafbfe] px-5 py-3.5">
              <p className="text-xs font-medium text-text-secondary">Done by the agent today</p>
              <dl className="grid grid-cols-3 gap-3">
                {[
                  { label: work.drafted === 1 ? 'Request drafted' : 'Requests drafted', value: work.drafted },
                  { label: 'Submitted', value: work.submitted },
                  { label: work.answers === 1 ? 'Payer answer read' : 'Payer answers read', value: work.answers },
                ].map((stat) => (
                  <div key={stat.label} className="flex flex-col-reverse">
                    <dt className="text-xs leading-4 text-text-secondary">{stat.label}</dt>
                    <dd className="text-lg leading-6 tabular-nums text-text-primary">{stat.value}</dd>
                  </div>
                ))}
              </dl>
              {work.minutes > 0 && <p className="text-xs leading-4 text-text-secondary">About {formatMinutes(work.minutes)} of work by hand. An estimate.</p>}
            </footer>
          </section>
        </div>

        {notices.length > 0 && (
          <button
            type="button"
            onClick={onNotices}
            className="group flex items-center gap-3 rounded-xl border border-outline bg-white px-5 py-3 text-left transition-colors hover:border-primary/40 hover:bg-[#f6f7ff]"
          >
            <Lightbulb className="h-4 w-4 shrink-0 text-[#8a5a00]" strokeWidth={2} />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-sm font-medium leading-5 text-text-primary">
                The agent noticed {plural(notices.length, 'pattern')} across requests
              </span>
              <span className="truncate text-[13px] leading-5 text-text-secondary">
                {say(notices[0].headline)}
                {notices.length > 1 ? `, and ${notices.length - 1} more` : ''}
              </span>
            </span>
            <span className={`${TEXT_BUTTON} inline-flex shrink-0 items-center gap-1 group-hover:underline`}>
              See what it noticed
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
