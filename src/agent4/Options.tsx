import { createContext, useContext, useState, type ReactNode } from 'react';
import { CircleAlert, CirclePlay, MailCheck } from 'lucide-react';
import { SubmitProgress } from '../agent/AgentCasePanel';
import { useAgent, watchPhrase } from '../agent/agentStore';
import { firstName, portalById } from '../agent/scripts';
import { Spinner } from '../agent/ui';
import { formatAuthDate } from '../utils';
import type { AttentionItem } from './attention';
import { onDay } from './schedule';
import { FIELD, LINK_BUTTON, PRIMARY_BUTTON, SECONDARY_BUTTON, SMALL_BUTTON } from './styles';

/** True when the options sit on a tinted card, where the recommended one needs a white background to stand out. */
const OnTint = createContext(false);

export interface OptionsProps {
  item: AttentionItem;
  /** True where the agent's browser is on screen, so a submission runs at a speed worth watching. */
  paced: boolean;
  /** Set when the options sit on a tinted card. */
  onTint?: boolean;
  /** Called as the authorizer takes an option, before the request moves on. */
  onActed?: () => void;
  /** Opens the recording at the point a submission stopped. */
  onWatchStop?: () => void;
  /** Opens the agent's browser while it submits. */
  onWatchLive?: () => void;
}

interface ChoiceProps {
  title: string;
  detail: string;
  /** The button that takes the option. */
  label: string;
  onRun: () => void;
  recommended?: boolean;
  disabled?: boolean;
  /** Label for opening an option that needs something filled in first. */
  openLabel?: string;
  /** What the option needs filled in. A recommended option shows it at once. */
  children?: ReactNode;
  /** Marks the button for the tutorial. */
  tour?: string;
}

/** One thing the authorizer can do. The recommended one stands out, and the others are listed under it. */
function Choice({ title, detail, label, onRun, recommended, disabled, openLabel, children, tour }: ChoiceProps) {
  const [open, setOpen] = useState(false);
  const onTint = useContext(OnTint);

  if (recommended) {
    return (
      <div className={`flex flex-col gap-2.5 rounded-xl border border-primary/30 p-3.5 ${onTint ? 'bg-white' : 'bg-[#f3f5ff]'}`}>
        <div className="flex flex-col gap-1">
          <span className="self-start rounded bg-primary px-1.5 text-[10px] font-semibold uppercase leading-4 tracking-wide text-white">
            Recommended
          </span>
          <p className="text-sm font-medium leading-5 text-text-primary">{title}</p>
          <p className="text-[13px] leading-5 text-text-secondary">{detail}</p>
        </div>
        {children}
        <div>
          <button type="button" data-tour={tour} disabled={disabled} onClick={onRun} className={PRIMARY_BUTTON}>
            {label}
          </button>
        </div>
      </div>
    );
  }

  const expands = !!children;
  return (
    <div className="flex flex-col items-start gap-2 px-3.5 py-3">
      <div className="flex flex-col gap-0.5">
        <p className="text-[13px] font-medium leading-5 text-text-primary">{title}</p>
        <p className="text-xs leading-[18px] text-text-secondary">{detail}</p>
      </div>
      {expands && open ? (
        <>
          <div className="flex w-full flex-col gap-2">{children}</div>
          <div className="flex items-center gap-2">
            <button type="button" data-tour={tour} disabled={disabled} onClick={onRun} className={PRIMARY_BUTTON}>
              {label}
            </button>
            <button type="button" onClick={() => setOpen(false)} className={SECONDARY_BUTTON}>
              Cancel
            </button>
          </div>
        </>
      ) : (
        <button
          type="button"
          data-tour={expands ? undefined : tour}
          disabled={!expands && disabled}
          onClick={expands ? () => setOpen(true) : onRun}
          className={SMALL_BUTTON}
        >
          {expands ? openLabel ?? label : label}
        </button>
      )}
    </div>
  );
}

/** The options that are not the recommended one, as a short list. */
function Others({ children }: { children: ReactNode }) {
  return <div className="flex flex-col divide-y divide-outline rounded-xl border border-outline bg-white">{children}</div>;
}

function Notice({ children, action }: { children: ReactNode; action?: { label: string; run: () => void } }) {
  return (
    <div className="flex items-start gap-2 rounded-lg bg-[#fff1d6] px-3 py-2">
      <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#8a5a00]" strokeWidth={1.75} />
      <p className="min-w-0 flex-1 text-xs leading-[18px] text-[#5c3d00]">{children}</p>
      {action && (
        <button type="button" onClick={action.run} className="shrink-0 text-xs font-medium text-primary hover:underline">
          {action.label}
        </button>
      )}
    </div>
  );
}

function FieldLabel({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs font-medium text-text-secondary">{label}</span>
      {children}
    </label>
  );
}

/** Sending a draft back with a note is on offer for every draft. */
function ChangeChoice({ item, onActed }: OptionsProps) {
  const { actions } = useAgent();
  const [note, setNote] = useState('');
  return (
    <Choice
      title="Ask the agent to change the draft"
      detail="Say what to add or fix. The agent redoes the draft and brings it back to you."
      openLabel="Ask for a change"
      label="Send to agent"
      disabled={!note.trim()}
      onRun={() => {
        onActed?.();
        actions.sendBack(item.id, note.trim());
        setNote('');
      }}
    >
      <textarea
        autoFocus
        value={note}
        onChange={(event) => setNote(event.target.value)}
        placeholder="What should change? For example: add the 10/21 X-ray report."
        rows={2}
        className="w-full resize-none rounded-lg border border-outline bg-white px-3 py-2 text-[13px] leading-5 text-text-primary outline-none placeholder:text-text-secondary focus:border-primary"
      />
    </Choice>
  );
}

/**
 * A draft that waits for approval, and a submission the agent stopped partway. Both come down to
 * the same decision, so they offer the same options.
 */
function ReviewOptions(props: OptionsProps) {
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

  const [memberId, setMemberId] = useState(issue?.kind === 'member_not_found' ? issue.foundId : '');
  const [score, setScore] = useState('');
  const [documented, setDocumented] = useState(false);
  const [reference, setReference] = useState('');

  const act = (run: () => void) => () => {
    onActed?.();
    run();
  };

  const watch = stopped && onWatchStop && (
    <button type="button" onClick={onWatchStop} className={`inline-flex items-center gap-1 self-start ${LINK_BUTTON}`}>
      <CirclePlay className="h-3.5 w-3.5" strokeWidth={1.75} />
      Watch where it stopped
    </button>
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
        <Choice
          recommended
          title={`Submit it in ${portal.name}, then tell the agent`}
          detail={`On Assist you submit. File this ${what} with the agent's packet, then give the agent the reference number so it can watch for the answer.${hint}`}
          label="I submitted it"
          tour="agent-approve"
          onRun={act(() => actions.markSubmitted(item.id, reference))}
        >
          <FieldLabel label="Portal reference number">
            <input
              value={reference}
              onChange={(event) => setReference(event.target.value)}
              placeholder="Optional"
              className={`${FIELD} w-56 tabular-nums`}
            />
          </FieldLabel>
        </Choice>
        <Others>
          <ChangeChoice {...props} />
        </Others>
      </>
    );
  }

  if (!connected && !stopped) {
    return (
      <>
        <Notice action={{ label: 'Connect', run: () => actions.openSetup(1) }}>
          {portal.name} is not connected, so the agent cannot submit.
        </Notice>
        <Others>
          <ChangeChoice {...props} />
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

  if (issue?.kind === 'member_not_found') {
    return (
      <>
        {held && <Notice>{held}</Notice>}
        {watch}
        <Choice
          recommended
          title={stopped ? 'Use this member ID and submit again' : 'Use the new member ID and submit'}
          detail="The agent files the request under the ID below and updates the tracker record to match."
          label={stopped ? 'Use this ID and resubmit' : 'Use this ID and submit'}
          tour="agent-approve"
          disabled={!memberId.trim()}
          onRun={act(() =>
            stopped ? actions.fixMemberId(item.id, memberId) : actions.approve(item.id, { memberId, paced }),
          )}
        >
          <FieldLabel label="Member ID to submit with">
            <input
              value={memberId}
              onChange={(event) => setMemberId(event.target.value)}
              className={`${FIELD} w-56 tabular-nums`}
            />
          </FieldLabel>
        </Choice>
        <Others>
          <Choice
            title="Ask the front desk for the current card first"
            detail="The agent sends the front desk a task and submits as soon as the card is in."
            label="Ask the front desk"
            onRun={act(() => actions.askFrontDesk(item.id))}
          />
          {!stopped && <ChangeChoice {...props} />}
        </Others>
      </>
    );
  }

  if (issue?.kind === 'clinical_question') {
    const value = Number(score);
    const valid = score.trim() !== '' && Number.isFinite(value) && value >= 0 && value <= 100;
    return (
      <>
        {held && <Notice>{held}</Notice>}
        {watch}
        <Choice
          recommended
          title={`Ask ${provider} for the score, then submit`}
          detail={`The agent sends ${provider} a task and submits the moment the score is recorded. Nothing else needs you.`}
          label={`Ask ${provider}`}
          tour="agent-approve"
          onRun={act(() => actions.askProvider(item.id))}
        />
        <Others>
          <Choice
            title="I have the score"
            detail={`Enter it if it is documented in ${first}'s chart or intake form. The agent submits right away.`}
            openLabel="Enter the score"
            label="Answer and submit"
            disabled={!valid || !documented}
            onRun={act(() =>
              stopped ? actions.answerQuestion(item.id, score) : actions.approve(item.id, { answer: score, paced }),
            )}
          >
            <FieldLabel label={`${issue.measure} at evaluation (0 to 100)`}>
              <input
                autoFocus
                value={score}
                inputMode="decimal"
                onChange={(event) => setScore(event.target.value.replace(/[^\d.]/g, ''))}
                placeholder="Score"
                className={`${FIELD} w-32 tabular-nums`}
              />
            </FieldLabel>
            <label className="flex items-start gap-2 text-xs leading-4 text-text-primary">
              <input
                type="checkbox"
                checked={documented}
                onChange={(event) => setDocumented(event.target.checked)}
                className="mt-0.5 accent-primary"
              />
              This score is documented in {first}'s chart or intake form
            </label>
          </Choice>
          <Choice
            title="Submit without the score"
            detail={issue.fallback}
            label="Submit without it"
            onRun={act(() =>
              stopped ? actions.submitNotCollected(item.id) : actions.approve(item.id, { answer: 'Not collected', paced }),
            )}
          />
          {!stopped && <ChangeChoice {...props} />}
        </Others>
      </>
    );
  }

  const send = round === 'appeal' ? 'Approve and send appeal' : round === 'extension' ? 'Approve and send request' : 'Approve and submit';
  const approve = (
    <Choice
      recommended={unmet === 0}
      title={round === 'appeal' ? 'Send the appeal as written' : round === 'extension' ? 'Send the request as drafted' : 'Send it as it stands'}
      detail={`The agent files it in ${facts.portal} with the ${agentCase.packet.length}-document packet, then watches for ${payer}'s answer and tells you.`}
      label={send}
      tour="agent-approve"
      onRun={act(() => actions.approve(item.id, { paced }))}
    />
  );
  return (
    <>
      {held && <Notice>{held}</Notice>}
      {/* With a criterion unmet, sending it as it stands is one option among equals, not the advice. */}
      {unmet === 0 ? (
        <>
          {approve}
          <Others>
            <ChangeChoice {...props} />
          </Others>
        </>
      ) : (
        <Others>
          {approve}
          <ChangeChoice {...props} />
        </Others>
      )}
    </>
  );
}

function DeniedOptions({ item, onActed }: OptionsProps) {
  const { actions, level } = useAgent();
  const { agentCase, facts } = item;
  const found = !!agentCase.recommendation;
  const act = (choice: 'appeal' | 'p2p') => () => {
    onActed?.();
    actions.chooseDenialPath(item.id, choice);
  };
  const appeal = (
    <Choice
      recommended={found}
      title={found ? 'Draft an appeal with the missing note' : 'Draft an appeal'}
      detail={`The agent writes the appeal letter, rebuilds the packet, and brings both back ${
        level === 1 ? 'for you to submit' : 'for your approval'
      }. Nothing is sent yet.`}
      label="Draft the appeal"
      onRun={act('appeal')}
    />
  );
  const peer = (
    <Choice
      title="Ask for a peer-to-peer review"
      detail={`The agent requests the review and sends ${facts.provider} a task to pick a time for the call.`}
      label="Request peer-to-peer"
      onRun={act('p2p')}
    />
  );
  return found ? (
    <>
      {appeal}
      <Others>{peer}</Others>
    </>
  ) : (
    <Others>
      {appeal}
      {peer}
    </Others>
  );
}

function ConfirmOptions({ item, onActed }: OptionsProps) {
  const { actions } = useAgent();
  const { agentCase } = item;
  const patch = agentCase.proposed?.patch;
  if (!patch) return null;
  const rows =
    agentCase.round === 'extension'
      ? [
          { label: 'Visits approved in total', value: patch.visitsAuthorized !== undefined ? String(patch.visitsAuthorized) : '' },
          { label: 'Valid through', value: formatAuthDate(patch.endDate ?? '', '--') },
        ]
      : [
          { label: 'Authorization number', value: patch.authNumber },
          {
            label: 'Valid',
            value: `${formatAuthDate(patch.startDate ?? '', '--')} to ${formatAuthDate(patch.endDate ?? '', '--')}`,
          },
          { label: 'State', value: patch.state },
          { label: 'Confidence', value: patch.confidence },
        ];
  return (
    <Choice
      recommended
      title="Confirm and record"
      detail="Nothing is on the tracker yet. Check these against the original before you confirm."
      label="Confirm and record"
      onRun={() => {
        onActed?.();
        actions.confirmUpdate(item.id);
      }}
    >
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg border border-outline bg-white p-3">
        {rows.map((row) => (
          <div key={row.label}>
            <dt className="text-xs text-text-secondary">{row.label}</dt>
            <dd className="text-[13px] font-medium tabular-nums text-text-primary">{row.value || '--'}</dd>
          </div>
        ))}
      </dl>
    </Choice>
  );
}

function PatientTextOptions({ item, onActed }: OptionsProps) {
  const { state, actions, level, proactive } = useAgent();
  const { facts } = item;
  const { first, patient } = facts;
  const draft = state.smsDrafts[patient];
  const reply = !!item.agentCase.extension?.approvedAt;
  const openThread = () => actions.openComm('sms', { threadId: patient });
  const after = reply
    ? `${first} gets the answer to the question about more visits.`
    : proactive && level >= 2
      ? `When ${first} replies YES, the agent moves the request to Ready To Schedule and tells you.`
      : `When ${first} replies, you get a prompt to move the request to Ready To Schedule.`;

  if (!draft) {
    return (
      <Others>
        <Choice
          title={`Open ${first}'s messages`}
          detail="The draft is in the message box, ready to edit or send."
          label="Open messages"
          onRun={openThread}
        />
      </Others>
    );
  }
  return (
    <>
      <Choice
        recommended
        title={reply ? 'Send the reply as written' : 'Send the text as written'}
        detail={after}
        label={reply ? 'Send reply' : 'Send text'}
        tour="agent-send-text"
        onRun={() => {
          onActed?.();
          actions.sendSms(patient, draft.text);
        }}
      >
        <p className="rounded-lg rounded-bl-sm border border-outline bg-white px-3 py-2 text-[13px] leading-5 text-text-primary">
          {draft.text}
        </p>
      </Choice>
      <Others>
        <Choice
          title="Edit it first"
          detail={`Opens ${first}'s messages with the draft in the box.`}
          label="Open messages"
          onRun={openThread}
        />
      </Others>
    </>
  );
}

function RepliedOptions({ item, onActed }: OptionsProps) {
  const { actions } = useAgent();
  const { first, patient } = item.facts;
  return (
    <>
      <Choice
        recommended
        title="Move to Ready To Schedule"
        detail={`The tracker shows ${first} as ready to book, and the scheduling team can pick it up.`}
        label="Move to Ready To Schedule"
        onRun={() => {
          onActed?.();
          actions.markReadyToSchedule(item.id);
        }}
      />
      <Others>
        <Choice
          title="Read the reply first"
          detail={`Opens ${first}'s messages.`}
          label="Open messages"
          onRun={() => actions.openComm('sms', { threadId: patient })}
        />
      </Others>
    </>
  );
}

function ExpiringOptions({ item, onActed }: OptionsProps) {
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
      <Choice
        recommended
        title="Have the agent draft the extension"
        detail={`It asks ${payer} for ${extension.visits} more visits through ${extension.endDate}, built from the plan of care and the latest progress note. ${
          level === 1 ? 'It comes back to you to submit.' : 'You approve it before it goes.'
        }`}
        label="Draft the extension"
        onRun={act(() => actions.extend(item.id, extension, { said: 'You asked for an extension request' }))}
      />
      <Others>
        <Choice
          title={`Ask ${provider} whether to continue`}
          detail={`The agent sends ${provider} a task and waits for the answer before it drafts anything.`}
          label={`Ask ${provider}`}
          onRun={act(() =>
            actions.delegate(item.id, {
              said: `You asked ${provider} whether ${first} needs more visits`,
              did: [`Sent a task to ${provider}. I'll draft the extension if the answer is yes`],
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
        <Choice
          title="No extension needed"
          detail="Care ends with what is already approved. The agent notes it on the record and stops flagging this."
          label="No extension"
          onRun={act(() =>
            actions.delegate(item.id, {
              said: 'You said no extension is needed',
              did: ["Noted it on the record. I won't flag this approval again"],
              note: 'No extension needed',
              recordNote: 'No extension needed. Care ends with the approved visits.',
            }),
          )}
        />
      </Others>
    </>
  );
}

function PendingExtensionOptions({ item, onActed }: OptionsProps) {
  const { actions } = useAgent();
  const { facts, extension } = item;
  if (!extension) return null;
  const act = (run: () => void) => () => {
    onActed?.();
    run();
  };
  return (
    <>
      <Choice
        recommended
        title={`Have the agent follow up with ${facts.payer}`}
        detail={`It finds the request in ${facts.portal}, asks for a decision, and watches for the answer from here on.`}
        label="Follow up"
        onRun={act(() =>
          actions.extend(item.id, extension, { pending: true, said: 'You asked me to follow up on the extension request' }),
        )}
      />
      <Others>
        <Choice
          title="Keep waiting"
          detail="The agent leaves the request with the team and stops flagging it."
          label="Keep waiting"
          onRun={act(() =>
            actions.delegate(item.id, {
              said: 'You chose to keep waiting on the extension request',
              did: ["Left the request with the team. I won't flag it again"],
              note: 'Extension request left with the team',
            }),
          )}
        />
      </Others>
    </>
  );
}

/** Moving a visit goes to the front desk as a task, whichever flag raised it. */
function MoveVisitChoice({ item, onActed }: OptionsProps) {
  const { actions } = useAgent();
  const { first, patient, payer, coverage } = item.facts;
  const visit = coverage.uncovered[0];
  if (!visit) return null;
  return (
    <Choice
      title="Move the visit"
      detail={`The agent sends the front desk a task to move ${first} to a date after ${payer} is likely to answer.`}
      label="Ask the front desk"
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

function VisitDecisionOptions(props: OptionsProps) {
  const { item, onActed } = props;
  const { state, actions } = useAgent();
  const { record, facts } = item;
  const { first, payer, portal, coverage } = facts;
  const visit = coverage.uncovered[0];
  if (!visit) return null;
  const urgent = record.tags.includes('Urgent');
  return (
    <>
      <Choice
        recommended
        title={`Have the agent follow up with ${payer} now`}
        detail={`It asks ${payer} for a decision before the visit ${onDay(visit)}${
          urgent ? ' and marks the request urgent' : ''
        }, then tells you the moment there is an answer.`}
        label="Follow up now"
        onRun={() => {
          onActed?.();
          actions.delegate(item.id, {
            said: `You asked me to follow up with ${payer}`,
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
        <MoveVisitChoice {...props} />
        <Choice
          title="Keep the visit as booked"
          detail={`${first} is seen ${onDay(visit)} either way. The agent notes on the record that the visit may not be covered.`}
          label="Keep the visit"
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

function VisitDocsOptions(props: OptionsProps) {
  const { item, onActed } = props;
  const { actions } = useAgent();
  const { agentCase, facts } = item;
  const visit = facts.coverage.uncovered[0];
  if (!visit) return null;
  const who = agentCase.task?.assignedTo ?? facts.provider;
  const missing = agentCase.missing ?? 'supporting documentation';
  return (
    <>
      <Choice
        recommended
        title={`Have the agent nudge ${who}`}
        detail={`It reminds ${who} that the visit ${onDay(visit)} depends on this, then rebuilds the request for you as soon as the document is in.`}
        label={`Nudge ${who}`}
        onRun={() => {
          onActed?.();
          actions.delegate(item.id, {
            said: `You asked me to nudge ${who}`,
            did: [`Reminded ${who} that the visit ${onDay(visit)} depends on this: ${missing}`],
            note: `${who} reminded today`,
          });
        }}
      />
      <Others>
        <MoveVisitChoice {...props} />
        <Choice
          title="Leave it as it is"
          detail={`The agent keeps waiting on ${who} and stops flagging this.`}
          label="Leave it"
          onRun={() => {
            onActed?.();
            actions.delegate(item.id, {
              said: 'You chose to leave this as it is',
              did: [`Still waiting on ${who}. I won't flag this again`],
              note: `Waiting on ${who}`,
            });
          }}
        />
      </Others>
    </>
  );
}

/** For work that is on track: what the agent does next, and the prototype's shortcuts through the waiting. */
function NextUp({ item, onWatchLive }: OptionsProps) {
  const { actions } = useAgent();
  const { agentCase, facts } = item;
  const stage = agentCase.stage;
  return (
    <div className="flex flex-col gap-2.5">
      {stage === 'submitting' && (
        <div className="flex flex-col gap-2 rounded-lg border border-outline bg-white p-3">
          <SubmitProgress agentCase={agentCase} />
          {onWatchLive && (
            <button type="button" onClick={onWatchLive} className={`inline-flex items-center gap-1.5 self-start ${LINK_BUTTON}`}>
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#b3261e]" />
              Watch it live in the agent's browser
            </button>
          )}
        </div>
      )}
      {stage === 'assembling' && (
        <div className="flex items-center gap-2">
          <Spinner />
          <p className="text-[13px] leading-5 text-text-primary">Working on it now. This takes a few seconds.</p>
        </div>
      )}
      {item.kind === 'with_patient' && (
        <div className="flex items-center gap-2">
          <Spinner />
          <p className="text-[13px] leading-5 text-text-primary">Waiting for {firstName(facts.patient)} to reply.</p>
        </div>
      )}
      {item.next && <p className="text-[13px] leading-5 text-text-primary">{item.next}</p>}
      {agentCase.sideTask && agentCase.handled?.stage === stage && (
        <div className="flex flex-col gap-0.5 rounded-lg bg-[#fff1d6] px-3 py-2.5">
          <p className="text-xs font-medium text-[#8a5a00]">Waiting on {agentCase.sideTask.assignedTo}</p>
          <p className="text-[13px] leading-5 text-[#3d2900]">Task sent: {agentCase.sideTask.name}</p>
        </div>
      )}
      {stage === 'needs_info' && agentCase.task && (
        <div className="flex flex-col gap-0.5 rounded-lg bg-[#fff1d6] px-3 py-2.5">
          <p className="text-xs font-medium text-[#8a5a00]">Waiting on {agentCase.task.assignedTo}</p>
          <p className="text-[13px] leading-5 text-[#3d2900]">Task sent: {agentCase.task.name}</p>
        </div>
      )}
      {stage === 'p2p_requested' && agentCase.task && (
        <div className="flex flex-col gap-0.5 rounded-lg bg-[#fff1d6] px-3 py-2.5">
          <p className="text-xs font-medium text-[#8a5a00]">Waiting on {agentCase.task.assignedTo}</p>
          <p className="text-[13px] leading-5 text-[#3d2900]">Task sent: {agentCase.task.name}</p>
        </div>
      )}
      {stage === 'needs_info' && (
        <button type="button" onClick={() => actions.completeTask(item.id)} className={`self-start ${LINK_BUTTON}`}>
          Prototype: mark the task done
        </button>
      )}
      {stage === 'awaiting_payer' &&
        (agentCase.live ? (
          <p className="text-xs text-text-secondary">Prototype: the payer replies in a few seconds.</p>
        ) : (
          <button
            type="button"
            onClick={() => actions.simulateReply(item.id)}
            className={`inline-flex items-center gap-1 self-start ${LINK_BUTTON}`}
          >
            <MailCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
            Prototype: deliver the payer's answer now
          </button>
        ))}
    </div>
  );
}

/** What the authorizer can do about an item, or what happens next when nothing is theirs to do. */
export default function Options(props: OptionsProps) {
  return (
    <OnTint.Provider value={props.onTint === true}>
      <div className="flex flex-col gap-2.5">
        <OptionSet {...props} />
      </div>
    </OnTint.Provider>
  );
}

function OptionSet(props: OptionsProps) {
  const { item } = props;
  switch (item.kind) {
    case 'review':
    case 'stopped':
      return <ReviewOptions key={`${item.kind}:${item.agentCase.issue?.kind ?? 'clean'}`} {...props} />;
    case 'denied':
      return <DeniedOptions {...props} />;
    case 'confirm':
      return <ConfirmOptions {...props} />;
    case 'patient_text':
      return <PatientTextOptions {...props} />;
    case 'patient_replied':
      return <RepliedOptions {...props} />;
    case 'expiring':
      return <ExpiringOptions {...props} />;
    case 'extension_pending':
      return <PendingExtensionOptions {...props} />;
    case 'visit_before_decision':
      return <VisitDecisionOptions {...props} />;
    case 'visit_before_docs':
      return <VisitDocsOptions {...props} />;
    default:
      return <NextUp {...props} />;
  }
}
