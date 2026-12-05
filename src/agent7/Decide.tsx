import { useState, type ReactNode } from 'react';
import { Check } from 'lucide-react';
import { SubmitProgress } from '../agent/AgentCasePanel';
import { useAgent } from '../agent/agentStore';
import { connectionBroken, firstName, portalById } from '../agent/scripts';
import type { MemberIssue, QuestionIssue } from '../agent/types';
import { Spinner } from '../agent/ui';
import PacketReview from '../agent3/PacketReview';
import { extensionRequestFor } from '../agent4/attention';
import { roundName } from '../agent5/model';
import type { Item } from './model';

export const PRIMARY =
  'inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full bg-primary px-4 text-sm font-medium text-white transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:bg-black/10 disabled:text-black/40';
export const SECONDARY =
  'inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full border border-black/15 bg-white px-4 text-sm font-medium text-text-primary transition-colors hover:bg-black/5 disabled:cursor-not-allowed disabled:opacity-40';
export const QUIET = 'inline-flex h-9 shrink-0 items-center justify-center rounded-full px-3 text-sm font-medium text-primary transition-colors hover:bg-primary/10';
const FIELD =
  'h-9 min-w-0 rounded-lg border border-black/15 bg-white px-3 text-sm text-text-primary outline-none placeholder:text-text-secondary focus:border-primary';
const NOTE = 'text-[13px] leading-5 text-text-secondary';

function Buttons({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-2">{children}</div>;
}

/** For a request with nothing for the authorizer to do right now. */
function Idle({ busy = false, children }: { busy?: boolean; children: ReactNode }) {
  return (
    <div className={`flex items-start gap-2 ${NOTE}`}>
      {busy && <Spinner className="mt-0.5 h-4 w-4 shrink-0 text-primary" />}
      <div className="flex min-w-0 flex-col gap-2">{children}</div>
    </div>
  );
}

function Draft({ item }: { item: Item }) {
  const { state, actions, level } = useAgent();
  const [reviewing, setReviewing] = useState(false);
  const [sendingBack, setSendingBack] = useState(false);
  const [note, setNote] = useState('');
  const [reference, setReference] = useState('');
  const { agentCase, record } = item;
  const portal = portalById(agentCase.portalId);
  const connected = state.setup.portals.includes(portal.id);
  // A sign-in that stopped working is as good as no connection: nothing can be sent through it until it is fixed.
  const failing = connected && connectionBroken(state.setup, portal.id);
  const what = roundName(agentCase);
  const approve = agentCase.round === 'appeal' ? 'Approve and send appeal' : 'Approve and submit';

  if (sendingBack) {
    return (
      <div className="flex flex-col gap-2">
        <textarea
          autoFocus
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="What should change? For example: add the 10/21 X-ray report."
          rows={2}
          aria-label="Note to the agent"
          className="w-full resize-none rounded-lg border border-black/15 bg-white px-3 py-2 text-sm leading-5 text-text-primary outline-none placeholder:text-text-secondary focus:border-primary"
        />
        <Buttons>
          <button type="button" disabled={!note.trim()} onClick={() => actions.sendBack(agentCase.recordId, note.trim())} className={PRIMARY}>
            Send back
          </button>
          <button type="button" onClick={() => setSendingBack(false)} className={SECONDARY}>
            Cancel
          </button>
        </Buttons>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {level === 1 ? (
        <>
          <p className={NOTE}>
            On Assist you submit. File this {what} in {portal.name} with the agent's packet, then mark it submitted so the agent can watch for
            the answer.
          </p>
          <Buttons>
            <input
              value={reference}
              onChange={(event) => setReference(event.target.value)}
              placeholder="Reference number (optional)"
              aria-label="Portal reference number"
              className={`${FIELD} w-56 tabular-nums`}
            />
            <button type="button" onClick={() => actions.markSubmitted(agentCase.recordId, reference)} className={PRIMARY}>
              I submitted it
            </button>
          </Buttons>
        </>
      ) : failing ? (
        <p className={NOTE}>The sign-in to {portal.name} is failing, so the agent cannot send this until it is reconnected.</p>
      ) : connected ? (
        <p className={NOTE}>
          Approving lets the agent sign in to {portal.name}, fill in the form, and attach the packet. Nothing is sent until you approve.
        </p>
      ) : (
        <p className={NOTE}>{portal.name} is not connected, so the agent cannot submit this yet.</p>
      )}
      <Buttons>
        {level !== 1 &&
          (connected && !failing ? (
            <button type="button" onClick={() => actions.approve(agentCase.recordId, { paced: false })} className={PRIMARY}>
              {approve}
            </button>
          ) : (
            <button type="button" onClick={() => actions.openSetup(1)} className={PRIMARY}>
              {failing ? 'Reconnect' : 'Connect'} {portal.name}
            </button>
          ))}
        <button type="button" onClick={() => setReviewing(true)} className={SECONDARY}>
          Review the {what}
        </button>
        <button type="button" onClick={() => setSendingBack(true)} className={QUIET}>
          Send back
        </button>
      </Buttons>
      {reviewing && <PacketReview agentCase={agentCase} record={record} onClose={() => setReviewing(false)} />}
    </div>
  );
}

function Member({ item, issue }: { item: Item; issue: MemberIssue }) {
  const { actions } = useAgent();
  const [memberId, setMemberId] = useState(issue.foundId);
  const { agentCase } = item;
  const portal = portalById(agentCase.portalId).name;
  return (
    <div className="flex flex-col gap-2">
      <p className={NOTE}>
        {portal} found {agentCase.snapshot.patientName} under member ID {issue.foundId}, {issue.foundPlan}, active from {issue.coverageStart}.
        The agent will not swap it in on its own.
      </p>
      <Buttons>
        <input
          value={memberId}
          onChange={(event) => setMemberId(event.target.value)}
          aria-label="Member ID to submit with"
          className={`${FIELD} w-44 tabular-nums`}
        />
        <button type="button" disabled={!memberId.trim()} onClick={() => actions.fixMemberId(agentCase.recordId, memberId)} className={PRIMARY}>
          Update and resubmit
        </button>
        <button type="button" onClick={() => actions.askFrontDesk(agentCase.recordId)} className={SECONDARY}>
          Ask front desk
        </button>
      </Buttons>
    </div>
  );
}

function Question({ item, issue }: { item: Item; issue: QuestionIssue }) {
  const { actions } = useAgent();
  const [score, setScore] = useState('');
  const [documented, setDocumented] = useState(false);
  const { agentCase } = item;
  const { patientName, payerName, provider } = agentCase.snapshot;
  const value = Number(score);
  const valid = score.trim() !== '' && Number.isFinite(value) && value >= 0 && value <= 100;
  return (
    <div className="flex flex-col gap-2">
      <p className={NOTE}>
        {payerName} asks: “{issue.question}” The agent does not estimate clinical answers.
      </p>
      <label className="flex items-start gap-2 text-[13px] leading-5 text-text-primary">
        <input type="checkbox" checked={documented} onChange={(event) => setDocumented(event.target.checked)} className="mt-1 accent-primary" />
        The score is documented in {firstName(patientName)}'s chart or intake form
      </label>
      <Buttons>
        <input
          value={score}
          inputMode="decimal"
          onChange={(event) => setScore(event.target.value.replace(/[^\d.]/g, ''))}
          placeholder={`${issue.measure}, 0 to 100`}
          aria-label={`${issue.measure} at evaluation, 0 to 100`}
          className={`${FIELD} w-44 tabular-nums`}
        />
        <button type="button" disabled={!valid || !documented} onClick={() => actions.answerQuestion(agentCase.recordId, score)} className={PRIMARY}>
          Answer and submit
        </button>
        <button type="button" onClick={() => actions.askProvider(agentCase.recordId)} className={SECONDARY}>
          Ask {provider}
        </button>
        <button type="button" onClick={() => actions.submitNotCollected(agentCase.recordId)} title={issue.fallback} className={QUIET}>
          Submit without it
        </button>
      </Buttons>
    </div>
  );
}

/**
 * The decision one request is waiting for, as a sentence and a button or two. Every button runs the action
 * the request's own page runs, so a request can be worked from wherever an Agent 7 home lists it.
 */
export default function Decide({ item }: { item: Item }) {
  const { state, actions } = useAgent();
  const { agentCase, record } = item;
  const { snapshot } = agentCase;
  const portal = portalById(agentCase.portalId).name;
  const first = firstName(snapshot.patientName);

  switch (agentCase.stage) {
    case 'draft_ready':
      if (!item.kind) return <Idle busy>Every criterion is met, so the agent is submitting this on Autopilot.</Idle>;
      return <Draft key={agentCase.recordId} item={item} />;

    case 'blocked':
      if (!agentCase.issue) return <Idle>The submission stopped. Open the request to see why.</Idle>;
      return agentCase.issue.kind === 'clinical_question' ? (
        <Question key={agentCase.recordId} item={item} issue={agentCase.issue} />
      ) : (
        <Member key={agentCase.issue.triedId} item={item} issue={agentCase.issue} />
      );

    case 'confirm_update':
      return (
        <div className="flex flex-col gap-2">
          <p className={NOTE}>Nothing is on the tracker yet. Check what the agent read against the original, then record it.</p>
          <Buttons>
            <button type="button" onClick={() => actions.confirmUpdate(agentCase.recordId)} className={PRIMARY}>
              Confirm and record
            </button>
          </Buttons>
        </div>
      );

    case 'denied':
      return (
        <div className="flex flex-col gap-2">
          <p className={NOTE}>
            An appeal is written by the agent and comes back to you for review. A peer-to-peer sends {snapshot.provider} a task to pick a time
            with {snapshot.payerName}.
          </p>
          <Buttons>
            <button type="button" onClick={() => actions.chooseDenialPath(agentCase.recordId, 'appeal')} className={PRIMARY}>
              Draft an appeal
            </button>
            <button type="button" onClick={() => actions.chooseDenialPath(agentCase.recordId, 'p2p')} className={SECONDARY}>
              Request peer-to-peer
            </button>
          </Buttons>
        </div>
      );

    case 'extension_due': {
      const request = extensionRequestFor(record);
      return (
        <div className="flex flex-col gap-2">
          <p className={NOTE}>
            The agent asks {snapshot.payerName} for {request.visits} more visits through {request.endDate}, and brings the draft to you before
            anything is sent.
          </p>
          <Buttons>
            <button
              type="button"
              onClick={() => actions.extend(agentCase.recordId, request, { said: 'You asked for an extension request' })}
              className={PRIMARY}
            >
              Draft the extension
            </button>
          </Buttons>
        </div>
      );
    }

    case 'needs_info': {
      const who = agentCase.task?.assignedTo ?? snapshot.provider;
      return (
        <div className="flex flex-col gap-2">
          <p className={NOTE}>
            Waiting on {who}
            {agentCase.task ? `: ${agentCase.task.name}` : ''}. In this prototype, marking the task done stands in for {who} doing it.
          </p>
          <Buttons>
            <button type="button" onClick={() => actions.completeTask(agentCase.recordId)} className={SECONDARY}>
              Mark task done
            </button>
          </Buttons>
        </div>
      );
    }

    case 'awaiting_payer':
      return (
        <div className="flex flex-col gap-2">
          <p className={NOTE}>Nothing for you to do. The agent checks {portal} on a schedule and tells you when the answer is in.</p>
          <Buttons>
            <button type="button" onClick={() => actions.simulateReply(agentCase.recordId)} className={SECONDARY}>
              Check status now
            </button>
          </Buttons>
        </div>
      );

    case 'submitting':
      return (
        <div className="flex flex-col gap-2">
          <p className={NOTE}>Nothing for you to do. The agent is in {portal} now.</p>
          <SubmitProgress agentCase={agentCase} />
        </div>
      );

    case 'assembling':
      return <Idle busy>Nothing for you to do. The agent is building this from the chart.</Idle>;

    case 'p2p_requested':
      return <Idle>Nothing for you to do. {snapshot.provider} has the peer-to-peer call.</Idle>;

    case 'approved': {
      const draft = state.smsDrafts[snapshot.patientName];
      const openThread = () => actions.openComm('sms', { threadId: snapshot.patientName });
      switch (agentCase.patientNotice) {
        case 'drafted':
          return (
            <div className="flex flex-col gap-2">
              {draft && (
                <p className="rounded-2xl rounded-bl-md bg-[#eef1fe] px-3 py-2 text-[13px] leading-5 text-text-primary">{draft.text}</p>
              )}
              <p className={NOTE}>The text has no clinical detail.</p>
              <Buttons>
                {draft ? (
                  <button type="button" onClick={() => actions.sendSms(snapshot.patientName, draft.text)} className={PRIMARY}>
                    Send text to {first}
                  </button>
                ) : null}
                <button type="button" onClick={openThread} className={SECONDARY}>
                  {draft ? 'Edit first' : 'Review and send'}
                </button>
              </Buttons>
            </div>
          );
        case 'sent':
          return <Idle busy>Nothing for you to do. The text is sent, and the agent tells you when {first} replies.</Idle>;
        case 'replied':
          return (
            <Buttons>
              <button type="button" onClick={() => actions.markReadyToSchedule(agentCase.recordId)} className={PRIMARY}>
                Move to Ready To Schedule
              </button>
              <button type="button" onClick={openThread} className={SECONDARY}>
                Read {first}'s reply
              </button>
            </Buttons>
          );
        default:
          return (
            <p className={`flex items-center gap-1.5 ${NOTE}`}>
              <Check className="h-4 w-4 shrink-0 text-[#256b2a]" strokeWidth={2.5} />
              Done. The authorization is recorded.
            </p>
          );
      }
    }

    default:
      return <Idle>Nothing needs you. The agent flags this approval when an extension is due.</Idle>;
  }
}
