import { useState, type ReactNode } from 'react';
import { Check, ChevronDown, ChevronUp, FileText, MonitorPlay, ThumbsDown, ThumbsUp } from 'lucide-react';
import { SubmitProgress } from '../agent/AgentCasePanel';
import { autoSubmits, criteriaWithRules, useAgent } from '../agent/agentStore';
import { firstName, portalById, stageChip } from '../agent/scripts';
import type { MemberIssue, QuestionIssue } from '../agent/types';
import { Spinner } from '../agent/ui';
import { extensionRequestFor } from '../agent4/attention';
import { formatAuthDate } from '../utils';
import { MARK_COLORS, inSentence, roundName, type Row } from './model';
import { Emblem } from './parts';

const PRIMARY =
  'inline-flex h-7 shrink-0 items-center justify-center rounded-full bg-primary px-3.5 text-[13px] font-medium text-white transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:bg-black/10 disabled:text-black/40';
const NEUTRAL =
  'inline-flex h-7 shrink-0 items-center justify-center rounded-full border border-black/15 bg-white px-3.5 text-[13px] font-medium text-fg-primary transition-colors hover:bg-black/5';
const OFF =
  'inline-flex h-7 shrink-0 cursor-not-allowed items-center justify-center rounded-full bg-black/10 px-3.5 text-[13px] font-medium text-black/40';
const FIELD =
  'h-8 rounded-lg border border-black/15 bg-white px-3 text-[13px] text-fg-primary outline-none placeholder:text-fg-tertiary focus:border-primary';
const SLIM_CARD = 'flex items-center justify-between gap-3 rounded-lg border border-black/10 bg-[#f1f3fe] px-3 py-2';

/** One field on the tracker that a step changes, shown before the authorizer commits to it. */
interface Change {
  field: string;
  from?: string;
  to: string;
}

function Changes({ changes }: { changes: Change[] }) {
  const [all, setAll] = useState(false);
  if (changes.length === 0) return null;
  const extra = changes.length - 1;
  const Chevron = all ? ChevronUp : ChevronDown;
  return (
    <div className="flex flex-wrap items-center gap-1 text-xs leading-[19px] text-[#1a1a1a]">
      <span className="font-medium">What will change:</span>
      {(all ? changes : changes.slice(0, 1)).map((change) => (
        <span
          key={change.field}
          className="inline-flex min-h-[22px] max-w-full items-center rounded-lg bg-[#595959]/10 px-2 leading-5 text-fg-primary"
        >
          {change.field}:
          {change.from && <s className="mx-1 text-fg-secondary">{change.from}</s>}
          <span className={change.from ? '' : 'ml-1'}>
            {change.from ? '→ ' : ''}
            {change.to}
          </span>
        </span>
      ))}
      {extra > 0 && (
        <button
          type="button"
          onClick={() => setAll((before) => !before)}
          aria-expanded={all}
          className="inline-flex h-[22px] items-center gap-0.5 rounded-lg border border-black/15 px-1.5 text-fg-secondary transition-colors hover:bg-black/5"
        >
          {all ? 'Show less' : `+${extra}`}
          <Chevron className="h-3 w-3" strokeWidth={2} />
        </button>
      )}
    </div>
  );
}

/** One step in the list, hung on the line that joins the steps. */
function Step({ live = false, children }: { live?: boolean; children: ReactNode }) {
  return (
    <li className="group/step relative grid grid-cols-[20px_minmax(0,1fr)] gap-2 pb-4 last:pb-0">
      <span aria-hidden="true" className="absolute bottom-0 left-[9.5px] top-[26px] w-px bg-black/10 group-last/step:hidden" />
      <span className="pt-0.5">
        <Emblem color={MARK_COLORS} size={20} live={live} />
      </span>
      <div className="min-w-0">{children}</div>
    </li>
  );
}

/** Whether the suggestion helped, and a way to the request's own page. The votes are for the prototype only. */
function Feedback({ onOpenRequest }: { onOpenRequest: () => void }) {
  const [vote, setVote] = useState<'up' | 'down' | null>(null);
  const icon = 'flex h-7 w-7 items-center justify-center rounded-lg transition hover:bg-black/5 hover:opacity-100';
  const tone = (mine: 'up' | 'down') => (vote === mine ? 'bg-primary/10 text-primary' : 'text-fg-secondary opacity-50');
  return (
    <>
      <button
        type="button"
        aria-label="Helpful"
        title="Helpful"
        aria-pressed={vote === 'up'}
        onClick={() => setVote((before) => (before === 'up' ? null : 'up'))}
        className={`${icon} ${tone('up')}`}
      >
        <ThumbsUp className="h-4 w-4" strokeWidth={1.75} />
      </button>
      <button
        type="button"
        aria-label="Not helpful"
        title="Not helpful"
        aria-pressed={vote === 'down'}
        onClick={() => setVote((before) => (before === 'down' ? null : 'down'))}
        className={`${icon} ${tone('down')}`}
      >
        <ThumbsDown className="h-4 w-4" strokeWidth={1.75} />
      </button>
      <button
        type="button"
        aria-label="Open the request"
        title="Open the request, with its files and the agent's browser"
        onClick={onOpenRequest}
        className={`${icon} text-fg-secondary opacity-50`}
      >
        <FileText className="h-4 w-4" strokeWidth={1.75} />
      </button>
    </>
  );
}

/** The step to take now: what it does, what it changes on the tracker, and the button that does it. */
function ActiveStep({
  title,
  lead,
  body,
  changes = [],
  button,
  onRun,
  disabled = false,
  tour,
  onOpenRequest,
  children,
}: {
  title: string;
  lead: string;
  body: string;
  changes?: Change[];
  button: string;
  onRun: () => void;
  disabled?: boolean;
  tour?: string;
  onOpenRequest: () => void;
  /** Anything the step has to be told first, like a member ID or a reference number. */
  children?: ReactNode;
}) {
  return (
    <Step live>
      <p className="mb-0.5 text-sm font-semibold leading-[21px] text-fg-primary">{title}</p>
      <div className="flex flex-col gap-2 rounded-lg border border-primary/35 bg-[#f1f3fe] px-3 pb-3 pt-2 shadow-[0px_2px_8px_0px_rgba(17,50,238,0.14)]">
        <p className="text-[13px] leading-[21px] text-[#1a1a1a]">
          <b className="font-medium text-fg-primary">{lead}</b> {body}
        </p>
        {children}
        <Changes changes={changes} />
        <div className="flex flex-wrap items-center gap-2">
          <Feedback onOpenRequest={onOpenRequest} />
          <span className="h-7 w-px bg-outline" />
          <button type="button" data-tour={tour} disabled={disabled} onClick={onRun} className={PRIMARY}>
            {button}
          </button>
        </div>
      </div>
    </Step>
  );
}

/** A step in one line. `waiting` steps unlock when the one before them is done, and the rest are other ways forward. */
function SlimStep({
  label,
  hint,
  button,
  onRun,
  waiting = false,
}: {
  label: string;
  hint?: string;
  button: string;
  onRun?: () => void;
  waiting?: boolean;
}) {
  return (
    <Step>
      <div className={SLIM_CARD}>
        <span className="min-w-0 text-[13px] leading-[21px] text-fg-primary">
          {label}
          {hint && <span className="block text-xs leading-[17px] text-fg-tertiary">{hint}</span>}
        </span>
        <button type="button" disabled={waiting} onClick={onRun} className={waiting ? OFF : NEUTRAL}>
          {button}
        </button>
      </div>
    </Step>
  );
}

function DoneStep({ label, result }: { label: string; result: string }) {
  return (
    <Step>
      <div className={SLIM_CARD}>
        <span className="flex min-w-0 items-center gap-1.5 text-[13px] leading-[21px] text-fg-primary">
          <Check className="h-4 w-4 shrink-0 text-fg-secondary" strokeWidth={2} />
          {label}
        </span>
        <span className="shrink-0 text-[13px] font-medium text-[#2a9953]">{result}</span>
      </div>
    </Step>
  );
}

/** For a request that has no step for the authorizer right now. */
function Idle({ busy = false, children }: { busy?: boolean; children: ReactNode }) {
  return (
    <div className="flex items-start gap-2 text-[13px] leading-[21px] text-fg-secondary">
      {busy && <Spinner className="mt-0.5 h-4 w-4 shrink-0 text-primary" />}
      <div className="flex min-w-0 flex-col gap-2">{children}</div>
    </div>
  );
}

export interface StepsProps {
  row: Row;
  /** True once the authorizer has looked this draft over. */
  reviewed: boolean;
  onReviewed: () => void;
  /** Opens the request's own page, where its files, the agent's browser, and the chat are. */
  onOpenRequest: () => void;
}

/** A draft waits for a look and then a yes. Sending it back is always open. */
function DraftSteps({ row, reviewed, onReviewed, onOpenRequest }: StepsProps) {
  const { state, actions, level } = useAgent();
  const [reference, setReference] = useState('');
  const [sendingBack, setSendingBack] = useState(false);
  const [note, setNote] = useState('');
  const { agentCase, record } = row;
  const portal = portalById(agentCase.portalId);
  const connected = state.setup.portals.includes(portal.id);
  const criteria = criteriaWithRules(agentCase, state.setup.payerRules);
  const met = criteria.filter((entry) => entry.met).length;
  const chip = stageChip(agentCase);
  const what = roundName(agentCase);
  const service = inSentence(agentCase.snapshot.service);

  if (autoSubmits(agentCase, level, state.setup)) {
    return <Idle busy>Autopilot: every criterion is met, so the agent submits this without waiting for review.</Idle>;
  }

  // A first request moves the authorization to Auth Requested. An appeal or an extension is already past that.
  const sends: Change[] =
    agentCase.round === 'initial' && record.state !== 'Auth Requested'
      ? [{ field: 'State', from: record.state, to: 'Auth Requested' }]
      : [{ field: what.charAt(0).toUpperCase() + what.slice(1), from: 'Drafted', to: `Sent to ${portal.name}` }];
  const approve = agentCase.round === 'appeal' ? 'Approve and send appeal' : 'Approve and submit';

  const submit =
    level === 1
      ? {
          title: `Submit it in ${portal.name}`,
          lead: 'Submit:',
          body: `On Assist you submit. File this ${what} in ${portal.name} with the agent's packet, then give the agent the reference number so it can watch for the answer.`,
          changes: sends,
          button: 'I submitted it',
          run: () => actions.markSubmitted(agentCase.recordId, reference),
        }
      : !connected
        ? {
            title: 'Connect the portal',
            lead: 'Connect:',
            body: `${portal.name} is not connected, so the agent cannot submit. Connect it, then approve the ${what}.`,
            changes: [{ field: 'Portal', from: 'Not connected', to: 'Connected' }],
            button: 'Connect',
            run: () => actions.openSetup(1),
          }
        : {
            title: approve,
            lead: `${approve}:`,
            body: `Approving lets the agent sign in to ${portal.name}, fill in the form, and attach the packet for the ${service}.`,
            changes: sends,
            button: approve,
            // There is no browser to watch here, so the portal session runs at full speed.
            run: () => actions.approve(agentCase.recordId, { paced: false }),
          };

  return (
    <ol className="flex flex-col">
      {reviewed ? (
        <DoneStep label={chip.label} result="Reviewed" />
      ) : (
        <ActiveStep
          title={chip.label}
          lead={`${chip.label}:`}
          body={`The agent drafted the ${what} and the packet for the ${service}. ${met} of ${criteria.length} criteria are met and the packet holds the chart evidence. It sends nothing until you have reviewed it.`}
          changes={[{ field: 'Draft', from: 'Ready for review', to: 'Reviewed' }]}
          button={chip.label}
          onRun={onReviewed}
          tour="agent-approve"
          onOpenRequest={onOpenRequest}
        />
      )}

      {reviewed ? (
        <ActiveStep
          title={submit.title}
          lead={submit.lead}
          body={submit.body}
          changes={submit.changes}
          button={submit.button}
          onRun={submit.run}
          tour="agent-approve"
          onOpenRequest={onOpenRequest}
        >
          {level === 1 && (
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-fg-secondary">Portal reference number</span>
              <input
                value={reference}
                onChange={(event) => setReference(event.target.value)}
                placeholder="Optional"
                className={`${FIELD} w-56 tabular-nums`}
              />
            </label>
          )}
        </ActiveStep>
      ) : (
        <SlimStep label={submit.title} button={submit.button} waiting />
      )}

      {sendingBack ? (
        <Step>
          <div className="flex flex-col gap-2 rounded-lg border border-black/10 bg-[#f1f3fe] px-3 py-2.5">
            <label className="flex flex-col gap-1">
              <span className="text-[13px] leading-[21px] text-fg-primary">Send it back with a note</span>
              <textarea
                autoFocus
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="What should change? For example: add the 10/21 X-ray report."
                rows={2}
                className="w-full resize-none rounded-lg border border-black/15 bg-white px-3 py-2 text-[13px] leading-5 text-fg-primary outline-none placeholder:text-fg-tertiary focus:border-primary"
              />
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!note.trim()}
                onClick={() => actions.sendBack(agentCase.recordId, note.trim())}
                className={PRIMARY}
              >
                Send to agent
              </button>
              <button type="button" onClick={() => setSendingBack(false)} className={NEUTRAL}>
                Cancel
              </button>
            </div>
          </div>
        </Step>
      ) : (
        <SlimStep
          label="Send it back with a note"
          hint={`The agent rebuilds the ${what} and brings it back to you.`}
          button="Send back"
          onRun={() => setSendingBack(true)}
        />
      )}
    </ol>
  );
}

/** The portal has no coverage under the member ID on file. The agent found another and will not swap it in alone. */
function MemberSteps({ row, issue, onOpenRequest }: StepsProps & { issue: MemberIssue }) {
  const { actions } = useAgent();
  const [memberId, setMemberId] = useState(issue.foundId);
  const { agentCase } = row;
  const portal = portalById(agentCase.portalId).name;
  const { patientName } = agentCase.snapshot;

  return (
    <ol className="flex flex-col">
      <ActiveStep
        title="Update the member ID and resubmit"
        lead="Update and resubmit:"
        body={`${portal} found ${patientName} under member ID ${issue.foundId}, ${issue.foundPlan}, active from ${issue.coverageStart}. Check it against ${firstName(patientName)}'s current card if you have it. The tracker record is updated too.`}
        changes={[
          { field: 'Member ID', from: issue.triedId, to: memberId.trim().toUpperCase() || 'Not entered' },
          { field: 'Request', from: 'Stopped', to: `Resubmitted to ${portal}` },
        ]}
        button="Update and resubmit"
        disabled={!memberId.trim()}
        onRun={() => actions.fixMemberId(agentCase.recordId, memberId)}
        onOpenRequest={onOpenRequest}
      >
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium text-fg-secondary">Member ID to submit with</span>
          <input
            value={memberId}
            onChange={(event) => setMemberId(event.target.value)}
            className={`${FIELD} w-56 tabular-nums`}
          />
        </label>
      </ActiveStep>
      <SlimStep
        label="Ask the front desk for the card"
        hint="Sends a task. The agent resubmits when the card is in."
        button="Ask front desk"
        onRun={() => actions.askFrontDesk(agentCase.recordId)}
      />
    </ol>
  );
}

/** The payer asks a clinical question the chart cannot answer. The agent does not guess at it. */
function QuestionSteps({ row, issue, onOpenRequest }: StepsProps & { issue: QuestionIssue }) {
  const { actions } = useAgent();
  const [score, setScore] = useState('');
  const [documented, setDocumented] = useState(false);
  const { agentCase } = row;
  const portal = portalById(agentCase.portalId).name;
  const { patientName, payerName, provider } = agentCase.snapshot;
  const value = Number(score);
  const valid = score.trim() !== '' && Number.isFinite(value) && value >= 0 && value <= 100;

  return (
    <ol className="flex flex-col">
      <ActiveStep
        title="Answer and submit"
        lead="Answer:"
        body={`${payerName} asks in ${portal}: “${issue.question}” The agent does not estimate clinical answers. Each one is an attestation ${payerName} can audit against the chart.`}
        changes={[
          { field: issue.measure, from: 'Not recorded', to: valid ? score : 'Your answer' },
          { field: 'Request', from: 'Saved as a draft', to: `Submitted to ${portal}` },
        ]}
        button="Answer and submit"
        disabled={!valid || !documented}
        onRun={() => actions.answerQuestion(agentCase.recordId, score)}
        onOpenRequest={onOpenRequest}
      >
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-fg-secondary">{issue.measure} at evaluation (0 to 100)</span>
            <input
              value={score}
              inputMode="decimal"
              onChange={(event) => setScore(event.target.value.replace(/[^\d.]/g, ''))}
              placeholder="Score"
              className={`${FIELD} w-32 tabular-nums`}
            />
          </label>
          <label className="flex items-start gap-2 text-xs leading-4 text-fg-primary">
            <input
              type="checkbox"
              checked={documented}
              onChange={(event) => setDocumented(event.target.checked)}
              className="mt-0.5 accent-primary"
            />
            This score is documented in {firstName(patientName)}'s chart or intake form
          </label>
        </div>
      </ActiveStep>
      <SlimStep
        label={`Ask ${provider} for the ${issue.measure}`}
        hint="Sends a task. The agent finishes the saved draft when the score is in."
        button="Ask provider"
        onRun={() => actions.askProvider(agentCase.recordId)}
      />
      <SlimStep
        label="Submit with “Not collected”"
        hint={issue.fallback}
        button="Submit without it"
        onRun={() => actions.submitNotCollected(agentCase.recordId)}
      />
    </ol>
  );
}

/** The steps for one request, by the stage it is in. Every button runs the same action the request's own page does. */
export default function RowSteps(props: StepsProps) {
  const { state, actions } = useAgent();
  const { row, onOpenRequest } = props;
  const { agentCase, record } = row;
  const { snapshot } = agentCase;
  const portal = portalById(agentCase.portalId).name;
  const first = firstName(snapshot.patientName);
  const what = roundName(agentCase);

  switch (agentCase.stage) {
    case 'draft_ready':
      return <DraftSteps key={agentCase.recordId} {...props} />;

    case 'blocked':
      if (!agentCase.issue) return <Idle>The submission stopped. Open the request to see why.</Idle>;
      return agentCase.issue.kind === 'clinical_question' ? (
        <QuestionSteps key={agentCase.recordId} {...props} issue={agentCase.issue} />
      ) : (
        <MemberSteps key={agentCase.issue.triedId} {...props} issue={agentCase.issue} />
      );

    case 'confirm_update': {
      const patch = agentCase.proposed?.patch;
      const changes: Change[] = [];
      if (patch?.authNumber) changes.push({ field: 'Authorization', to: patch.authNumber });
      if (patch?.startDate || patch?.endDate) {
        changes.push({
          field: 'Valid',
          to: `${formatAuthDate(patch.startDate ?? '', '--')} to ${formatAuthDate(patch.endDate ?? '', '--')}`,
        });
      }
      if (patch?.visitsAuthorized) changes.push({ field: 'Visits approved', to: String(patch.visitsAuthorized) });
      if (patch?.state) changes.push({ field: 'State', from: record.state, to: patch.state });
      return (
        <ol className="flex flex-col">
          <ActiveStep
            title="Confirm the update"
            lead="Confirm and record:"
            body={`${snapshot.payerName} approved the ${what}. The agent read the reply and drafted the update. Check it against the original before it goes on the tracker.`}
            changes={changes}
            button="Confirm and record"
            onRun={() => actions.confirmUpdate(agentCase.recordId)}
            onOpenRequest={onOpenRequest}
          />
        </ol>
      );
    }

    case 'denied':
      return (
        <ol className="flex flex-col">
          <ActiveStep
            title="Draft an appeal"
            lead="Draft an appeal:"
            body={
              agentCase.recommendation ??
              `The agent writes an appeal to ${snapshot.payerName} that answers the reason it gave, and brings it to you to review.`
            }
            changes={[{ field: 'Request', from: 'Denied', to: 'Appeal being drafted' }]}
            button="Draft an appeal"
            onRun={() => actions.chooseDenialPath(agentCase.recordId, 'appeal')}
            onOpenRequest={onOpenRequest}
          />
          <SlimStep
            label="Request a peer-to-peer review"
            hint={`Sends ${snapshot.provider} a task to pick a time with ${snapshot.payerName}.`}
            button="Request peer-to-peer"
            onRun={() => actions.chooseDenialPath(agentCase.recordId, 'p2p')}
          />
        </ol>
      );

    case 'extension_due': {
      const request = extensionRequestFor(record);
      return (
        <ol className="flex flex-col">
          <ActiveStep
            title="Draft the extension"
            lead="Draft the extension:"
            body={`${agentCase.extensionDue ?? ''} The drafting agent asks ${snapshot.payerName} for ${request.visits} more visits through ${request.endDate}, built from the plan of care and the latest progress note. It drafts nothing until you ask, and brings the draft to you before anything is sent.`.trim()}
            changes={[{ field: 'Request', from: 'Extension due', to: 'Extension being drafted' }]}
            button="Draft the extension"
            onRun={() => actions.extend(agentCase.recordId, request, { said: 'You asked for an extension request' })}
            onOpenRequest={onOpenRequest}
          />
        </ol>
      );
    }

    case 'needs_info': {
      const who = agentCase.task?.assignedTo ?? snapshot.provider;
      return (
        <ol className="flex flex-col">
          <ActiveStep
            title="Mark the task done"
            lead="Mark done:"
            body={`Use this once ${who} has finished the task. The agent ${
              agentCase.issue ? `goes back to ${portal} with what came in` : 'adds what came in to the packet and rebuilds the draft'
            }. In this prototype it stands in for ${who} doing it.`}
            changes={[{ field: 'Task', from: 'Sent', to: 'Done' }]}
            button="Mark done"
            onRun={() => actions.completeTask(agentCase.recordId)}
            onOpenRequest={onOpenRequest}
          />
        </ol>
      );
    }

    case 'awaiting_payer':
      return (
        <ol className="flex flex-col">
          <ActiveStep
            title="Check the status now"
            lead="Check status:"
            body={`The agent looks at ${portal} right now instead of waiting for the next check. In this prototype that brings ${snapshot.payerName}'s answer in.`}
            changes={[{ field: 'Request', from: 'Waiting on payer', to: 'Checked just now' }]}
            button="Check status"
            onRun={() => actions.simulateReply(agentCase.recordId)}
            onOpenRequest={onOpenRequest}
          />
        </ol>
      );

    case 'submitting':
      return (
        <div className="flex flex-col gap-3">
          <p className="text-[13px] leading-[21px] text-fg-secondary">Nothing for you to do. The agent is in the portal now.</p>
          <SubmitProgress agentCase={agentCase} />
          <button
            type="button"
            onClick={onOpenRequest}
            className="inline-flex items-center gap-1.5 self-start text-[13px] text-primary underline hover:no-underline"
          >
            <MonitorPlay className="h-4 w-4" strokeWidth={1.75} />
            Watch it in the agent's browser
          </button>
        </div>
      );

    case 'assembling':
      return <Idle busy>Nothing for you to do.</Idle>;

    case 'p2p_requested':
      return <Idle>Nothing for you to do.</Idle>;

    case 'approved': {
      const draft = state.smsDrafts[snapshot.patientName];
      const openThread = () => actions.openComm('sms', { threadId: snapshot.patientName });
      switch (agentCase.patientNotice) {
        case 'drafted':
          return (
            <ol className="flex flex-col">
              <ActiveStep
                title="Tell the patient"
                lead="Text ready:"
                body={draft ? `“${draft.text}”` : `A text to ${first} about scheduling is ready to review.`}
                changes={[{ field: 'Patient text', from: 'Drafted', to: 'Sent' }]}
                button="Review and send"
                onRun={openThread}
                onOpenRequest={onOpenRequest}
              />
            </ol>
          );
        case 'sent':
          return <Idle busy>Nothing for you to do. The text is sent, and the agent tells you when {first} replies.</Idle>;
        case 'replied':
          return (
            <ol className="flex flex-col">
              <ActiveStep
                title="Move to Ready To Schedule"
                lead="Ready to schedule:"
                body={`${first} replied and is ready to schedule.`}
                changes={[{ field: 'State', from: record.state, to: 'Ready To Schedule' }]}
                button="Move to Ready To Schedule"
                onRun={() => actions.markReadyToSchedule(agentCase.recordId)}
                onOpenRequest={onOpenRequest}
              />
              <SlimStep label={`Read ${first}'s reply`} button="View text" onRun={openThread} />
            </ol>
          );
        case 'scheduled':
          return (
            <ol className="flex flex-col">
              <DoneStep label="Move to Ready To Schedule" result="Done" />
            </ol>
          );
        default:
          return <Idle>Nothing for you to do. The agent recorded the authorization.</Idle>;
      }
    }

    default:
      return <Idle>Nothing needs you.</Idle>;
  }
}
