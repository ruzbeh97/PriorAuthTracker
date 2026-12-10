import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, ArrowUpRight, Check, ChevronDown, ChevronUp, CircleAlert, Clock, FileText, X } from 'lucide-react';
import { useAgent } from '../agent/agentStore';
import { Composer } from '../agent2/AgentChat';
import Conversation from './Conversation';
import { connectionBroken, firstName, formatWhen, portalById } from '../agent/scripts';
import type { AgentCase, MemberIssue, QuestionIssue } from '../agent/types';
import { AgentChip } from '../agent/ui';
import { dueLabel } from '../agent3/alerts';
import { AUTH_AGENT_NAME, useVoice } from '../agent/voice';
import { actorOf, draftName, isLogEvent, nextStep } from '../agent3/model';
import { afterNext } from '../agent5/model';
import { extensionRequestFor } from '../agent4/attention';
import Decide, { PRIMARY as BIG_PRIMARY, QUIET as BIG_QUIET, SECONDARY as BIG_SECONDARY } from '../agent7/Decide';
import { chipOf } from '../agent7/model';
import { Mark } from '../agent7/parts';
import { headlineOf, type Entry } from './model';
import { hasSplitDashboard, usePrototypeVersion } from '../prototypeVersion';
import { Who, WhoName } from './parts';
import ReviewModal from './ReviewModal';
import { PortalStatus, ReadFields, SourceExcerpt, type Field } from './Source';

// One request, worked where it is listed. Beside the split view's list it is one column that reads top to
// bottom: what is being asked, the evidence for it, and the control that answers it directly underneath.
// Opened in a row of the queue table it is laid out as Agent 6's rows are: where it stands on the left, and
// the step to take on the right.

const small = (classes: string) => classes.replace('h-9', 'h-8').replace('px-4', 'px-3').replace('text-sm', 'text-[13px]');
const PRIMARY = small(BIG_PRIMARY);
const SECONDARY = small(BIG_SECONDARY);
const QUIET = small(BIG_QUIET);
/** Agent 7's decision card is shared with older versions, which keep its larger buttons. */
const SMALL_DECIDE = '[&_button.rounded-full]:h-8 [&_button.rounded-full]:px-3 [&_button.rounded-full]:text-[13px] [&_input]:h-8';
const FIELD =
  'h-8 min-w-0 rounded-lg border border-black/15 bg-white px-3 text-sm text-text-primary outline-none placeholder:text-text-secondary focus:border-primary';
const NOTE = 'text-[13px] leading-5 text-text-secondary';
const LABEL = 'text-xs font-medium text-text-secondary';
const BOX = 'flex flex-col gap-3 rounded-lg border border-outline bg-white p-3';

const DUE_TONE = {
  late: 'bg-[#fde8e7] text-[#b3261e]',
  day: 'bg-[#fde8e7] text-[#b3261e]',
  soon: 'bg-[#fff4d6] text-[#8a5a00]',
  later: 'bg-surface-variant text-text-secondary',
} as const;

/** What a request opened in a table row puts above and below its evidence, in the left column. */
interface RowFrame {
  top: ReactNode;
  bottom: ReactNode;
  /** Only the step to take, for a list elsewhere that already names the request and says where it stands. */
  actionOnly?: boolean;
}

const RowFrameContext = createContext<RowFrame | null>(null);

/** The step to take, as Agent 6 draws it: the agent's mark on the left, and a card holding the step. */
function ActionStep({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[20px_minmax(0,1fr)] gap-2">
      <span className="pt-0.5">
        <Mark size={20} live />
      </span>
      <div className="min-w-0">
        <p className="mb-0.5 text-sm font-semibold leading-[21px] text-fg-primary">{title}</p>
        <div className="flex flex-col gap-2 rounded-lg border border-primary/35 bg-[#f1f3fe] px-3 pb-3 pt-2 shadow-[0px_2px_8px_0px_rgba(17,50,238,0.14)]">
          {children}
        </div>
      </div>
    </div>
  );
}

/**
 * Lays a request out. In a table row the evidence goes on the left and the step on the right. Beside the
 * split view's list they stack, evidence first.
 */
function Columns({ evidence, title, actions, more }: { evidence?: ReactNode; title?: string; actions: ReactNode; more?: ReactNode }) {
  const frame = useContext(RowFrameContext);
  if (!frame) {
    return (
      <>
        {evidence}
        {actions}
        {more}
      </>
    );
  }
  if (frame.actionOnly) {
    return (
      <div aria-label="Suggested actions" className="min-w-0">
        {title ? <ActionStep title={title}>{actions}</ActionStep> : actions}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-6 @min-[860px]:flex-row">
      <div className="flex min-w-0 max-w-[560px] flex-1 flex-col gap-3">
        {frame.top}
        {evidence}
        {more}
        {frame.bottom}
      </div>
      <div aria-label="Suggested actions" className="min-w-0 flex-1">
        {title ? <ActionStep title={title}>{actions}</ActionStep> : actions}
      </div>
    </div>
  );
}

function Buttons({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-2">{children}</div>;
}

/** Detail that explains a decision without being needed to make it, folded away until it is asked for. */
function More({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const Chevron = open ? ChevronUp : ChevronDown;
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
        className="flex items-center gap-1 self-start text-xs font-medium text-text-secondary hover:text-text-primary"
      >
        {label}
        <Chevron className="h-3.5 w-3.5" strokeWidth={1.75} />
      </button>
      {open && children}
    </div>
  );
}

const DRAFTED_LABEL = /request form$|precertification form$|appeal letter/i;

function Draft({ entry }: { entry: Entry }) {
  const { state, actions, level } = useAgent();
  /** The review is open, on the packet document it was opened from when there is one. */
  const [reviewing, setReviewing] = useState<{ focus?: string } | null>(null);
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState('');
  const [reference, setReference] = useState('');
  const { agentCase, record, criteria } = entry;
  const portal = portalById(agentCase.portalId);
  const connected = state.setup.portals.includes(portal.id);
  const failing = connected && connectionBroken(state.setup, portal.id);
  const what = draftName(agentCase);
  const edited = Object.keys(agentCase.draftEdits ?? {}).length;

  const evidence = (
      <div className={BOX}>
        <div className="flex flex-col gap-1.5">
          <p className={LABEL}>
            {agentCase.snapshot.payerName} criteria · {criteria.filter((row) => row.met).length} of {criteria.length} met
          </p>
          <ul className="flex flex-col gap-1.5">
            {criteria.map((row) => (
              <li key={row.id} className="flex items-start gap-2 text-[13px] leading-5">
                {row.met ? (
                  <Check className="mt-0.5 h-4 w-4 shrink-0 rounded-full bg-[#256b2a] p-0.5 text-white" strokeWidth={3} />
                ) : (
                  <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#8a5a00]" strokeWidth={2} />
                )}
                <span className="min-w-0">
                  <span className="text-text-primary">{row.label}</span>
                  <span className={row.met ? 'text-text-secondary' : 'font-medium text-[#8a5a00]'}>
                    {row.met ? ` · ${row.evidence ?? 'Documented'}` : ' · Not in the chart'}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className="flex flex-col gap-1.5 border-t border-outline pt-3">
          <p className={LABEL}>
            What goes to {portal.name} · {agentCase.packet.length} documents
            {edited > 0 ? ' · You edited the wording' : ''}
          </p>
          <ul className="flex flex-wrap gap-1.5">
            {agentCase.packet.map((label) => {
              const drafted = DRAFTED_LABEL.test(label);
              return (
                <li key={label}>
                  <button
                    type="button"
                    onClick={() => setReviewing({ focus: label })}
                    title={`Open ${label} · ${drafted ? `Written by the ${AUTH_AGENT_NAME}` : 'From the chart, unchanged'}`}
                    className={`inline-flex h-6 items-center gap-1 rounded-md border px-1.5 text-xs transition-colors ${
                      drafted
                        ? 'border-[#bfdcf6] bg-[#f3f8fe] text-[#1f5f99] hover:border-[#8fc0ec] hover:bg-[#e6f1fc]'
                        : 'border-outline bg-white text-text-primary hover:border-black/25 hover:bg-surface-variant'
                    } ${label === agentCase.packetAdded ? 'ring-1 ring-primary' : ''}`}
                  >
                    {drafted ? <Mark size={12} /> : <FileText className="h-3 w-3 text-text-secondary" strokeWidth={1.75} />}
                    {label}
                    {label === agentCase.packetAdded && <span className="font-medium text-primary">· Added</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
  );

  const controls = (
    <>
      {asking ? (
        <div className="flex flex-col gap-2">
          <textarea
            autoFocus
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="What should change? For example: add the 10/21 X-ray report."
            rows={2}
            aria-label="What the agent should change"
            className="w-full resize-none rounded-lg border border-black/15 bg-white px-3 py-2 text-sm leading-5 text-text-primary outline-none placeholder:text-text-secondary focus:border-primary"
          />
          <Buttons>
            <button type="button" disabled={!note.trim()} onClick={() => actions.sendBack(agentCase.recordId, note.trim())} className={PRIMARY}>
              Send back to the agent
            </button>
            <button type="button" onClick={() => setAsking(false)} className={SECONDARY}>
              Cancel
            </button>
          </Buttons>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <p className={NOTE}>
            {level === 1
              ? `On Assist you file this in ${portal.name} yourself, then mark it submitted so the agent can watch for the answer.`
              : failing
                ? `The sign-in to ${portal.name} is failing, so nothing can be sent until it is reconnected.`
                : connected
                  ? `Approving lets the agent file this in ${portal.name}. Nothing is sent until you approve.`
                  : `${portal.name} is not connected, so the agent cannot submit this yet.`}
          </p>
          {level === 1 && (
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
          )}
          <Buttons>
            {level !== 1 &&
              (connected && !failing ? (
                <button
                  type="button"
                  data-tour="agent-approve"
                  onClick={() => actions.approve(agentCase.recordId, { paced: false })}
                  className={PRIMARY}
                >
                  {agentCase.round === 'appeal' ? 'Approve and send appeal' : 'Approve and submit'}
                </button>
              ) : (
                <button type="button" onClick={() => actions.openSetup(1)} className={PRIMARY}>
                  {failing ? 'Reconnect' : 'Connect'} {portal.name}
                </button>
              ))}
            <button type="button" onClick={() => setReviewing({})} className={SECONDARY}>
              Read or edit the {what}
            </button>
            <button type="button" onClick={() => setAsking(true)} className={QUIET}>
              Ask for changes
            </button>
          </Buttons>
        </div>
      )}
      {reviewing && <ReviewModal agentCase={agentCase} record={record} focus={reviewing.focus} onClose={() => setReviewing(null)} />}
    </>
  );

  const title = level === 1 ? 'File it in the portal' : agentCase.round === 'appeal' ? 'Approve and send the appeal' : 'Approve and submit';
  return <Columns evidence={evidence} title={title} actions={controls} />;
}

function Question({ agentCase, issue }: { agentCase: AgentCase; issue: QuestionIssue }) {
  const { actions } = useAgent();
  const [score, setScore] = useState('');
  const [documented, setDocumented] = useState(false);
  const { patientName, payerName, provider } = agentCase.snapshot;
  const portal = portalById(agentCase.portalId).name;
  const value = Number(score);
  // The payer's question states the scale, so the answer is held to it rather than to a fixed range.
  const max = Number(/\b0 to (\d+)\b/.exec(issue.question)?.[1] ?? 100);
  const valid = score.trim() !== '' && Number.isFinite(value) && value >= 0 && value <= max;
  const row = useContext(RowFrameContext);
  const asked = (
    <div className="flex flex-col gap-1 bg-[#fde8e7] px-3 py-2.5">
      <p className="text-xs font-medium text-[#b3261e]">
        {payerName} asks, in {portal}
      </p>
      <p className="text-[13px] leading-5 text-[#5c1512]">“{issue.question}”</p>
    </div>
  );
  const answer = (
        <div className={`flex flex-col gap-2.5 ${row ? '' : 'p-3'}`}>
          <label className="flex flex-col gap-1">
            <span className={LABEL}>
              Your answer: {issue.measure} at evaluation, 0 to {max}
            </span>
            <input
              value={score}
              inputMode="decimal"
              onChange={(event) => setScore(event.target.value.replace(/[^\d.]/g, ''))}
              placeholder="Score"
              aria-invalid={score.trim() !== '' && !valid}
              className={`${FIELD} w-32 tabular-nums`}
            />
            {score.trim() !== '' && !valid && <span className="text-xs text-[#b3261e]">The scale runs from 0 to {max}.</span>}
          </label>
          <label className="flex items-start gap-2 text-[13px] leading-5 text-text-primary">
            <input type="checkbox" checked={documented} onChange={(event) => setDocumented(event.target.checked)} className="mt-1 accent-primary" />
            This score is documented in {firstName(patientName)}'s chart or intake form
          </label>
          <Buttons>
            <button type="button" disabled={!valid || !documented} onClick={() => actions.answerQuestion(agentCase.recordId, score)} className={PRIMARY}>
              Answer and submit
            </button>
          </Buttons>
        </div>
  );
  const fallback = (
        <div className={`flex flex-col gap-1.5 ${row ? 'border-t border-primary/20 pt-2.5' : 'border-t border-outline bg-[#fafafa] px-3 py-2.5'}`}>
          <p className={LABEL}>No score to give?</p>
          <Buttons>
            <button type="button" onClick={() => actions.askProvider(agentCase.recordId)} className={SECONDARY}>
              Ask {provider}
            </button>
            <button type="button" onClick={() => actions.submitNotCollected(agentCase.recordId)} className={QUIET}>
              Submit as “Not collected”
            </button>
          </Buttons>
          <p className="text-xs leading-4 text-text-secondary">{issue.fallback}</p>
        </div>
  );
  const note = (
      <p className={NOTE}>
        The agent doesn't estimate clinical answers, because {payerName} can audit each one against the chart. The request is saved as a draft
        in {portal}. <span className="text-text-primary">Nothing was submitted.</span>
      </p>
  );
  const tried = (
      <More label={`What the agent already tried (${issue.answered.length} answered, 1 not found)`}>
        <ol className="flex flex-col gap-1.5">
          {issue.answered.map((row) => (
            <li key={row.question} className="flex items-start gap-2 text-xs leading-4 text-text-secondary">
              <Check className="mt-px h-3.5 w-3.5 shrink-0 rounded-full bg-[#256b2a] p-0.5 text-white" strokeWidth={3} />
              <span>
                {row.question}: <span className="text-text-primary">{row.answer}</span> · {row.source}
              </span>
            </li>
          ))}
          <li className="flex items-start gap-2 text-xs leading-4 text-text-secondary">
            <X className="mt-px h-3.5 w-3.5 shrink-0 rounded-full bg-[#b3261e] p-0.5 text-white" strokeWidth={3} />
            <span>
              Looked for a {issue.measure} in the {issue.checked.join(', ')}. <span className="text-text-primary">None recorded.</span>
            </span>
          </li>
        </ol>
      </More>
  );

  if (row) {
    return (
      <Columns
        evidence={
          <>
            <div className="overflow-hidden rounded-lg border border-outline bg-white">{asked}</div>
            {note}
            {tried}
          </>
        }
        title="Answer and submit"
        actions={
          <>
            {answer}
            {fallback}
          </>
        }
      />
    );
  }
  return (
    <>
      <div className="flex flex-col overflow-hidden rounded-lg border border-outline bg-white">
        {asked}
        {answer}
        {fallback}
      </div>
      {note}
      {tried}
    </>
  );
}

function Member({ agentCase, issue }: { agentCase: AgentCase; issue: MemberIssue }) {
  const { actions } = useAgent();
  const [memberId, setMemberId] = useState(issue.foundId);
  const portal = portalById(agentCase.portalId).name;
  const { patientName } = agentCase.snapshot;
  const row = useContext(RowFrameContext);
  const said = (
    <div className="flex flex-col gap-1 bg-[#fde8e7] px-3 py-2.5">
      <p className="text-xs font-medium text-[#b3261e]">What {portal} said</p>
      <p className="text-[13px] leading-5 text-[#5c1512]">“{issue.portalMessage}”</p>
    </div>
  );
  const found = (
    <p className="text-[13px] leading-5 text-text-primary">
      Searching by name and date of birth, the agent found {patientName} under member ID{' '}
      <span className="font-medium tabular-nums">{issue.foundId}</span>, {issue.foundPlan}, active from {issue.coverageStart}.
    </p>
  );
  const fix = (
    <>
          <label className="flex flex-col gap-1">
            <span className={LABEL}>Member ID to submit with</span>
            <input value={memberId} onChange={(event) => setMemberId(event.target.value)} className={`${FIELD} w-48 tabular-nums`} />
          </label>
          <Buttons>
            <button type="button" disabled={!memberId.trim()} onClick={() => actions.fixMemberId(agentCase.recordId, memberId)} className={PRIMARY}>
              Update and resubmit
            </button>
            <button type="button" onClick={() => actions.askFrontDesk(agentCase.recordId)} className={SECONDARY}>
              Ask the front desk for the card
            </button>
          </Buttons>
    </>
  );
  const note = (
      <p className={NOTE}>
        A new member ID usually means a new card. The agent doesn't change insurance details on its own, because a request filed under the
        wrong member gets denied. <span className="text-text-primary">Nothing was submitted.</span>
      </p>
  );
  const tried = (
      <More label="What the agent already tried">
        <p className="text-xs leading-4 text-text-secondary">
          Searched member ID <span className="tabular-nums text-text-primary">{issue.triedId}</span> with the date of birth on file: no active
          coverage. Then searched by name and date of birth, which found the ID above.
        </p>
      </More>
  );

  if (row) {
    return (
      <Columns
        evidence={
          <>
            <div className="overflow-hidden rounded-lg border border-outline bg-white">{said}</div>
            {found}
            {note}
            {tried}
          </>
        }
        title="Update the member ID"
        actions={fix}
      />
    );
  }
  return (
    <>
      <div className="flex flex-col overflow-hidden rounded-lg border border-outline bg-white">
        {said}
        <div className="flex flex-col gap-2.5 p-3">
          {found}
          {fix}
        </div>
      </div>
      {note}
      {tried}
    </>
  );
}

/** The payer's answer where it is decided on: the original with the agent's reading marked, and the reading open to correction. */
function PayerAnswer({ agentCase, hide, fallbackStatus, fallbackFields }: { agentCase: AgentCase; hide: string[]; fallbackStatus: string; fallbackFields: Field[] }) {
  const { state, actions } = useAgent();
  const message = state.messages.find((entry) => entry.id === agentCase.sourceId);
  const fields = message?.agentRead?.fields ?? fallbackFields;
  const rest = fields.filter((field) => !hide.includes(field.label));
  return (
    <>
      {message ? <SourceExcerpt message={message} fields={fields} /> : <PortalStatus agentCase={agentCase} status={fallbackStatus} />}
      {fields.length > 0 && (
        <div className="flex flex-col gap-1.5">
          {rest.length > 0 && <p className={LABEL}>What the agent read from it</p>}
          <ReadFields
            fields={fields}
            hide={hide}
            corrected={message?.agentRead?.corrected}
            onSave={(changed) => actions.correctReading({ recordId: agentCase.recordId }, changed)}
          />
        </div>
      )}
    </>
  );
}

function Denied({ agentCase }: { agentCase: AgentCase }) {
  const { actions } = useAgent();
  const { snapshot } = agentCase;
  const evidence = (
    <>
      <PayerAnswer
        agentCase={agentCase}
        hide={['Decision', 'Reason']}
        fallbackStatus={`Denied: ${agentCase.denialReason ?? 'no reason given'}`}
        fallbackFields={agentCase.denialReason ? [{ label: 'Reason', value: agentCase.denialReason }] : []}
      />
      {agentCase.recommendation && (
        <p className="rounded-lg bg-[#f6f7ff] px-3 py-2.5 text-[13px] leading-5 text-text-primary">
          <span className="font-medium">The agent suggests: </span>
          {agentCase.recommendation}
        </p>
      )}
    </>
  );
  const controls = (
      <div className="flex flex-col gap-2">
        <Buttons>
          <button type="button" onClick={() => actions.chooseDenialPath(agentCase.recordId, 'appeal')} className={PRIMARY}>
            Draft an appeal
          </button>
          <button type="button" onClick={() => actions.chooseDenialPath(agentCase.recordId, 'p2p')} className={SECONDARY}>
            Request peer-to-peer
          </button>
        </Buttons>
        <p className={NOTE}>
          The agent writes the appeal and brings it back to you before it is sent. A peer-to-peer gives {snapshot.provider} a task
          to pick a time with {snapshot.payerName}.
        </p>
      </div>
  );
  return <Columns evidence={evidence} title="Appeal or ask for a peer-to-peer" actions={controls} />;
}

function Confirm({ agentCase }: { agentCase: AgentCase }) {
  const { actions } = useAgent();
  const patch = agentCase.proposed?.patch;
  const fallback: Field[] = [
    ...(patch?.authNumber ? [{ label: 'Authorization number', value: patch.authNumber }] : []),
    ...(patch?.startDate && patch?.endDate ? [{ label: 'Valid', value: `${patch.startDate} to ${patch.endDate}` }] : []),
  ];
  return (
    <Columns
      evidence={
        <PayerAnswer
          agentCase={agentCase}
          hide={['Decision']}
          fallbackStatus={`Approved${patch?.authNumber ? ` · Authorization ${patch.authNumber}` : ''}`}
          fallbackFields={fallback}
        />
      }
      title="Confirm and record"
      actions={
      <div className="flex flex-col gap-2">
        <Buttons>
          <button type="button" onClick={() => actions.confirmUpdate(agentCase.recordId)} className={PRIMARY}>
            Confirm and record
          </button>
        </Buttons>
        <p className={NOTE}>
          Nothing is on the tracker yet. Confirming records the authorization as read above
          {agentCase.round === 'extension' ? '.' : ` and drafts the text that tells ${firstName(agentCase.snapshot.patientName)}.`}
        </p>
      </div>
      }
    />
  );
}

function Extension({ entry }: { entry: Entry }) {
  const { actions } = useAgent();
  const { agentCase, record } = entry;
  const request = extensionRequestFor(record);
  return (
    <Columns
      evidence={
      <dl className={`${BOX} !gap-1`}>
        {[
          ['Where it stands', agentCase.extensionDue ?? `${request.visitsUsed} of ${request.visitsAuthorized} visits used`],
          ['The agent will ask for', `${request.visits} more visits`],
          ['Through', request.endDate],
        ].map(([label, value]) => (
          <div key={label} className="flex gap-3 text-[13px] leading-5">
            <dt className="w-[148px] shrink-0 text-text-secondary">{label}</dt>
            <dd className="font-medium tabular-nums text-text-primary">{value}</dd>
          </div>
        ))}
      </dl>
      }
      title="Ask for an extension"
      actions={
      <div className="flex flex-col gap-2">
        <Buttons>
          <button
            type="button"
            onClick={() => actions.extend(agentCase.recordId, request, { said: 'You asked for an extension request' })}
            className={PRIMARY}
          >
            Draft the extension
          </button>
        </Buttons>
        <p className={NOTE}>The agent writes the request to {agentCase.snapshot.payerName} and brings it to you before anything is sent.</p>
      </div>
      }
    />
  );
}

function PatientText({ agentCase }: { agentCase: AgentCase }) {
  const { state, actions } = useAgent();
  const { patientName } = agentCase.snapshot;
  const first = firstName(patientName);
  const draft = state.smsDrafts[patientName];
  const [text, setText] = useState(draft?.text ?? '');
  const openThread = () => actions.openComm('sms', { threadId: patientName });

  if (agentCase.patientNotice === 'replied') {
    const reply = [...state.messages].reverse().find((message) => message.channel === 'sms' && message.direction === 'in' && message.threadId === patientName);
    return (
      <Columns
        evidence={
          reply && (
          <div className="flex flex-col gap-1">
            <p className={LABEL}>
              {first} replied · {formatWhen(reply.receivedAt)}
            </p>
            <p className="self-start rounded-2xl rounded-bl-md bg-surface-variant px-3 py-2 text-[13px] leading-5 text-text-primary">{reply.body.join(' ')}</p>
          </div>
          )
        }
        title="Move to Ready To Schedule"
        actions={
        <Buttons>
          <button type="button" onClick={() => actions.markReadyToSchedule(agentCase.recordId)} className={PRIMARY}>
            Move to Ready To Schedule
          </button>
          <button type="button" onClick={openThread} className={SECONDARY}>
            Open the conversation
          </button>
        </Buttons>
        }
      />
    );
  }

  return (
    <Columns
      title={`Text ${first}`}
      actions={
    <>
      <label className="flex flex-col gap-1">
        <span className={LABEL}>Text to {first}, written by the agent. Change it if you like.</span>
        <textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          rows={3}
          className="w-full resize-none rounded-2xl rounded-bl-md border border-[#dfe3fb] bg-[#eef1fe] px-3 py-2 text-[13px] leading-5 text-text-primary outline-none [field-sizing:content] focus:border-primary"
        />
      </label>
      <div className="flex flex-col gap-2">
        <Buttons>
          <button type="button" disabled={!text.trim()} onClick={() => actions.sendSms(patientName, text.trim())} className={PRIMARY}>
            Send text to {first}
          </button>
          <button type="button" onClick={openThread} className={QUIET}>
            Open the conversation
          </button>
        </Buttons>
        <p className={NOTE}>The text has no clinical detail. The agent tells you when {first} replies.</p>
      </div>
    </>
      }
    />
  );
}

function Log({ agentCase }: { agentCase: AgentCase }) {
  const { actions } = useAgent();
  const say = useVoice();
  const events = agentCase.events.filter(isLogEvent);
  if (events.length === 0) return null;
  return (
    <More label={`What happened on this request (${events.length})`}>
      <ol className="flex flex-col gap-2">
        {[...events].reverse().map((entry) => (
          <li key={entry.id} className="flex items-start gap-2">
            <span className="mt-px">
              <Who actor={actorOf(entry)} size={16} />
            </span>
            <span className="min-w-0 flex-1 text-xs leading-4 text-text-primary">
              {say(entry.text)}
              {entry.sourceId && (
                <button type="button" onClick={() => actions.openSource(entry.sourceId!)} className="ml-1 font-medium text-primary hover:underline">
                  View source
                </button>
              )}
            </span>
            <span className="shrink-0 text-[11px] leading-4 text-text-secondary">{formatWhen(entry.at)}</span>
          </li>
        ))}
      </ol>
    </More>
  );
}

function eyebrowOf(entry: Entry): string {
  const { agentCase } = entry;
  if (entry.kind) return `${AUTH_AGENT_NAME} asks`;
  switch (entry.holder) {
    case 'payer':
      return `With ${agentCase.snapshot.payerName}`;
    case 'others':
      return `With ${agentCase.task?.assignedTo ?? agentCase.snapshot.provider}`;
    case 'patient':
      return `With ${firstName(agentCase.snapshot.patientName)}`;
    default:
      return `With the ${AUTH_AGENT_NAME}`;
  }
}

function Body({ entry }: { entry: Entry }) {
  const { agentCase } = entry;
  switch (entry.kind) {
    case 'draft':
      return <Draft key={agentCase.recordId} entry={entry} />;
    case 'stopped':
      if (!agentCase.issue) return <Columns actions={<div className={SMALL_DECIDE}><Decide item={entry} /></div>} />;
      return agentCase.issue.kind === 'clinical_question' ? (
        <Question key={agentCase.recordId} agentCase={agentCase} issue={agentCase.issue} />
      ) : (
        <Member key={agentCase.issue.triedId} agentCase={agentCase} issue={agentCase.issue} />
      );
    case 'denied':
      return <Denied agentCase={agentCase} />;
    case 'confirm':
      return <Confirm agentCase={agentCase} />;
    case 'extension':
      return <Extension entry={entry} />;
    case 'patient':
      return <PatientText key={`${agentCase.recordId}-${agentCase.patientNotice}`} agentCase={agentCase} />;
    default:
      return <Columns actions={<div className={SMALL_DECIDE}><Decide item={entry} /></div>} />;
  }
}

const LINK = 'text-primary underline decoration-primary/40 underline-offset-2 hover:decoration-primary';

/** The bottom of an opened row's left column, as Agent 6 has it: what comes next, and links to the steps so far and the request's page. */
function RowFooter({ entry, next, onNext, onOpenRequest }: { entry: Entry; next: Entry | null; onNext: () => void; onOpenRequest: () => void }) {
  const { state, actions, level } = useAgent();
  const say = useVoice();
  // Agent 6.2 leaves the jump to the next decision off a request that needs nothing from the authorizer.
  const quietStep = hasSplitDashboard(usePrototypeVersion().version);
  const [logOpen, setLogOpen] = useState(false);
  const { agentCase } = entry;
  const events = agentCase.events.filter(isLogEvent).reverse();
  const Chevron = logOpen ? ChevronUp : ChevronDown;
  return (
    <>
      <div className="flex flex-col gap-0.5">
        <h3 className="text-[13px] font-medium leading-[21px] text-fg-secondary">What to do next</h3>
        <p className="text-[13px] leading-[21px] text-[#5c5c5c]">{say(afterNext(nextStep(agentCase, state.setup, level, { plain: true })))}</p>
      </div>
      {entry.section !== 'needs' && next && !quietStep && (
        <button type="button" onClick={onNext} className={`${SECONDARY} self-start`}>
          Next that needs you: {next.agentCase.snapshot.patientName}
          <ArrowRight className="h-4 w-4" strokeWidth={2} />
        </button>
      )}
      <p className="flex flex-wrap items-center gap-x-5 gap-y-1">
        {events.length > 0 && (
          <button type="button" onClick={() => setLogOpen((before) => !before)} aria-expanded={logOpen} className={`inline-flex items-center gap-1 text-[13px] ${LINK}`}>
            Steps so far ({events.length})
            <Chevron className="h-3.5 w-3.5" strokeWidth={2} />
          </button>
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
      {logOpen && (
        <ol className="flex flex-col rounded-lg border border-black/10 bg-white p-3">
          {events.map((event, index) => (
            <li key={event.id} className="relative flex items-start gap-2.5 pb-3 last:pb-0">
              {index < events.length - 1 && <span className="absolute bottom-0 left-[10px] top-[22px] w-px bg-black/10" aria-hidden="true" />}
              <Who actor={actorOf(event)} size={20} />
              <div className="min-w-0 flex-1">
                <p className="text-[13px] leading-5 text-fg-primary">
                  {say(event.text)}
                  {event.sourceId && (
                    <button type="button" onClick={() => actions.openSource(event.sourceId!)} className="ml-1.5 font-medium text-primary hover:underline">
                      View source
                    </button>
                  )}
                </p>
                <p className="text-xs leading-4 text-fg-tertiary">
                  <WhoName actor={actorOf(event)} /> · {formatWhen(event.at)}
                </p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}

const ACTION_ONLY: RowFrame = { top: null, bottom: null, actionOnly: true };

/** The step to take on a request, as an opened row of the queue table draws it, so a request can be worked where another list names it. */
export function RequestAction({ entry }: { entry: Entry }) {
  return (
    <RowFrameContext.Provider value={ACTION_ONLY}>
      <Body entry={entry} />
    </RowFrameContext.Provider>
  );
}

export default function RequestPane({
  entry,
  next,
  onNext,
  onOpenRequest,
  onPin,
  inline = false,
}: {
  entry: Entry;
  /** The next request that waits on the authorizer, offered once this one no longer does. */
  next: Entry | null;
  onNext: () => void;
  onOpenRequest: (recordId: string) => void;
  /** Keeps this request on screen once it is being worked, so acting on it doesn't swap it for the next one. */
  onPin: () => void;
  /** Opened in a row of the queue table, which already names the request, and laid out as Agent 6's rows are. */
  inline?: boolean;
}) {
  const say = useVoice();
  const panel = useRef<HTMLDivElement>(null);
  const { agentCase } = entry;
  const { snapshot } = agentCase;
  const chip = chipOf(entry);
  const waiting = entry.section === 'needs';
  const quietStep = hasSplitDashboard(usePrototypeVersion().version);
  const due =
    entry.due && entry.urgency && entry.urgency !== 'later' ? (
      <p className={`flex items-start gap-2 rounded-lg px-3 py-2 text-[13px] leading-5 ${DUE_TONE[entry.urgency]}`}>
        <Clock className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2} />
        <span>
          <span className="font-medium">{dueLabel(entry.due.due)}: </span>
          {say(entry.due.headline)}
        </span>
      </p>
    ) : null;

  // Opening a request should not leave its step below the fold.
  useEffect(() => {
    if (inline) panel.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [inline]);

  if (inline) {
    return (
      <div
        ref={panel}
        data-tour="agent-case"
        role="region"
        aria-label={`${snapshot.patientName} details`}
        onPointerDownCapture={onPin}
        onFocusCapture={onPin}
        // As wide as the room the table has, and pinned to its left edge, as Agent 6's open rows are.
        className="sticky left-0 w-[100cqw] scroll-mt-14 bg-[#fafafa] py-4 pl-[22px] pr-4 shadow-[inset_4px_0_0_0_#b9c4fb]"
      >
        <RowFrameContext.Provider
          value={{
            top: (
              <>
                {due}
                <p className="text-[13px] font-medium leading-5 text-text-primary">{say(headlineOf(entry))}</p>
              </>
            ),
            bottom: <RowFooter entry={entry} next={next} onNext={onNext} onOpenRequest={() => onOpenRequest(entry.id)} />,
          }}
        >
          <Body entry={entry} />
        </RowFrameContext.Provider>
      </div>
    );
  }

  return (
    <section
      data-tour="agent-case"
      aria-label={`${snapshot.patientName}, ${snapshot.service}`}
      onPointerDownCapture={onPin}
      onFocusCapture={onPin}
      className="flex min-h-0 min-w-0 flex-1 flex-col"
    >
      <header className="flex shrink-0 items-start gap-3 border-b border-outline px-5 py-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h2 className="text-base font-medium leading-6 text-text-primary">{snapshot.patientName}</h2>
            <AgentChip label={chip.label} tone={chip.tone} />
          </div>
          <p className="truncate text-[13px] leading-5 text-text-secondary">
            {snapshot.service} · {snapshot.payerName} · {snapshot.provider}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onOpenRequest(entry.id)}
          title="The request's own page: every document, the agent's browser, and a place to write to the agent"
          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-black/15 bg-white px-3 text-[13px] font-medium text-text-primary transition-colors hover:bg-black/5"
        >
          Open full request
          <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={2} />
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-[720px] flex-col gap-4 px-5 py-4">
          {due}

          <div className="flex flex-col gap-1">
            <p className={`text-xs font-medium uppercase tracking-wide ${waiting ? 'text-text-primary' : 'text-text-secondary'}`}>{eyebrowOf(entry)}</p>
            <p className="text-[17px] font-medium leading-6 text-text-primary">{headlineOf(entry)}</p>
          </div>

          <Body entry={entry} />

          {!waiting && next && !quietStep && (
            <button type="button" onClick={onNext} className={`${SECONDARY} self-start`}>
              Next that needs you: {next.agentCase.snapshot.patientName}
              <ArrowRight className="h-4 w-4" strokeWidth={2} />
            </button>
          )}

          <div className="border-t border-outline pt-3">
            <Log agentCase={agentCase} />
          </div>

          {quietStep && <Conversation agentCase={agentCase} />}
        </div>
      </div>

      {quietStep && <Composer agentCase={agentCase} width="[&>*]:mx-auto [&>*]:max-w-[696px]" />}
    </section>
  );
}
