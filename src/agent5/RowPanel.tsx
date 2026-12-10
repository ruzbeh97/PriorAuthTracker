import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowUpRight, ChevronDown, ChevronUp, FileText } from 'lucide-react';
import { CriteriaList } from '../agent/AgentCasePanel';
import { criteriaWithRules, useAgent } from '../agent/agentStore';
import { channelLabel, formatWhen, portalById } from '../agent/scripts';
import { ACTOR_LABEL, actorOf, draftName, isLogEvent, nextStep } from '../agent3/model';
import { ActorAvatar } from '../agent3/parts';
import PacketReview from '../agent3/PacketReview';
import { Composer } from '../agent2/AgentChat';
import Conversation from '../agent61/Conversation';
import { hasInlineDecisions, hasPlainWording, hasSplitDashboard, usePrototypeVersion } from '../prototypeVersion';
import { afterNext, standing, type Row } from './model';
import Standing from './Standing';
import RowSteps from './steps';

const LINK = 'text-primary underline decoration-primary/40 underline-offset-2 hover:decoration-primary';
const PROSE = 'text-[13px] leading-[21px] text-[#5c5c5c]';

function Heading({ children, first = false }: { children: string; first?: boolean }) {
  return <h3 className={`text-[13px] font-medium leading-[21px] text-fg-secondary ${first ? '' : 'mt-3'}`}>{children}</h3>;
}

/** A link that opens something further down the panel, with an arrow for which way it goes. */
function Disclosure({ open, onToggle, children }: { open: boolean; onToggle: () => void; children: ReactNode }) {
  const Chevron = open ? ChevronUp : ChevronDown;
  return (
    <button type="button" onClick={onToggle} aria-expanded={open} className={`inline-flex items-center gap-1 text-[13px] ${LINK}`}>
      {children}
      <Chevron className="h-3.5 w-3.5" strokeWidth={2} />
    </button>
  );
}

/**
 * One request, opened in place under its row: where it stands and what comes next on the left,
 * and the steps the authorizer can take on the right.
 */
export default function RowPanel({
  row,
  reviewed,
  onReviewed,
  onOpenRequest,
}: {
  row: Row;
  reviewed: boolean;
  onReviewed: () => void;
  onOpenRequest: () => void;
}) {
  const { state, actions, level } = useAgent();
  const { version } = usePrototypeVersion();
  const plain = hasPlainWording(version);
  const [reviewing, setReviewing] = useState(false);
  const [filesOpen, setFilesOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const { agentCase } = row;
  const { snapshot } = agentCase;
  const criteria = criteriaWithRules(agentCase, state.setup.payerRules);
  const met = criteria.filter((entry) => entry.met).length;
  const source = agentCase.sourceId ? state.messages.find((message) => message.id === agentCase.sourceId) : undefined;
  // Newest first.
  const events = agentCase.events.filter(isLogEvent).reverse();
  const portal = portalById(agentCase.portalId).name;
  // A watched approval has no step for the authorizer, so the panel is the left column alone.
  const idle = agentCase.stage === 'monitoring';
  // Agent 6 lays out where a request stands the way its own page does.
  const structured = hasInlineDecisions(version);
  // Agent 6.2's queue lets the authorizer write to the agent from the row, under the steps.
  const prompting = hasSplitDashboard(version);
  const next = afterNext(nextStep(agentCase, state.setup, level, { plain }));

  // Opening a request, or its move to another group, should not leave its steps below the fold.
  useEffect(() => {
    panel.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, []);

  return (
    <div
      ref={panel}
      data-tour="agent-case"
      role="region"
      aria-label={`${snapshot.patientName} details`}
      // As wide as the room the table has, and pinned to its left edge, so the steps stay in view
      // when the table itself is wider than its card and scrolls sideways.
      className="sticky left-0 flex w-[100cqw] scroll-mt-14 flex-col gap-6 bg-[#fafafa] py-4 pl-[22px] pr-4 shadow-[inset_4px_0_0_0_#b9c4fb] @min-[860px]:flex-row"
    >
      <div className="min-w-0 flex-1">
        {structured ? (
          <Standing row={row} criteria={criteria} plain={plain} />
        ) : (
          <>
            <Heading first>Where things stand</Heading>
            {standing(row, criteria, state.setup).map((line) => (
              <p key={line} className={`mt-0.5 ${PROSE}`}>
                {line}
              </p>
            ))}
            {agentCase.stage === 'blocked' && agentCase.issue && (
              <p className={`mt-0.5 ${PROSE}`}>
                {portal} said: “{agentCase.issue.portalMessage}”
              </p>
            )}
          </>
        )}

        <Heading>What to do next</Heading>
        <p className={`mt-0.5 ${PROSE}`}>{idle && !next.startsWith('No action') ? `No action required from you. ${next}` : next}</p>

        {source && !structured && (
          <>
            <Heading>Where this came from</Heading>
            <p className={`mt-0.5 ${PROSE}`}>
              <button type="button" onClick={() => actions.openSource(source.id)} className={`inline-flex items-center gap-0.5 ${LINK}`}>
                {channelLabel(source.channel)}, {formatWhen(source.receivedAt)}
                <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={2} />
              </button>{' '}
              from {source.from}: {source.preview}
            </p>
          </>
        )}
        {!structured && !source && agentCase.portalSourceAt && (
          <>
            <Heading>Where this came from</Heading>
            <p className={`mt-0.5 ${PROSE}`}>
              Portal status, {formatWhen(agentCase.portalSourceAt)}: {portal} changed the request to Approved.
            </p>
          </>
        )}

        <p className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1">
          {hasInlineDecisions(version) && agentCase.stage === 'draft_ready' && (
            <button type="button" onClick={() => setReviewing(true)} className={`inline-flex items-center gap-0.5 text-[13px] font-medium ${LINK}`}>
              Review the {draftName(agentCase)}
            </button>
          )}
          <Disclosure open={filesOpen} onToggle={() => setFilesOpen((before) => !before)}>
            Criteria, packet, and chart files
          </Disclosure>
          {events.length > 0 && (
            <Disclosure open={logOpen} onToggle={() => setLogOpen((before) => !before)}>
              Steps so far ({events.length})
            </Disclosure>
          )}
          <button
            type="button"
            onClick={onOpenRequest}
            title="The request's own page, with every chart file, the agent's browser, and the chat"
            className={`inline-flex items-center gap-0.5 text-[13px] ${LINK}`}
          >
            Open the request
            <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={2} />
          </button>
        </p>

        {filesOpen && (
          <div className="mt-2 flex flex-col gap-3 rounded-lg border border-black/10 bg-white p-3">
            {criteria.length > 0 && (
              <div className="flex flex-col gap-2">
                <p className="text-xs font-medium text-fg-secondary">
                  {snapshot.payerName} criteria, matched to the chart ({met} of {criteria.length} met)
                </p>
                <CriteriaList agentCase={agentCase} />
              </div>
            )}
            <div className="flex flex-col gap-1.5">
              <p className="text-xs font-medium text-fg-secondary">Packet ({agentCase.packet.length})</p>
              <ul className="flex flex-col gap-1">
                {agentCase.packet.map((item) => (
                  <li key={item} className="flex items-center gap-2 text-[13px] leading-5 text-fg-primary">
                    <FileText className="h-4 w-4 shrink-0 text-fg-tertiary" strokeWidth={1.75} />
                    <span className="min-w-0 truncate">{item}</span>
                    {item === agentCase.packetAdded && (
                      <span className="shrink-0 rounded bg-[#e3f4e4] px-1 text-[10px] font-medium leading-4 text-[#256b2a]">Added</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
            <div className="border-t border-black/10 pt-2.5">
              <button type="button" onClick={onOpenRequest} className={`inline-flex items-center gap-0.5 text-[13px] ${LINK}`}>
                See every chart file on the request's page
                <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={2} />
              </button>
            </div>
          </div>
        )}

        {logOpen && (
          <ol className="mt-2 flex flex-col rounded-lg border border-black/10 bg-white p-3">
            {events.map((event, index) => {
              const actor = actorOf(event);
              return (
                <li key={event.id} className="relative flex items-start gap-2.5 pb-3 last:pb-0">
                  {index < events.length - 1 && (
                    <span className="absolute bottom-0 left-[10px] top-[22px] w-px bg-black/10" aria-hidden="true" />
                  )}
                  <ActorAvatar actor={actor} size={20} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] leading-5 text-fg-primary">
                      {event.text}
                      {event.sourceId && (
                        <button
                          type="button"
                          onClick={() => actions.openSource(event.sourceId!)}
                          className="ml-1.5 font-medium text-primary hover:underline"
                        >
                          View source
                        </button>
                      )}
                    </p>
                    <p className="text-xs leading-4 text-fg-tertiary">
                      {ACTOR_LABEL[actor]} · {formatWhen(event.at)}
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>

      {(!idle || prompting) && (
        <div className="flex min-w-0 flex-1 flex-col gap-4" aria-label="Suggested actions">
          {!idle && (
            <RowSteps
              row={row}
              reviewed={reviewed}
              onReviewed={() => {
                // Reviewing means looking, so the criteria and the packet open as the step is ticked off.
                setFilesOpen(true);
                onReviewed();
              }}
              onOpenRequest={onOpenRequest}
            />
          )}
          {prompting && (
            <div className="flex flex-col gap-2 pl-8">
              <Conversation agentCase={agentCase} divided={false} />
              <Composer agentCase={agentCase} width="border-t-0! bg-transparent! p-0!" />
            </div>
          )}
        </div>
      )}
      {reviewing && <PacketReview agentCase={agentCase} record={row.record} onClose={() => setReviewing(false)} />}
    </div>
  );
}
