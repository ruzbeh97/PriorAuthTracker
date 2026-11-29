import { createContext, useContext, useRef, useState, type ReactNode } from 'react';
import { useAgent, watchPhrase } from '../agent/agentStore';
import { SUBMIT_STEPS, firstName, portalById, submitStepLabels } from '../agent/scripts';
import type { AgentCase } from '../agent/types';
import { onDay } from '../agent4/schedule';
import { formatAuthDate } from '../utils';
import { Alert, Button, Emblem, Icon, IconButton, LinkButton, Modal, Spinner, TextArea, TextField } from './ui';
import type { WorkItem } from './work';

/** One field on the tracker that an option changes, shown before the authorizer commits to it. */
export interface Change {
  field: string;
  from?: string;
  to: string;
}

/** What an option will change, so nothing on the tracker moves as a surprise. */
export function Changes({ changes }: { changes: Change[] }) {
  if (changes.length === 0) return null;
  return (
    <dl className="flex flex-col gap-1">
      <dt className="ds-label-s text-fg-secondary">What Will Change</dt>
      {changes.map((change) => (
        <dd key={`${change.field}:${change.to}`} className="ds-body-s flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-fg-primary">
          {/* These sit on a tint as often as not, so they take the darker of the two greys. */}
          <span className="text-fg-secondary">{change.field}:</span>
          {change.from && (
            <>
              <span className="text-fg-secondary">{change.from}</span>
              <Icon name="arrow_forward" size={14} className="text-fg-secondary" />
              <span className="sr-only">changes to</span>
            </>
          )}
          <span className="font-medium">{change.to}</span>
        </dd>
      ))}
    </dl>
  );
}

/**
 * How much of an item's options to show. A routine item leads with the one the agent advises
 * (`main`) and keeps the rest (`rest`) one click away.
 */
type Show = 'all' | 'main' | 'rest';

const ShowContext = createContext<Show>('all');

export interface ActionsProps {
  item: WorkItem;
  /** True where the agent's browser is on screen, so a submission runs at a speed worth watching. */
  paced: boolean;
  show?: Show;
  /** Called as the authorizer takes an option, before the request moves on. */
  onActed?: () => void;
  /** Opens the recording at the point a submission stopped. */
  onWatchStop?: () => void;
  /** Opens the agent's browser while it submits. */
  onWatchLive?: () => void;
}

interface OptionProps {
  title: string;
  detail: string;
  /** The button that takes the option. */
  label: string;
  onRun: () => void;
  changes?: Change[];
  recommended?: boolean;
  /** Label for opening an option that needs something filled in first. */
  openLabel?: string;
  /** What the option needs filled in. A recommended option shows it at once. */
  children?: ReactNode;
  /** Says what is wrong with what was filled in, or nothing when the option can go ahead. */
  check?: () => string | null;
  /** Asked before an option that stops the agents raising something, since it is easy to regret. */
  confirm?: { title: string; body: string };
  /** Marks the button for the tour. */
  tour?: string;
}

/** One thing the authorizer can do. The one the agent advises stands out, and the rest are listed under it. */
function Option({ title, detail, label, onRun, changes = [], recommended, openLabel, children, check, confirm, tour }: OptionProps) {
  const [open, setOpen] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const show = useContext(ShowContext);
  if (show === (recommended ? 'rest' : 'main')) return null;

  const go = () => {
    const found = check?.() ?? null;
    setProblem(found);
    if (found) {
      body.current?.querySelector<HTMLElement>('input, textarea')?.focus();
      return;
    }
    if (confirm) setAsking(true);
    else onRun();
  };

  const question = asking && confirm && (
    <Modal
      title={confirm.title}
      onClose={() => setAsking(false)}
      width={440}
      footer={
        <>
          <Button onClick={() => setAsking(false)}>Cancel</Button>
          <Button
            kind="primary"
            data-autofocus
            onClick={() => {
              setAsking(false);
              onRun();
            }}
          >
            {label}
          </Button>
        </>
      }
    >
      <p className="ds-body-m text-fg-primary">{confirm.body}</p>
    </Modal>
  );

  const error = problem && (
    <p role="alert" className="ds-support text-ds-danger">
      {problem}
    </p>
  );

  if (recommended) {
    return (
      <div className="flex flex-col gap-3 rounded-xl border border-ds-accent/25 bg-ds-accent-5 p-4">
        <div className="flex flex-col gap-1">
          <p className="ds-label-s flex items-center gap-1.5 text-fg-accent">
            <Emblem size={16} />
            Recommended
          </p>
          <h4 className="ds-label-m text-pretty text-fg-primary">{title}</h4>
          <p className="ds-body-s text-fg-secondary">{detail}</p>
        </div>
        {children && (
          <div ref={body} className="flex flex-col gap-2">
            {children}
            {error}
          </div>
        )}
        <Changes changes={changes} />
        <div>
          <Button kind="primary" size="m" data-tour={tour} onClick={go}>
            {label}
          </Button>
        </div>
        {question}
      </div>
    );
  }

  const expands = !!children;
  return (
    <li className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-[180px] flex-1">
          <h4 className="ds-label-s text-fg-primary">{title}</h4>
          <p className="ds-body-s text-fg-tertiary">{detail}</p>
        </div>
        {!(expands && open) && (
          <Button data-tour={expands ? undefined : tour} onClick={expands ? () => setOpen(true) : go}>
            {expands ? openLabel ?? label : label}
          </Button>
        )}
      </div>
      {expands && open && (
        <div ref={body} className="flex flex-col gap-2">
          {children}
          {error}
          <Changes changes={changes} />
          <div className="flex items-center gap-2">
            <Button kind="primary" data-tour={tour} onClick={go}>
              {label}
            </Button>
            <Button
              onClick={() => {
                setOpen(false);
                setProblem(null);
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}
      {question}
    </li>
  );
}

/** The options that are not the recommended one. */
function Others({ children, lead = false }: { children: ReactNode; lead?: boolean }) {
  const show = useContext(ShowContext);
  if (show === 'main') return null;
  return (
    <div className="flex flex-col gap-2">
      {!lead && <h4 className="ds-label-s text-fg-secondary">Other Options</h4>}
      <ul className="flex flex-col divide-y divide-ds-line">{children}</ul>
    </div>
  );
}

/** Something to know before choosing, said once: with the advised option, not again with the rest. */
function Notice({ children }: { children: ReactNode }) {
  return useContext(ShowContext) === 'rest' ? null : <>{children}</>;
}

function sendChanges(item: WorkItem, portalName: string): Change[] {
  const { agentCase, record } = item;
  if (agentCase.round === 'appeal') return [{ field: 'Appeal', from: 'Drafted', to: `Sent to ${portalName}` }];
  if (agentCase.round === 'extension') return [{ field: 'Extension request', from: 'Drafted', to: `Sent to ${portalName}` }];
  return record.state === 'Auth Requested'
    ? [{ field: 'Request', from: 'Drafted', to: `Sent to ${portalName}` }]
    : [
        { field: 'State', from: record.state, to: 'Auth Requested' },
        { field: 'Request', from: 'Drafted', to: `Sent to ${portalName}` },
      ];
}

/** Sending a draft back with a note is on offer for every draft. */
function ChangeOption({ item, onActed }: ActionsProps) {
  const { actions } = useAgent();
  const [note, setNote] = useState('');
  return (
    <Option
      title="Ask the agent to change the draft"
      detail="Say what to add or fix. The agent redoes the draft and brings it back to you."
      openLabel="Ask for a Change"
      label="Send to Agent"
      changes={[{ field: 'Draft', from: 'Ready for review', to: 'Being revised' }]}
      check={() => (note.trim() ? null : 'Say what should change, so the agent knows what to redo.')}
      onRun={() => {
        onActed?.();
        actions.sendBack(item.id, note.trim());
        setNote('');
      }}
    >
      <TextArea
        label="What should change"
        name="change-note"
        value={note}
        onChange={(event) => setNote(event.target.value)}
        placeholder="Add the 10/21 X-ray report…"
        rows={2}
      />
    </Option>
  );
}

/**
 * A draft that waits for approval, and a submission the agent stopped partway. Both come down to
 * the same decision, so they offer the same options.
 */
function ReviewActions(props: ActionsProps) {
  const { item, paced, onActed, onWatchStop } = props;
  const { state, actions, level } = useAgent();
  const { agentCase, facts } = item;
  const { first, payer, provider } = facts;
  const issue = agentCase.issue;
  const portal = portalById(agentCase.portalId);
  const connected = state.setup.portals.includes(portal.id);
  const round = agentCase.round;
  const what = round === 'appeal' ? 'appeal' : round === 'extension' ? 'extension request' : 'request';
  const unmet = facts.criteria.length - facts.met;
  const stopped = agentCase.stage === 'blocked';
  const sends = sendChanges(item, portal.name);

  const [memberId, setMemberId] = useState(issue?.kind === 'member_not_found' ? issue.foundId : '');
  const [score, setScore] = useState('');
  const [documented, setDocumented] = useState(false);
  const [reference, setReference] = useState('');

  const act = (run: () => void) => () => {
    onActed?.();
    run();
  };

  const watch = stopped && onWatchStop && (
    <Notice>
      <LinkButton onClick={onWatchStop} className="self-start">
        <Icon name="play_circle" size={16} />
        Watch Where It Stopped
      </LinkButton>
    </Notice>
  );

  // On Assist the authorizer files the request, so the agent's part ends at the draft and the checks.
  if (level === 1 && !stopped) {
    const hint =
      issue?.kind === 'member_not_found'
        ? ` Use member ID ${issue.foundId}, the one ${facts.portal} has on file.`
        : issue?.kind === 'clinical_question'
          ? ` ${payer} will ask for the ${issue.measure}.`
          : '';
    return (
      <>
        <Option
          recommended
          title={`Submit it in ${portal.name}, then tell the agent`}
          detail={`On Assist you submit. File this ${what} with the agent’s packet, then give the agent the reference number so it can watch for the answer.${hint}`}
          label="I Submitted It"
          tour="agent-approve"
          changes={sends}
          onRun={act(() => actions.markSubmitted(item.id, reference))}
        >
          <TextField
            label="Portal reference number (optional)"
            name="portal-reference"
            spellCheck={false}
            value={reference}
            onChange={(event) => setReference(event.target.value)}
            placeholder="AET-R-4471902…"
            className="max-w-60"
          />
        </Option>
        <Others>
          <ChangeOption {...props} />
        </Others>
      </>
    );
  }

  if (!connected && !stopped) {
    return (
      <>
        <Notice>
          <Alert
            tone="warning"
            title={`${portal.name} is not connected`}
            actions={
              <Button kind="primary" onClick={() => actions.openSetup(1)}>
                Connect {portal.name}
              </Button>
            }
          >
            The agent cannot submit until the portal has a saved sign-in.
          </Alert>
        </Notice>
        <Others>
          <ChangeOption {...props} />
        </Others>
      </>
    );
  }

  const held =
    level !== 3 || stopped
      ? null
      : round === 'appeal'
        ? 'Autopilot holds appeals for your review.'
        : round === 'extension'
          ? 'Autopilot holds extension requests for your review, since more visits are a clinical call.'
          : issue
            ? 'Autopilot held this one. The agent found a problem that needs your decision before anything is sent.'
            : unmet > 0
              ? `Autopilot is holding this for you: ${unmet} ${unmet === 1 ? 'criterion is' : 'criteria are'} not met.`
              : null;
  const heldNote = held && (
    <Notice>
      <Alert tone="info">{held}</Alert>
    </Notice>
  );

  if (issue?.kind === 'member_not_found') {
    const idChange: Change = { field: 'Member ID', from: issue.triedId, to: memberId.trim() || issue.foundId };
    return (
      <>
        {heldNote}
        {watch}
        <Option
          recommended
          title={stopped ? 'Use this member ID and submit again' : 'Use the new member ID and submit'}
          detail="The agent files the request under the ID below and updates the tracker record to match."
          label={stopped ? 'Use This ID and Resubmit' : 'Use This ID and Submit'}
          tour="agent-approve"
          changes={[idChange, ...sends]}
          check={() => (memberId.trim() ? null : 'Enter the member ID to submit with.')}
          onRun={act(() =>
            stopped ? actions.fixMemberId(item.id, memberId) : actions.approve(item.id, { memberId, paced }),
          )}
        >
          <TextField
            label="Member ID to submit with"
            name="member-id"
            spellCheck={false}
            value={memberId}
            onChange={(event) => setMemberId(event.target.value)}
            className="max-w-60"
          />
        </Option>
        <Others>
          <Option
            title="Ask the front desk for the current card first"
            detail="The agent sends the front desk a task and submits as soon as the card is in."
            label="Ask the Front Desk"
            changes={[{ field: 'Task', to: 'New, assigned to the front desk' }]}
            onRun={act(() => actions.askFrontDesk(item.id))}
          />
          {!stopped && <ChangeOption {...props} />}
        </Others>
      </>
    );
  }

  if (issue?.kind === 'clinical_question') {
    const value = Number(score);
    const scoreProblem = () => {
      if (score.trim() === '' || !Number.isFinite(value) || value < 0 || value > 100) return 'Enter a score from 0 to 100.';
      if (!documented) return 'Confirm that the score is documented in the chart or intake form.';
      return null;
    };
    return (
      <>
        {heldNote}
        {watch}
        <Option
          recommended
          title={`Ask ${provider} for the score, then submit`}
          detail={`The agent sends ${provider} a task and submits the moment the score is recorded. Nothing else needs you.`}
          label={`Ask ${provider}`}
          tour="agent-approve"
          changes={[{ field: 'Task', to: `New, assigned to ${provider}` }]}
          onRun={act(() => actions.askProvider(item.id))}
        />
        <Others>
          <Option
            title="I have the score"
            detail={`Enter it if it is documented in ${first}’s chart or intake form. The agent submits right away.`}
            openLabel="Enter the Score"
            label="Answer and Submit"
            changes={[{ field: issue.measure, from: 'Not recorded', to: score.trim() || 'Your answer' }, ...sends]}
            check={scoreProblem}
            onRun={act(() =>
              stopped ? actions.answerQuestion(item.id, score) : actions.approve(item.id, { answer: score, paced }),
            )}
          >
            <TextField
              label={`${issue.measure} at evaluation (0 to 100)`}
              name="clinical-score"
              inputMode="decimal"
              value={score}
              onChange={(event) => setScore(event.target.value.replace(/[^\d.]/g, ''))}
              placeholder="42…"
              className="max-w-40"
            />
            <label className="ds-body-s flex min-h-7 cursor-pointer items-start gap-2 text-fg-primary">
              <input
                type="checkbox"
                name="score-documented"
                checked={documented}
                onChange={(event) => setDocumented(event.target.checked)}
                className="mt-1 h-4 w-4 shrink-0 accent-ds-accent"
              />
              This score is documented in {first}’s chart or intake form
            </label>
          </Option>
          <Option
            title="Submit without the score"
            detail={issue.fallback}
            label="Submit Without It"
            changes={[{ field: issue.measure, from: 'Not recorded', to: 'Not collected' }, ...sends]}
            onRun={act(() =>
              stopped ? actions.submitNotCollected(item.id) : actions.approve(item.id, { answer: 'Not collected', paced }),
            )}
          />
          {!stopped && <ChangeOption {...props} />}
        </Others>
      </>
    );
  }

  const approve = (
    <Option
      recommended={unmet === 0}
      title={round === 'appeal' ? 'Send the appeal as written' : round === 'extension' ? 'Send the request as drafted' : 'Send it as it stands'}
      detail={`The agent files it in ${facts.portal} with the ${agentCase.packet.length}-document packet, then watches for ${payer}’s answer and tells you.`}
      label={round === 'appeal' ? 'Approve and Send Appeal' : round === 'extension' ? 'Approve and Send Request' : 'Approve and Submit'}
      tour="agent-approve"
      changes={sends}
      onRun={act(() => actions.approve(item.id, { paced }))}
    />
  );
  return (
    <>
      {heldNote}
      {/* With a criterion unmet, sending it as it stands is one option among equals, not the advice. */}
      {unmet === 0 ? (
        <>
          {approve}
          <Others>
            <ChangeOption {...props} />
          </Others>
        </>
      ) : (
        <Others lead>
          {approve}
          <ChangeOption {...props} />
        </Others>
      )}
    </>
  );
}

function DeniedActions({ item, onActed }: ActionsProps) {
  const { actions, level } = useAgent();
  const { agentCase, facts } = item;
  const found = !!agentCase.recommendation;
  const act = (choice: 'appeal' | 'p2p') => () => {
    onActed?.();
    actions.chooseDenialPath(item.id, choice);
  };
  const appeal = (
    <Option
      recommended={found}
      title={found ? 'Draft an appeal with the missing note' : 'Draft an appeal'}
      detail={`The agent writes the appeal letter, rebuilds the packet, and brings both back ${
        level === 1 ? 'for you to submit' : 'for your approval'
      }. Nothing is sent yet.`}
      label="Draft the Appeal"
      changes={[{ field: 'Request', from: 'Denied', to: 'Appeal being drafted' }]}
      onRun={act('appeal')}
    />
  );
  const peer = (
    <Option
      title="Ask for a peer-to-peer review"
      detail={`The agent requests the review and sends ${facts.provider} a task to pick a time for the call.`}
      label="Request Peer-to-Peer"
      changes={[
        { field: 'Request', from: 'Denied', to: 'Peer-to-peer requested' },
        { field: 'Task', to: `New, assigned to ${facts.provider}` },
      ]}
      onRun={act('p2p')}
    />
  );
  return found ? (
    <>
      {appeal}
      <Others>{peer}</Others>
    </>
  ) : (
    <Others lead>
      {appeal}
      {peer}
    </Others>
  );
}

function ConfirmActions({ item, onActed }: ActionsProps) {
  const { actions } = useAgent();
  const { agentCase, record } = item;
  const patch = agentCase.proposed?.patch;
  if (!patch) return null;
  const changes: Change[] =
    agentCase.round === 'extension'
      ? [
          {
            field: 'Visits approved',
            from: String(record.visitsAuthorized),
            to: patch.visitsAuthorized !== undefined ? String(patch.visitsAuthorized) : String(record.visitsAuthorized),
          },
          { field: 'Valid through', from: formatAuthDate(record.endDate, 'Not set'), to: formatAuthDate(patch.endDate ?? '', 'Not set') },
        ]
      : [
          { field: 'Authorization number', from: record.authNumber || 'None', to: patch.authNumber ?? 'None' },
          {
            field: 'Valid',
            to: `${formatAuthDate(patch.startDate ?? '', 'Not set')} to ${formatAuthDate(patch.endDate ?? '', 'Not set')}`,
          },
          ...(patch.state ? [{ field: 'State', from: record.state, to: patch.state }] : []),
        ];
  return (
    <Option
      recommended
      title="Confirm and record"
      detail="Nothing is on the tracker yet. Check these against the original before you confirm."
      label="Confirm and Record"
      changes={changes}
      onRun={() => {
        onActed?.();
        actions.confirmUpdate(item.id);
      }}
    />
  );
}

function PatientTextActions({ item, onActed }: ActionsProps) {
  const { state, actions, level } = useAgent();
  const { facts, record } = item;
  const { first, patient } = facts;
  const draft = state.smsDrafts[patient];
  const reply = !!item.agentCase.extension?.approvedAt;
  const openThread = () => actions.openComm('sms', { threadId: patient });
  const after = reply
    ? `${first} gets the answer to the question about more visits.`
    : level >= 2
      ? `When ${first} replies YES, the agent moves the request to Ready To Schedule and tells you.`
      : `When ${first} replies, you get a prompt to move the request to Ready To Schedule.`;

  if (!draft) {
    return (
      <Others lead>
        <Option
          title={`Open ${first}’s messages`}
          detail="The draft is in the message box, ready to edit or send."
          label="Open Messages"
          onRun={openThread}
        />
      </Others>
    );
  }
  return (
    <>
      <Option
        recommended
        title={reply ? 'Send the reply as written' : 'Send the text as written'}
        detail={after}
        label={reply ? 'Send Reply' : 'Send Text'}
        tour="agent-send-text"
        changes={[
          { field: 'Text', from: 'Drafted', to: `Sent to ${first}` },
          ...(!reply && level >= 2 ? [{ field: 'State, once the reply is YES', from: record.state, to: 'Ready To Schedule' }] : []),
        ]}
        onRun={() => {
          onActed?.();
          actions.sendSms(patient, draft.text);
        }}
      >
        <figure className="flex flex-col gap-1">
          <figcaption className="ds-label-s text-fg-secondary">Text to {first}</figcaption>
          <blockquote className="ds-body-s rounded-xl rounded-bl-sm border border-ds-line bg-ds-base px-3 py-2 text-fg-primary">
            {draft.text}
          </blockquote>
        </figure>
      </Option>
      <Others>
        <Option
          title="Edit it first"
          detail={`Opens ${first}’s messages with the draft in the box.`}
          label="Open Messages"
          onRun={openThread}
        />
      </Others>
    </>
  );
}

function RepliedActions({ item, onActed }: ActionsProps) {
  const { actions } = useAgent();
  const { first, patient } = item.facts;
  return (
    <>
      <Option
        recommended
        title="Move to Ready To Schedule"
        detail={`The tracker shows ${first} as ready to book, and the scheduling team can pick it up.`}
        label="Move to Ready To Schedule"
        changes={[{ field: 'State', from: item.record.state, to: 'Ready To Schedule' }]}
        onRun={() => {
          onActed?.();
          actions.markReadyToSchedule(item.id);
        }}
      />
      <Others>
        <Option
          title="Read the reply first"
          detail={`Opens ${first}’s messages.`}
          label="Open Messages"
          onRun={() => actions.openComm('sms', { threadId: patient })}
        />
      </Others>
    </>
  );
}

function ExpiringActions({ item, onActed }: ActionsProps) {
  const { actions, level } = useAgent();
  const { record, facts, extension } = item;
  const { first, patient, payer, provider, coverage } = facts;
  if (!extension) return null;
  const left = coverage.visitsLeft;
  const act = (run: () => void) => () => {
    onActed?.();
    run();
  };
  return (
    <>
      <Option
        recommended
        title="Have the agent draft the extension"
        detail={`It asks ${payer} for ${extension.visits} more visits through ${extension.endDate}, built from the plan of care and the latest progress note. ${
          level === 1 ? 'It comes back to you to submit.' : 'You approve it before it goes.'
        }`}
        label="Draft the Extension"
        changes={[{ field: 'Extension request', from: 'None', to: 'Being drafted' }]}
        onRun={act(() => actions.extend(item.id, extension, { said: 'You asked for an extension request' }))}
      />
      <Others>
        <Option
          title={`Ask ${provider} whether to continue`}
          detail={`The agent sends ${provider} a task and waits for the answer before it drafts anything.`}
          label={`Ask ${provider}`}
          changes={[{ field: 'Task', to: `New, assigned to ${provider}` }]}
          onRun={act(() =>
            actions.delegate(item.id, {
              said: `You asked ${provider} whether ${first} needs more visits`,
              did: [`Sent a task to ${provider}. The extension gets drafted if the answer is yes`],
              note: `Asked ${provider} about more visits`,
              task: {
                name: `Decide whether ${patient} needs more ${payer} visits. ${
                  coverage.tracksVisits ? `${left} of ${record.visitsAuthorized} are left` : `The approval ends ${record.endDate}`
                }`,
                assignedTo: provider,
              },
            }),
          )}
        />
        <Option
          title="No extension needed"
          detail="Care ends with what is already approved. The agent notes it on the record and stops flagging this approval."
          label="No Extension Needed"
          changes={[{ field: 'Record note', to: 'No extension needed' }]}
          confirm={{
            title: `Stop flagging ${first}’s approval?`,
            body: `The agent will note on the record that no extension is needed and will not raise this approval again, even as its visits or days run out. Any visit booked past the approval stays uncovered.`,
          }}
          onRun={act(() =>
            actions.delegate(item.id, {
              said: 'You said no extension is needed',
              did: ['Noted it on the record. This approval will not be flagged again'],
              note: 'No extension needed',
              recordNote: 'No extension needed. Care ends with the approved visits.',
            }),
          )}
        />
      </Others>
    </>
  );
}

function PendingExtensionActions({ item, onActed }: ActionsProps) {
  const { actions } = useAgent();
  const { facts, extension } = item;
  if (!extension) return null;
  const act = (run: () => void) => () => {
    onActed?.();
    run();
  };
  return (
    <>
      <Option
        recommended
        title={`Have the agent follow up with ${facts.payer}`}
        detail={`It finds the request in ${facts.portal}, asks for a decision, and watches for the answer from here on.`}
        label="Follow Up"
        changes={[{ field: 'Extension request', from: 'Sent by the team', to: 'Watched by the agent' }]}
        onRun={act(() =>
          actions.extend(item.id, extension, { pending: true, said: 'You asked the agent to follow up on the extension request' }),
        )}
      />
      <Others>
        <Option
          title="Keep waiting"
          detail="The agent leaves the request with the team and stops flagging it."
          label="Keep Waiting"
          confirm={{
            title: 'Stop flagging this extension request?',
            body: `The agent will leave the request with the team and will not raise it again, even if ${facts.payer} stays silent.`,
          }}
          onRun={act(() =>
            actions.delegate(item.id, {
              said: 'You chose to keep waiting on the extension request',
              did: ['Left the request with the team. It will not be flagged again'],
              note: 'Extension request left with the team',
            }),
          )}
        />
      </Others>
    </>
  );
}

/** Moving a visit goes to the front desk as a task, whichever flag raised it. */
function MoveVisitOption({ item, onActed }: ActionsProps) {
  const { actions } = useAgent();
  const { first, patient, payer, coverage } = item.facts;
  const visit = coverage.uncovered[0];
  if (!visit) return null;
  return (
    <Option
      title="Move the visit"
      detail={`The agent sends the front desk a task to move ${first} to a date after ${payer} is likely to answer.`}
      label="Ask the Front Desk"
      changes={[{ field: 'Task', to: 'New, assigned to the front desk' }]}
      onRun={() => {
        onActed?.();
        actions.delegate(item.id, {
          said: `You asked the front desk to move ${first}'s visit`,
          did: [`Sent a task to the front desk to move the visit ${onDay(visit)}`],
          note: 'Front desk asked to move the visit',
          task: { name: `Move ${patient}'s visit ${onDay(visit)}. ${payer} has not approved it yet`, assignedTo: 'Front desk' },
        });
      }}
    />
  );
}

function VisitDecisionActions(props: ActionsProps) {
  const { item, onActed } = props;
  const { state, actions } = useAgent();
  const { record, facts } = item;
  const { first, payer, portal, coverage } = facts;
  const visit = coverage.uncovered[0];
  if (!visit) return null;
  const urgent = record.tags.includes('Urgent');
  return (
    <>
      <Option
        recommended
        title={`Have the agent follow up with ${payer} now`}
        detail={`It asks ${payer} for a decision before the visit ${onDay(visit)}${
          urgent ? ' and marks the request urgent' : ''
        }, then tells you the moment there is an answer.`}
        label="Follow Up Now"
        changes={[{ field: 'Record note', to: `Followed up with ${payer}` }]}
        onRun={() => {
          onActed?.();
          actions.delegate(item.id, {
            said: `You asked the agent to follow up with ${payer}`,
            did: [
              `Asked ${payer} in ${portal} for a decision before the visit ${onDay(visit)}${urgent ? ', marked urgent' : ''}`,
              `Watching ${watchPhrase(state.setup, portal)} for the reply`,
            ],
            note: `Asked ${payer} for a decision before the visit`,
            recordNote: `Followed up with ${payer} for a decision before the visit ${onDay(visit)}.`,
            live: true,
          });
        }}
      />
      <Others>
        <MoveVisitOption {...props} />
        <Option
          title="Keep the visit as booked"
          detail={`${first} is seen ${onDay(visit)} either way. The agent notes on the record that the visit may not be covered.`}
          label="Keep the Visit"
          changes={[{ field: 'Record note', to: 'Visit kept, may not be covered' }]}
          confirm={{
            title: `Keep ${first}’s visit without an approval?`,
            body: `${first} is seen ${onDay(visit)} whether or not ${payer} has answered, and the visit may not be covered. The agent notes this on the record and stops flagging it.`,
          }}
          onRun={() => {
            onActed?.();
            actions.delegate(item.id, {
              said: `You chose to keep ${first}'s visit as booked`,
              did: ['Noted on the record that the visit may not be covered'],
              note: 'Visit kept as booked',
              recordNote: `Visit ${onDay(visit)} kept as booked while ${payer} decides. It may not be covered.`,
            });
          }}
        />
      </Others>
    </>
  );
}

function VisitDocsActions(props: ActionsProps) {
  const { item, onActed } = props;
  const { actions } = useAgent();
  const { agentCase, facts } = item;
  const visit = facts.coverage.uncovered[0];
  if (!visit) return null;
  const who = agentCase.task?.assignedTo ?? facts.provider;
  const missing = agentCase.missing ?? 'supporting documentation';
  return (
    <>
      <Option
        recommended
        title={`Have the agent nudge ${who}`}
        detail={`It reminds ${who} that the visit ${onDay(visit)} depends on this, then rebuilds the request for you as soon as the document is in.`}
        label={`Nudge ${who}`}
        changes={[{ field: 'Task', from: 'Not started', to: `Reminder sent to ${who}` }]}
        onRun={() => {
          onActed?.();
          actions.delegate(item.id, {
            said: `You asked the agent to nudge ${who}`,
            did: [`Reminded ${who} that the visit ${onDay(visit)} depends on this: ${missing}`],
            note: `${who} reminded today`,
          });
        }}
      />
      <Others>
        <MoveVisitOption {...props} />
        <Option
          title="Leave it as it is"
          detail={`The agent keeps waiting on ${who} and stops flagging this.`}
          label="Leave It"
          confirm={{
            title: 'Stop flagging this request?',
            body: `The agent keeps waiting on ${who} and will not raise this again, even as the visit ${onDay(visit)} gets closer.`,
          }}
          onRun={() => {
            onActed?.();
            actions.delegate(item.id, {
              said: 'You chose to leave this as it is',
              did: [`Still waiting on ${who}. This will not be flagged again`],
              note: `Waiting on ${who}`,
            });
          }}
        />
      </Others>
    </>
  );
}

/** The portal steps of a submission, with the one under way marked. */
function SubmitSteps({ agentCase }: { agentCase: AgentCase }) {
  const labels = submitStepLabels(agentCase);
  return (
    <ol aria-label="Submission steps" className="flex flex-col gap-1.5">
      {labels.map((label, index) => {
        const done = index < agentCase.submitStep || agentCase.submitStep >= SUBMIT_STEPS;
        const current = index === agentCase.submitStep;
        return (
          <li key={label} aria-current={current ? 'step' : undefined} className="ds-body-s flex items-center gap-2">
            <span className="flex h-[18px] w-[18px] shrink-0 items-center justify-center">
              {done ? (
                <Icon name="check" size={18} className="text-ds-success-fg" />
              ) : current ? (
                <Spinner />
              ) : (
                <Icon name="circle" size={12} className="text-fg-tertiary" />
              )}
            </span>
            <span className={done || current ? 'text-fg-primary' : 'text-fg-tertiary'}>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}

function Waiting({ on, task }: { on: string; task: string }) {
  return (
    <Alert tone="warning" title={`Waiting on ${on}`}>
      Task sent: {task}
    </Alert>
  );
}

/** For work that is on track: what the agent does next, and the prototype's shortcuts through the waiting. */
function NextUp({ item, onWatchLive }: ActionsProps) {
  const { actions } = useAgent();
  const { agentCase, facts } = item;
  const stage = agentCase.stage;
  if (useContext(ShowContext) === 'rest') return null;
  return (
    <div className="flex flex-col gap-3">
      {stage === 'submitting' && (
        <div className="flex flex-col gap-2 rounded-xl border border-ds-line bg-ds-base p-3">
          <SubmitSteps agentCase={agentCase} />
          {onWatchLive && (
            <LinkButton onClick={onWatchLive} className="self-start">
              <Icon name="smart_display" size={16} />
              Watch It in the Agent’s Browser
            </LinkButton>
          )}
        </div>
      )}
      {stage === 'assembling' && (
        <p role="status" className="ds-body-s flex items-center gap-2 text-fg-primary">
          <Spinner />
          Working on it now. This takes a few seconds…
        </p>
      )}
      {item.kind === 'with_patient' && (
        <p role="status" className="ds-body-s flex items-center gap-2 text-fg-primary">
          <Spinner />
          Waiting for {firstName(facts.patient)} to reply…
        </p>
      )}
      {item.next && <p className="ds-body-m text-fg-primary">{item.next}</p>}
      {agentCase.sideTask && agentCase.handled?.stage === stage && (
        <Waiting on={agentCase.sideTask.assignedTo} task={agentCase.sideTask.name} />
      )}
      {(stage === 'needs_info' || stage === 'p2p_requested') && agentCase.task && (
        <Waiting on={agentCase.task.assignedTo} task={agentCase.task.name} />
      )}
      {/* These two stand in for people and payers the demo has no way to wait on. */}
      {stage === 'needs_info' && (
        <LinkButton onClick={() => actions.completeTask(item.id)} className="self-start">
          Demo: Mark the Task Done
        </LinkButton>
      )}
      {stage === 'awaiting_payer' &&
        (agentCase.live ? (
          <p className="ds-support text-fg-tertiary">In this demo, the payer replies in a few seconds.</p>
        ) : (
          <LinkButton onClick={() => actions.simulateReply(item.id)} className="self-start">
            Demo: Deliver the Payer’s Answer
          </LinkButton>
        ))}
    </div>
  );
}

/** Whether the agent's advice was right, which is how a clinic would measure how often it gets overridden. */
export function Feedback() {
  const [vote, setVote] = useState<'up' | 'down' | null>(null);
  return (
    <div className="flex items-center gap-1">
      <span className="ds-support text-fg-tertiary">Was this advice right?</span>
      <IconButton
        icon="thumb_up"
        label="The advice was right"
        size="xs"
        aria-pressed={vote === 'up'}
        onClick={() => setVote((before) => (before === 'up' ? null : 'up'))}
        className={vote === 'up' ? 'bg-ds-accent-10 text-fg-accent' : ''}
      />
      <IconButton
        icon="thumb_down"
        label="The advice was wrong"
        size="xs"
        aria-pressed={vote === 'down'}
        onClick={() => setVote((before) => (before === 'down' ? null : 'down'))}
        className={vote === 'down' ? 'bg-ds-accent-10 text-fg-accent' : ''}
      />
      {vote && (
        <span role="status" className="ds-support text-fg-tertiary">
          Noted. Thanks.
        </span>
      )}
    </div>
  );
}

function ActionSet(props: ActionsProps) {
  const { item } = props;
  switch (item.kind) {
    case 'review':
    case 'stopped':
      return <ReviewActions key={`${item.kind}:${item.agentCase.issue?.kind ?? 'clean'}`} {...props} />;
    case 'denied':
      return <DeniedActions {...props} />;
    case 'confirm':
      return <ConfirmActions {...props} />;
    case 'patient_text':
      return <PatientTextActions {...props} />;
    case 'patient_replied':
      return <RepliedActions {...props} />;
    case 'expiring':
      return <ExpiringActions {...props} />;
    case 'extension_pending':
      return <PendingExtensionActions {...props} />;
    case 'visit_before_decision':
      return <VisitDecisionActions {...props} />;
    case 'visit_before_docs':
      return <VisitDocsActions {...props} />;
    default:
      return <NextUp {...props} />;
  }
}

/** What the authorizer can do about an item, or what happens next when nothing is theirs to do. */
export default function Actions(props: ActionsProps) {
  return (
    <ShowContext.Provider value={props.show ?? 'all'}>
      <div className="flex flex-col gap-4">
        <ActionSet {...props} />
      </div>
    </ShowContext.Provider>
  );
}
