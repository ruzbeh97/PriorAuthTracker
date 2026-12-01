import { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronUp,
  CircleAlert,
  Globe,
  MailCheck,
  Paperclip,
  PlayCircle,
  Plus,
  X,
} from 'lucide-react';
import type { AuthRecord } from '../types';
import { formatAuthDate } from '../utils';
import { autoSubmits, criteriaWithRules, useAgent, watchPhrase } from './agentStore';
import {
  SUBMIT_STEPS,
  caseSummary,
  channelLabel,
  firstName,
  formatWhen,
  portalById,
  stageChip,
  submitStepLabels,
} from './scripts';
import type { AgentCase, AgentStage, CommMessage, Criterion, MemberIssue, QuestionIssue } from './types';
import { AgentChip, AgentMark, ChannelIcon, Spinner } from './ui';

const TRACK = ['Build', 'Review', 'Submit', 'Payer', 'Done'];

/** Stages whose one-line summary adds something the body below does not already say. */
const SUMMARY_STAGES = new Set<AgentStage>(['needs_info', 'draft_ready', 'approved', 'blocked', 'confirm_update']);

function trackIndex(stage: AgentStage): number {
  switch (stage) {
    case 'assembling':
    case 'needs_info':
      return 0;
    case 'draft_ready':
      return 1;
    case 'submitting':
    case 'blocked':
      return 2;
    case 'awaiting_payer':
    case 'denied':
    case 'p2p_requested':
    case 'confirm_update':
      return 3;
    default:
      return 4;
  }
}

export function StageTrack({ stage }: { stage: AgentStage }) {
  const active = trackIndex(stage);
  return (
    <ol className="flex items-center gap-1" aria-label="Progress">
      {TRACK.map((label, index) => {
        const done = index < active || stage === 'approved';
        const current = index === active && stage !== 'approved';
        const stuck = current && stage === 'blocked';
        return (
          <li key={label} className="flex min-w-0 flex-1 flex-col gap-1">
            <span
              className={`h-1 rounded-full ${
                stuck ? 'bg-[#b3261e]' : done ? 'bg-primary' : current ? 'bg-primary/50' : 'bg-black/10'
              }`}
            />
            <span
              className={`text-[11px] leading-4 ${
                stuck
                  ? 'font-medium text-[#b3261e]'
                  : current
                    ? 'font-medium text-primary'
                    : done
                      ? 'text-text-primary'
                      : 'text-text-secondary'
              }`}
            >
              {label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export function CriteriaList({
  agentCase,
  onEvidence,
}: {
  agentCase: AgentCase;
  /** Makes each piece of evidence a link, for screens that can show the document. */
  onEvidence?: (criterion: Criterion) => void;
}) {
  const { state, actions } = useAgent();
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');
  const payer = agentCase.snapshot.payerName;
  const rules = state.setup.payerRules[payer] ?? [];
  const criteria = criteriaWithRules(agentCase, state.setup.payerRules);

  const saveRules = (next: string[]) => {
    const payerRules = { ...state.setup.payerRules };
    if (next.length > 0) payerRules[payer] = next;
    else delete payerRules[payer];
    actions.patchSetup({ payerRules });
  };

  const addRule = () => {
    const text = draft.trim();
    if (!text) return;
    if (!rules.some((rule) => rule.toLowerCase() === text.toLowerCase())) saveRules([...rules, text]);
    setDraft('');
    setAdding(false);
  };

  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-col gap-1.5">
        {criteria.map((row) => {
          const clinic = row.source === 'clinic';
          return (
            <li key={row.id} className="group flex items-start gap-2">
              <span
                className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${
                  row.met ? 'bg-[#256b2a] text-white' : 'bg-[#f5a623] text-white'
                }`}
              >
                {row.met ? <Check className="h-3 w-3" strokeWidth={3} /> : <X className="h-3 w-3" strokeWidth={3} />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[13px] leading-5 text-text-primary">{row.label}</p>
                {row.met && row.evidence && onEvidence ? (
                  <button
                    type="button"
                    onClick={() => onEvidence(row)}
                    className="text-left text-xs leading-4 text-primary hover:underline"
                  >
                    {row.evidence}
                  </button>
                ) : (
                  <p className="text-xs leading-4 text-text-secondary">
                    {row.met ? row.evidence : clinic ? 'Not in the packet yet' : 'Not found in the chart'}
                  </p>
                )}
              </div>
              <span
                className={`mt-0.5 inline-flex h-5 shrink-0 items-center whitespace-nowrap rounded px-1.5 text-[10px] font-medium ${
                  clinic ? 'bg-[#e7eafd] text-primary' : 'bg-outline text-text-secondary'
                }`}
              >
                {clinic ? 'Clinic rule' : `${payer} policy`}
              </span>
              {clinic && (
                <button
                  type="button"
                  aria-label={`Remove rule: ${row.label}`}
                  title="Remove rule"
                  onClick={() => saveRules(rules.filter((rule) => rule !== row.label))}
                  className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded text-text-secondary opacity-0 transition-opacity hover:bg-surface-variant hover:text-text-primary focus:opacity-100 group-hover:opacity-100"
                >
                  <X className="h-3 w-3" strokeWidth={2} />
                </button>
              )}
            </li>
          );
        })}
      </ul>

      {adding ? (
        <div className="flex flex-col gap-2">
          <input
            autoFocus
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') addRule();
              if (event.key === 'Escape') setAdding(false);
            }}
            placeholder="For example: X-ray report attached for every MRI request"
            className="h-8 w-full rounded-lg border border-outline bg-white px-3 text-[13px] text-text-primary outline-none placeholder:text-text-secondary focus:border-primary"
          />
          <p className="text-[11px] leading-4 text-text-secondary">
            The agent checks every {payer} request for this, on top of {payer}'s own criteria.
          </p>
          <div className="flex items-center gap-2">
            <button type="button" disabled={!draft.trim()} onClick={addRule} className={PRIMARY_BUTTON}>
              Add rule
            </button>
            <button
              type="button"
              onClick={() => {
                setAdding(false);
                setDraft('');
              }}
              className={SECONDARY_BUTTON}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div>
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={2} />
            Add a rule for {payer}
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * The payer's criteria, opened in place on a request's card so the authorizer can check the match
 * without leaving the conversation. The full packet and chart are one more click.
 */
export function CriteriaPeek({
  agentCase,
  onEvidence,
  onOpenFiles,
}: {
  agentCase: AgentCase;
  onEvidence?: (criterion: Criterion) => void;
  onOpenFiles: () => void;
}) {
  const { state } = useAgent();
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) panel.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [open]);
  const criteria = criteriaWithRules(agentCase, state.setup.payerRules);
  const met = criteria.filter((row) => row.met).length;
  const filesButton = (
    <button
      type="button"
      onClick={onOpenFiles}
      className="inline-flex items-center gap-1 self-start text-xs font-medium text-primary hover:underline"
    >
      <Paperclip className="h-3.5 w-3.5" strokeWidth={1.75} />
      Open the packet and chart files
    </button>
  );
  if (criteria.length === 0) return filesButton;

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={() => setOpen((before) => !before)}
        aria-expanded={open}
        className="inline-flex items-center gap-1 self-start text-xs font-medium text-primary hover:underline"
      >
        {open ? <ChevronUp className="h-3.5 w-3.5" strokeWidth={2} /> : <ChevronDown className="h-3.5 w-3.5" strokeWidth={2} />}
        {open ? 'Hide' : 'Show'} {agentCase.snapshot.payerName} criteria ({met} of {criteria.length} met)
      </button>
      {open && (
        <div ref={panel} className="flex flex-col gap-3 rounded-lg border border-outline bg-white p-3">
          <CriteriaList agentCase={agentCase} onEvidence={onEvidence} />
          <div className="border-t border-outline pt-2.5">{filesButton}</div>
        </div>
      )}
    </div>
  );
}

export function SectionLabel({ children }: { children: string }) {
  return <p className="text-xs font-medium text-text-secondary">{children}</p>;
}

/** The original message behind an agent update, one click from the full text. */
export function SourceCard({ message }: { message: CommMessage }) {
  const { actions } = useAgent();
  return (
    <button
      type="button"
      onClick={() => actions.openSource(message.id)}
      className="flex w-full items-start gap-2.5 rounded-lg border border-outline bg-white px-3 py-2 text-left transition-colors hover:border-primary/40 hover:bg-[#f6f7ff]"
    >
      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#e7eafd] text-primary">
        <ChannelIcon channel={message.channel} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-xs text-text-secondary">
          {channelLabel(message.channel)} · {formatWhen(message.receivedAt)}
        </span>
        <span className="block truncate text-[13px] font-medium text-text-primary">{message.from}</span>
        <span className="block truncate text-xs text-text-secondary">{message.preview}</span>
      </span>
      <span className="mt-0.5 flex shrink-0 items-center gap-0.5 text-xs font-medium text-primary">
        View
        <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={2} />
      </span>
    </button>
  );
}

export function PortalSource({ agentCase }: { agentCase: AgentCase }) {
  return (
    <div className="flex items-start gap-2.5 rounded-lg border border-outline bg-white px-3 py-2">
      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#e7eafd] text-primary">
        <Globe className="h-4 w-4" strokeWidth={1.75} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-xs text-text-secondary">
          Portal status · {formatWhen(agentCase.portalSourceAt ?? agentCase.updatedAt)}
        </span>
        <span className="block truncate text-[13px] font-medium text-text-primary">
          {portalById(agentCase.portalId).name}
        </span>
        <span className="block truncate text-xs text-text-secondary">
          Status changed to Approved. Reference {agentCase.reference}
        </span>
      </span>
    </div>
  );
}

const PRIMARY_BUTTON =
  'inline-flex h-8 items-center justify-center rounded-full bg-primary px-4 text-sm font-medium text-white transition-colors hover:bg-primary-hover disabled:opacity-40';
const SECONDARY_BUTTON =
  'inline-flex h-8 items-center justify-center rounded-full border border-outline bg-white px-4 text-sm font-medium text-text-primary transition-colors hover:bg-surface-variant';

function DraftReview({ agentCase }: { agentCase: AgentCase }) {
  const appeal = agentCase.round === 'appeal';

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <SectionLabel>{`${agentCase.snapshot.payerName} criteria, matched to the chart`}</SectionLabel>
        <CriteriaList agentCase={agentCase} />
      </div>

      <div className="flex flex-col gap-1.5">
        <SectionLabel>{appeal ? 'Appeal packet' : 'Packet'}</SectionLabel>
        <div className="flex flex-wrap gap-1.5">
          {agentCase.packet.map((item) => {
            const added = item === agentCase.packetAdded;
            return (
              <span
                key={item}
                className={`inline-flex h-6 items-center gap-1 rounded-md border bg-white px-2 text-xs text-text-primary ${
                  added ? 'border-[#256b2a]' : 'border-outline'
                }`}
              >
                <Paperclip className={`h-3 w-3 ${added ? 'text-[#256b2a]' : 'text-text-secondary'}`} strokeWidth={1.75} />
                {item}
                {added && (
                  <span className="rounded bg-[#e3f4e4] px-1 text-[10px] font-medium leading-4 text-[#256b2a]">
                    Added
                  </span>
                )}
              </span>
            );
          })}
        </div>
      </div>

      <DraftDecision agentCase={agentCase} />
    </div>
  );
}

/** Where the draft goes and the approve or send-back controls. */
/** `chat` is set where a message box sits below the card, which takes over from Send back. */
export function DraftDecision({ agentCase, chat = false }: { agentCase: AgentCase; chat?: boolean }) {
  const { state, actions, level } = useAgent();
  const [sendingBack, setSendingBack] = useState(false);
  const [note, setNote] = useState('');
  const [reference, setReference] = useState('');
  const portal = portalById(agentCase.portalId);
  const connected = state.setup.portals.includes(portal.id);
  const appeal = agentCase.round === 'appeal';
  const autopilot = autoSubmits(agentCase, level, state.setup);
  const unmetRules = criteriaWithRules(agentCase, state.setup.payerRules).filter((row) => !row.met).length;

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-text-secondary">
        Goes to <span className="font-medium text-text-primary">{portal.name}</span>
        {portal.name.includes(agentCase.snapshot.payerName)
          ? '.'
          : `, which handles ${agentCase.snapshot.payerName} requests.`}
      </p>

      {level === 3 && !sendingBack && (
        <div className="flex items-start gap-2 rounded-lg bg-[#e7eafd] px-3 py-2">
          {autopilot ? <Spinner /> : <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-primary" strokeWidth={1.75} />}
          <p className="flex-1 text-xs leading-4 text-[#1d2a6b]">
            {autopilot
              ? 'Autopilot: every criterion is met, so the agent submits this without waiting for review.'
              : appeal
                ? 'Autopilot holds appeals for your review.'
                : unmetRules > 0
                  ? `Autopilot is holding this for you: ${unmetRules} ${unmetRules === 1 ? 'criterion is' : 'criteria are'} not met.`
                  : 'Autopilot is holding this for you until the portal is connected.'}
          </p>
        </div>
      )}

      {level === 1 && !sendingBack ? (
        <div className="flex flex-col gap-2 rounded-lg border border-outline bg-white p-3">
          <p className="text-[13px] leading-5 text-text-primary">
            On Assist you submit. File this {appeal ? 'appeal' : 'request'} in {portal.name} with the agent's packet, then
            give the agent the reference number so it can watch for the answer.
          </p>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-text-secondary">Portal reference number</span>
            <input
              value={reference}
              onChange={(event) => setReference(event.target.value)}
              placeholder="Optional"
              className="h-8 rounded-lg border border-outline px-3 text-[13px] tabular-nums text-text-primary outline-none placeholder:text-text-secondary focus:border-primary"
            />
          </label>
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-tour="agent-approve"
              onClick={() => actions.markSubmitted(agentCase.recordId, reference)}
              className={PRIMARY_BUTTON}
            >
              I submitted it
            </button>
            {!chat && (
              <button type="button" onClick={() => setSendingBack(true)} className={SECONDARY_BUTTON}>
                Send back
              </button>
            )}
          </div>
          {chat && <p className="text-xs text-text-secondary">To change the draft first, tell the agent below.</p>}
        </div>
      ) : !connected && !sendingBack ? (
        <div className="flex items-center gap-2 rounded-lg bg-[#fff1d6] px-3 py-2">
          <CircleAlert className="h-4 w-4 shrink-0 text-[#8a5a00]" strokeWidth={1.75} />
          <p className="flex-1 text-xs text-[#5c3d00]">{portal.name} is not connected, so the agent cannot submit.</p>
          <button type="button" onClick={() => actions.openSetup(1)} className="text-xs font-medium text-primary">
            Connect
          </button>
        </div>
      ) : sendingBack ? (
        <div className="flex flex-col gap-2">
          <textarea
            autoFocus
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="What should change? For example: add the 10/21 X-ray report."
            rows={2}
            className="w-full resize-none rounded-lg border border-outline bg-white px-3 py-2 text-[13px] leading-5 text-text-primary outline-none placeholder:text-text-secondary focus:border-primary"
          />
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!note.trim()}
              onClick={() => {
                actions.sendBack(agentCase.recordId, note.trim());
                setSendingBack(false);
                setNote('');
              }}
              className={PRIMARY_BUTTON}
            >
              Send to agent
            </button>
            <button type="button" onClick={() => setSendingBack(false)} className={SECONDARY_BUTTON}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <button
            type="button"
            data-tour="agent-approve"
            onClick={() => actions.approve(agentCase.recordId)}
            className={PRIMARY_BUTTON}
          >
            {appeal ? 'Approve and send appeal' : 'Approve and submit'}
          </button>
          {chat ? (
            <p className="min-w-0 flex-1 text-xs leading-4 text-text-secondary">Or tell the agent below what to change.</p>
          ) : (
            <button type="button" onClick={() => setSendingBack(true)} className={SECONDARY_BUTTON}>
              Send back
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function SubmitProgress({ agentCase }: { agentCase: AgentCase }) {
  const labels = submitStepLabels(agentCase);
  return (
    <ul className="flex flex-col gap-2">
      {labels.map((label, index) => {
        const done = index < agentCase.submitStep || agentCase.submitStep >= SUBMIT_STEPS;
        const current = index === agentCase.submitStep;
        return (
          <li key={label} className="flex items-center gap-2">
            <span className="flex h-4 w-4 shrink-0 items-center justify-center">
              {done ? (
                <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#256b2a] text-white">
                  <Check className="h-3 w-3" strokeWidth={3} />
                </span>
              ) : current ? (
                <Spinner />
              ) : (
                <span className="h-1.5 w-1.5 rounded-full bg-black/20" />
              )}
            </span>
            <span className={`text-[13px] leading-5 ${done || current ? 'text-text-primary' : 'text-text-secondary'}`}>
              {label}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** Why the agent stopped mid-submission, what it already tried, and the fix it needs from a person. */
export function BlockedDecision({ agentCase, onWatch }: { agentCase: AgentCase; onWatch?: () => void }) {
  const issue = agentCase.issue;
  if (!issue) return null;
  if (issue.kind === 'clinical_question') return <QuestionFix agentCase={agentCase} issue={issue} onWatch={onWatch} />;
  return <MemberFix key={issue.triedId} agentCase={agentCase} issue={issue} onWatch={onWatch} />;
}

function WatchStop({ onWatch }: { onWatch?: () => void }) {
  if (!onWatch) return null;
  return (
    <button
      type="button"
      onClick={onWatch}
      className="inline-flex items-center gap-1 self-start text-xs font-medium text-primary hover:underline"
    >
      <PlayCircle className="h-3.5 w-3.5" strokeWidth={2} />
      Watch where it stopped
    </button>
  );
}

/** What the payer asked and what the agent could and could not answer from the chart. */
export function QuestionFacts({ agentCase, issue }: { agentCase: AgentCase; issue: QuestionIssue }) {
  const portal = portalById(agentCase.portalId).name;
  const { payerName } = agentCase.snapshot;
  return (
    <>
      <div className="flex flex-col gap-1 rounded-lg bg-[#fde8e7] px-3 py-2.5">
        <p className="text-xs font-medium text-[#b3261e]">{payerName} asks, in {portal}</p>
        <p className="text-[13px] leading-5 text-[#5c1512]">“{issue.question}”</p>
      </div>

      <div className="flex flex-col gap-1.5">
        <SectionLabel>What the agent did</SectionLabel>
        <ol className="flex flex-col gap-1.5">
          <li className="flex items-start gap-2 text-[13px] leading-5 text-text-primary">
            <Check className="mt-0.5 h-4 w-4 shrink-0 rounded-full bg-[#256b2a] p-0.5 text-white" strokeWidth={3} />
            <span className="flex min-w-0 flex-col gap-1">
              Answered {issue.answered.length} questions from the chart
              <span className="flex flex-col gap-0.5">
                {issue.answered.map((row) => (
                  <span key={row.question} className="text-xs leading-4 text-text-secondary">
                    {row.question}: <span className="text-text-primary">{row.answer}</span> · {row.source}
                  </span>
                ))}
              </span>
            </span>
          </li>
          <li className="flex items-start gap-2 text-[13px] leading-5 text-text-primary">
            <X className="mt-0.5 h-4 w-4 shrink-0 rounded-full bg-[#b3261e] p-0.5 text-white" strokeWidth={3} />
            <span>
              Looked for a {issue.measure} in the {listOf(issue.checked)}. None recorded.
            </span>
          </li>
        </ol>
      </div>

      <p className="text-[13px] leading-5 text-text-secondary">
        The agent doesn't estimate clinical answers. Each one is an attestation {payerName} can audit against the chart.
        The request is saved as a draft in {portal}. <span className="text-text-primary">Nothing was submitted.</span>
      </p>

    </>
  );
}

function QuestionFix({ agentCase, issue, onWatch }: { agentCase: AgentCase; issue: QuestionIssue; onWatch?: () => void }) {
  const { actions } = useAgent();
  const [score, setScore] = useState('');
  const [documented, setDocumented] = useState(false);
  const { patientName, provider } = agentCase.snapshot;
  const value = Number(score);
  const valid = score.trim() !== '' && Number.isFinite(value) && value >= 0 && value <= 100;

  return (
    <div className="flex flex-col gap-3">
      <QuestionFacts agentCase={agentCase} issue={issue} />
      <WatchStop onWatch={onWatch} />

      <div className="flex flex-col gap-2 rounded-lg border border-outline bg-white p-3">
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium text-text-secondary">{issue.measure} at evaluation (0 to 100)</span>
          <input
            value={score}
            inputMode="decimal"
            onChange={(event) => setScore(event.target.value.replace(/[^\d.]/g, ''))}
            placeholder="Score"
            className="h-8 w-32 rounded-lg border border-outline px-3 text-[13px] tabular-nums text-text-primary outline-none placeholder:text-text-secondary focus:border-primary"
          />
        </label>
        <label className="flex items-start gap-2 text-xs leading-4 text-text-primary">
          <input
            type="checkbox"
            checked={documented}
            onChange={(event) => setDocumented(event.target.checked)}
            className="mt-0.5 accent-primary"
          />
          This score is documented in {firstName(patientName)}'s chart or intake form
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!valid || !documented}
            onClick={() => actions.answerQuestion(agentCase.recordId, score)}
            className={PRIMARY_BUTTON}
          >
            Answer and submit
          </button>
          <button type="button" onClick={() => actions.askProvider(agentCase.recordId)} className={SECONDARY_BUTTON}>
            Ask {provider}
          </button>
        </div>
        <div className="flex flex-col gap-0.5 border-t border-outline pt-2">
          <button
            type="button"
            onClick={() => actions.submitNotCollected(agentCase.recordId)}
            className="self-start text-xs font-medium text-primary hover:underline"
          >
            Submit with “Not collected”
          </button>
          <p className="text-[11px] leading-4 text-text-secondary">{issue.fallback}</p>
        </div>
      </div>
    </div>
  );
}

function listOf(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')}, and ${items.at(-1)}`;
}

/** What the portal said about the member ID and what the agent found when it searched. */
export function MemberFacts({ agentCase, issue }: { agentCase: AgentCase; issue: MemberIssue }) {
  const portal = portalById(agentCase.portalId).name;
  const { patientName } = agentCase.snapshot;
  const entered = agentCase.memberId === issue.triedId;
  return (
    <>
      <div className="flex flex-col gap-1 rounded-lg bg-[#fde8e7] px-3 py-2.5">
        <p className="text-xs font-medium text-[#b3261e]">What {portal} said</p>
        <p className="text-[13px] leading-5 text-[#5c1512]">“{issue.portalMessage}”</p>
      </div>

      <div className="flex flex-col gap-1.5">
        <SectionLabel>What the agent tried</SectionLabel>
        <ol className="flex flex-col gap-1.5">
          <li className="flex items-start gap-2 text-[13px] leading-5 text-text-primary">
            <X className="mt-0.5 h-4 w-4 shrink-0 rounded-full bg-[#b3261e] p-0.5 text-white" strokeWidth={3} />
            <span>
              Searched member ID <span className="font-medium tabular-nums">{issue.triedId}</span>
              {entered ? ', the one you entered,' : ' from the chart'} with the date of birth on file. No active
              coverage.
            </span>
          </li>
          <li className="flex items-start gap-2 text-[13px] leading-5 text-text-primary">
            <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#8a5a00]" strokeWidth={2} />
            <span>
              Searched by name and date of birth. Found {patientName} under member ID{' '}
              <span className="font-medium tabular-nums">{issue.foundId}</span>, {issue.foundPlan}, active from{' '}
              {issue.coverageStart}.
            </span>
          </li>
        </ol>
      </div>

      <p className="text-[13px] leading-5 text-text-secondary">
        A new member ID usually means a new card. The agent doesn't change insurance details on its own, because a
        request filed under the wrong member gets denied. <span className="text-text-primary">Nothing was submitted.</span>
      </p>

    </>
  );
}

function MemberFix({ agentCase, issue, onWatch }: { agentCase: AgentCase; issue: MemberIssue; onWatch?: () => void }) {
  const { actions } = useAgent();
  const [memberId, setMemberId] = useState(issue.foundId);
  const portal = portalById(agentCase.portalId).name;
  const { patientName } = agentCase.snapshot;

  return (
    <div className="flex flex-col gap-3">
      <MemberFacts agentCase={agentCase} issue={issue} />
      <WatchStop onWatch={onWatch} />

      <div className="flex flex-col gap-2 rounded-lg border border-outline bg-white p-3">
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium text-text-secondary">Member ID to submit with</span>
          <input
            value={memberId}
            onChange={(event) => setMemberId(event.target.value)}
            className="h-8 rounded-lg border border-outline px-3 text-[13px] tabular-nums text-text-primary outline-none focus:border-primary"
          />
        </label>
        <p className="text-[11px] leading-4 text-text-secondary">
          Filled in with what {portal} found. Check it against {firstName(patientName)}'s current card if you have it.
          The tracker record is updated too.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!memberId.trim()}
            onClick={() => actions.fixMemberId(agentCase.recordId, memberId)}
            className={PRIMARY_BUTTON}
          >
            Update and resubmit
          </button>
          <button type="button" onClick={() => actions.askFrontDesk(agentCase.recordId)} className={SECONDARY_BUTTON}>
            Ask the front desk for the card
          </button>
        </div>
      </div>
    </div>
  );
}

/** On Assist, what the agent read from the reply and the update it wants to make, side by side with the original. */
function ConfirmUpdate({ agentCase, source }: { agentCase: AgentCase; source?: CommMessage }) {
  const { actions } = useAgent();
  const patch = agentCase.proposed?.patch;
  if (!patch) return null;
  const rows = [
    { label: 'Authorization number', value: patch.authNumber },
    {
      label: 'Valid',
      value: `${formatAuthDate(patch.startDate ?? '', '--')} to ${formatAuthDate(patch.endDate ?? '', '--')}`,
    },
    { label: 'State', value: patch.state },
  ];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <SectionLabel>Where this came from</SectionLabel>
        {source ? <SourceCard message={source} /> : <PortalSource agentCase={agentCase} />}
      </div>
      <div className="flex flex-col gap-2 rounded-lg border border-outline bg-white p-3">
        <SectionLabel>Update the agent will record</SectionLabel>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
          {rows.map((row) => (
            <div key={row.label}>
              <dt className="text-xs text-text-secondary">{row.label}</dt>
              <dd className="text-[13px] font-medium text-text-primary">{row.value || '--'}</dd>
            </div>
          ))}
        </dl>
        <p className="text-[11px] leading-4 text-text-secondary">
          Nothing is on the tracker yet. Check it against the original before you confirm.
        </p>
        <div>
          <button type="button" onClick={() => actions.confirmUpdate(agentCase.recordId)} className={PRIMARY_BUTTON}>
            Confirm and record
          </button>
        </div>
      </div>
    </div>
  );
}

function PatientNotice({ agentCase }: { agentCase: AgentCase }) {
  const { state, actions } = useAgent();
  const name = agentCase.snapshot.patientName;
  const first = firstName(name);
  const draft = state.smsDrafts[name];
  if (!agentCase.patientNotice) return null;

  const openThread = () => actions.openComm('sms', { threadId: name });

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-outline bg-white px-3 py-2.5">
      <SectionLabel>Tell the patient</SectionLabel>
      {agentCase.patientNotice === 'drafted' && (
        <>
          <p className="text-[13px] leading-5 text-text-primary">
            {draft ? `“${draft.text}”` : `A text to ${first} is ready to review.`}
          </p>
          <div>
            <button type="button" onClick={openThread} className={PRIMARY_BUTTON}>
              Review and send
            </button>
          </div>
        </>
      )}
      {agentCase.patientNotice === 'sent' && (
        <div className="flex items-center gap-2">
          <Spinner />
          <p className="text-[13px] leading-5 text-text-primary">Text sent. Waiting for {first} to reply.</p>
        </div>
      )}
      {agentCase.patientNotice === 'replied' && (
        <>
          <p className="text-[13px] leading-5 text-text-primary">{first} replied and is ready to schedule.</p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => actions.markReadyToSchedule(agentCase.recordId)}
              className={PRIMARY_BUTTON}
            >
              Move to Ready To Schedule
            </button>
            <button type="button" onClick={openThread} className={SECONDARY_BUTTON}>
              View text
            </button>
          </div>
        </>
      )}
      {agentCase.patientNotice === 'scheduled' && (
        <div className="flex items-center gap-2">
          <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#256b2a] text-white">
            <Check className="h-3 w-3" strokeWidth={3} />
          </span>
          <p className="text-[13px] leading-5 text-text-primary">Moved to Ready To Schedule.</p>
        </div>
      )}
    </div>
  );
}

export function CaseBody({ agentCase, record }: { agentCase: AgentCase; record: AuthRecord }) {
  const { state, actions } = useAgent();
  const source = agentCase.sourceId ? state.messages.find((message) => message.id === agentCase.sourceId) : undefined;
  const portal = portalById(agentCase.portalId);

  switch (agentCase.stage) {
    case 'assembling':
      return (
        <div className="flex items-center gap-2">
          <Spinner />
          <p className="text-[13px] leading-5 text-text-primary">
            {agentCase.round === 'appeal'
              ? 'Writing the appeal and attaching the missing note'
              : `Reading the chart and matching ${agentCase.snapshot.payerName} criteria`}
          </p>
        </div>
      );

    case 'needs_info':
      return (
        <div className="flex flex-col gap-3">
          {source && <SourceCard message={source} />}
          <CriteriaList agentCase={agentCase} />
          {agentCase.task && (
            <div className="flex flex-col gap-1 rounded-lg bg-[#fff1d6] px-3 py-2.5">
              <p className="text-xs font-medium text-[#8a5a00]">Waiting on {agentCase.task.assignedTo}</p>
              <p className="text-[13px] leading-5 text-[#3d2900]">Task sent: {agentCase.task.name}</p>
            </div>
          )}
          <div>
            <button
              type="button"
              onClick={() => actions.completeTask(agentCase.recordId)}
              className="text-xs font-medium text-primary hover:underline"
            >
              Prototype: mark the task done
            </button>
          </div>
        </div>
      );

    case 'draft_ready':
      return <DraftReview agentCase={agentCase} />;

    case 'submitting':
      return <SubmitProgress agentCase={agentCase} />;

    case 'blocked':
      return <BlockedDecision agentCase={agentCase} />;

    case 'confirm_update':
      return <ConfirmUpdate agentCase={agentCase} source={source} />;

    case 'awaiting_payer':
      return (
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-primary" />
            <p className="text-[13px] leading-5 text-text-primary">
              Checking {watchPhrase(state.setup, portal.name)} for the reply
            </p>
          </div>
          <div className="flex items-center gap-2">
            <p className="min-w-0 flex-1 truncate text-xs text-text-secondary">
              {agentCase.reference ? `Reference ${agentCase.reference}` : ''}
            </p>
            <button
              type="button"
              onClick={() => actions.simulateReply(agentCase.recordId)}
              aria-label="Prototype: simulate the payer's reply"
              title="Prototype: simulate the payer's reply"
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-text-secondary transition-colors hover:bg-primary/10 hover:text-primary"
            >
              <MailCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          </div>
          {agentCase.live && (
            <p className="text-xs text-text-secondary">Prototype: the payer replies in a few seconds.</p>
          )}
        </div>
      );

    case 'approved':
      return (
        <div className="flex flex-col gap-3">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
            <div>
              <dt className="text-xs text-text-secondary">Authorization number</dt>
              <dd className="text-[13px] font-medium text-text-primary">{record.authNumber || 'Recording'}</dd>
            </div>
            <div>
              <dt className="text-xs text-text-secondary">Valid</dt>
              <dd className="text-[13px] font-medium text-text-primary">
                {formatAuthDate(record.startDate, '--')} to {formatAuthDate(record.endDate, '--')}
              </dd>
            </div>
          </dl>
          <div className="flex flex-col gap-1.5">
            <SectionLabel>Where this came from</SectionLabel>
            {source ? <SourceCard message={source} /> : <PortalSource agentCase={agentCase} />}
          </div>
          <PatientNotice agentCase={agentCase} />
        </div>
      );

    case 'denied':
      return (
        <div className="flex flex-col gap-3">
          {source && (
            <div className="flex flex-col gap-1.5">
              <SectionLabel>Where this came from</SectionLabel>
              <SourceCard message={source} />
            </div>
          )}
          <div className="flex flex-col gap-1 rounded-lg bg-[#fde8e7] px-3 py-2.5">
            <p className="text-xs font-medium text-[#b3261e]">Payer's reason</p>
            <p className="text-[13px] leading-5 text-[#5c1512]">{agentCase.denialReason}</p>
          </div>
          {agentCase.recommendation && (
            <div className="flex flex-col gap-1">
              <SectionLabel>What the agent found</SectionLabel>
              <p className="text-[13px] leading-5 text-text-primary">{agentCase.recommendation}</p>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => actions.chooseDenialPath(agentCase.recordId, 'appeal')}
              className={PRIMARY_BUTTON}
            >
              Draft an appeal
            </button>
            <button
              type="button"
              onClick={() => actions.chooseDenialPath(agentCase.recordId, 'p2p')}
              className={SECONDARY_BUTTON}
            >
              Request peer-to-peer
            </button>
          </div>
        </div>
      );

    case 'p2p_requested':
      return (
        <div className="flex flex-col gap-1 rounded-lg bg-[#fff1d6] px-3 py-2.5">
          <p className="text-xs font-medium text-[#8a5a00]">Waiting on {agentCase.snapshot.provider}</p>
          <p className="text-[13px] leading-5 text-[#3d2900]">Task sent: {agentCase.task?.name}</p>
        </div>
      );

    default:
      return (
        <p className="text-[13px] leading-5 text-text-primary">
          Nothing needs you. The agent drafts an extension before visits or dates run out.
        </p>
      );
  }
}

export function ActivityLog({ agentCase, defaultOpen = false }: { agentCase: AgentCase; defaultOpen?: boolean }) {
  const { actions } = useAgent();
  const [open, setOpen] = useState(defaultOpen);
  if (agentCase.events.length === 0) return null;
  const Chevron = open ? ChevronUp : ChevronDown;

  return (
    <div className="border-t border-primary/15 pt-2">
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
        className="flex w-full items-center gap-1 text-xs font-medium text-text-secondary hover:text-text-primary"
      >
        <span>What the agent did ({agentCase.events.length})</span>
        <Chevron className="h-3.5 w-3.5" strokeWidth={1.75} />
      </button>
      {open && (
        <ol className="mt-2 flex flex-col gap-1.5">
          {[...agentCase.events].reverse().map((entry) => (
            <li key={entry.id} className="flex items-start gap-2">
              <span
                className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${entry.byUser ? 'bg-text-primary' : 'bg-primary'}`}
              />
              <span className="min-w-0 flex-1 text-xs leading-4 text-text-primary">
                {entry.text}
                {entry.sourceId && (
                  <button
                    type="button"
                    onClick={() => actions.openSource(entry.sourceId!)}
                    className="ml-1 font-medium text-primary hover:underline"
                  >
                    View source
                  </button>
                )}
              </span>
              <span className="shrink-0 text-[11px] leading-4 text-text-secondary">{formatWhen(entry.at)}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** The agent's work on one authorization, shown at the top of the detail panel. */
export default function AgentCasePanel({ record }: { record: AuthRecord }) {
  const { on, state } = useAgent();
  const agentCase = on ? state.cases[record.id] : undefined;
  if (!agentCase) return null;
  const chip = stageChip(agentCase);
  const quiet = agentCase.stage === 'monitoring';

  return (
    <section
      data-tour="agent-case"
      aria-label="Authorization agent"
      className="mx-4 mt-3 flex flex-col gap-3 rounded-xl border border-primary/20 bg-[#f6f7ff] p-3"
    >
      <div className="flex items-center gap-2">
        <AgentMark />
        <span className="text-sm font-medium text-text-primary">Authorization agent</span>
        <span className="ml-auto">
          <AgentChip label={chip.label} tone={chip.tone} />
        </span>
      </div>
      {!quiet && <StageTrack stage={agentCase.stage} />}
      {SUMMARY_STAGES.has(agentCase.stage) && (
        <p className="text-[13px] font-medium leading-5 text-text-primary">
          {caseSummary(agentCase, criteriaWithRules(agentCase, state.setup.payerRules))}
        </p>
      )}
      <CaseBody agentCase={agentCase} record={record} />
      <ActivityLog agentCase={agentCase} />
    </section>
  );
}
