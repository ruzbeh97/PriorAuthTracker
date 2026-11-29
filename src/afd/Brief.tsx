import { useMemo, useState, type ReactNode } from 'react';
import DocumentPreview from '../cart/DocumentPreview';
import { useAgent } from '../agent/agentStore';
import { channelLabel, formatWhen } from '../agent/scripts';
import type { AgentStage, Channel, CommMessage, Criterion } from '../agent/types';
import { caseDocumentsFor, type CaseDocument } from '../agent2/caseDocuments';
import { actorOf, isLogEvent } from '../agent3/model';
import { teamNotes, type Stake } from '../agent4/attention';
import { shortDate } from '../agent4/schedule';
import Actions, { Feedback, type ActionsProps } from './Actions';
import { ConfidenceTag, StateStatus, WhenTag } from './parts';
import { Alert, Button, Disclosure, Emblem, Icon, IconButton, Infocon, LinkButton, Modal, Tag, TextField } from './ui';
import {
  AMOUNT_SOURCE,
  CONFIDENCE,
  ME,
  fullDay,
  payerAliases,
  payerName,
  plural,
  polish,
  riskLine,
  usageLine,
  type WorkItem,
} from './work';

const CHANNEL_ICON: Record<Channel, string> = { email: 'mail', fax: 'print', sms: 'sms', voicemail: 'voicemail' };

/** The original message behind something the agent said, one click from its full text. */
function Source({ message }: { message: CommMessage }) {
  const { actions } = useAgent();
  return (
    <button
      type="button"
      onClick={() => actions.openSource(message.id)}
      className="flex w-full items-start gap-3 rounded-xl border border-ds-line bg-ds-base px-3 py-2 text-left hover:bg-ds-1"
    >
      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-ds-accent-10 text-fg-accent">
        <Icon name={CHANNEL_ICON[message.channel]} size={18} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="ds-support block text-fg-tertiary">
          {channelLabel(message.channel)}, {formatWhen(message.receivedAt)}
        </span>
        <span className="ds-label-s block truncate text-fg-primary">{message.from}</span>
        <span className="ds-body-s block truncate text-fg-secondary">{polish(message.preview)}</span>
      </span>
      <span className="ds-label-s mt-0.5 shrink-0 text-fg-accent">View Original</span>
    </button>
  );
}

const STAKE_ROWS: Array<{ key: keyof Stake; label: string; icon: string }> = [
  { key: 'care', label: 'Care', icon: 'favorite' },
  { key: 'payment', label: 'Payment', icon: 'payments' },
  { key: 'timing', label: 'Timing', icon: 'schedule' },
];

function hasStake(stake: Stake): boolean {
  return STAKE_ROWS.some((row) => !!stake[row.key]);
}

/** What is at risk if the item waits: the patient's care, the clinic's payment, and the clock. */
function Stakes({ stake }: { stake: Stake }) {
  const rows = STAKE_ROWS.filter((row) => stake[row.key]);
  if (rows.length === 0) return null;
  return (
    <dl className="flex flex-col divide-y divide-ds-line rounded-xl border border-ds-line">
      {rows.map(({ key, label, icon }) => (
        <div key={key} className="flex flex-wrap items-start gap-x-3 gap-y-0.5 px-3 py-2">
          <dt className="ds-label-s flex w-[92px] shrink-0 items-center gap-1.5 text-fg-secondary">
            <Icon name={icon} size={16} />
            {label}
          </dt>
          <dd className="ds-body-s min-w-[180px] flex-1 text-fg-primary">
            {polish(stake[key]!)}
            {key === 'payment' && /\$/.test(stake[key]!) && (
              <span className="ml-0.5 inline-flex align-middle">
                <Infocon label="Where this amount comes from">{AMOUNT_SOURCE}</Infocon>
              </span>
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Section({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="ds-label-m text-fg-primary">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

/**
 * The payer's criteria, each matched to the chart. Once a payer has denied the request, its stated
 * reason joins the list at the top, because the agent's count alone would say nothing was wrong.
 */
function Criteria({ item, onEvidence }: { item: WorkItem; onEvidence?: (criterion: Criterion) => void }) {
  const { state, actions } = useAgent();
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');
  const { agentCase, facts } = item;
  const payer = payerName(facts.payer);
  const names = payerAliases(facts.payer);
  const rules = [...new Set(names.flatMap((name) => state.setup.payerRules[name] ?? []))];
  const reason = agentCase.denialReason && (agentCase.stage === 'denied' || agentCase.round === 'appeal') ? agentCase.denialReason : null;
  const canAdd = ['assembling', 'needs_info', 'draft_ready'].includes(agentCase.stage);

  const saveRules = (next: string[]) => {
    const payerRules = { ...state.setup.payerRules };
    for (const name of names) {
      if (next.length > 0) payerRules[name] = next;
      else delete payerRules[name];
    }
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
    <Section
      title={reason ? `${payer} Criteria, Revised After the Denial` : `${payer} Criteria`}
      aside={
        <span className="ds-body-s tabular-nums text-fg-tertiary">
          {facts.met} of {facts.criteria.length} matched to the chart{reason ? `, 1 disputed by ${payer}` : ''}
        </span>
      }
    >
      <ul className="flex flex-col divide-y divide-ds-line rounded-xl border border-ds-line">
        {reason && (
          <li className="flex items-start gap-2.5 bg-ds-danger-bg px-3 py-2">
            <Icon name="cancel" size={18} className="mt-0.5 text-ds-danger" />
            <div className="min-w-0 flex-1">
              <p className="ds-label-s text-fg-primary">{polish(reason)}</p>
              <p className="ds-support text-fg-secondary">
                {payer}’s stated reason for the denial. The agent had matched every criterion, and the reviewer disagreed on this one.
              </p>
            </div>
            <Tag size="xs" tone="danger">
              Not Met, per {payer}
            </Tag>
          </li>
        )}
        {facts.criteria.map((row) => {
          const clinic = row.source === 'clinic';
          return (
            <li key={row.id} className="flex items-start gap-2.5 px-3 py-2">
              <Icon
                name={row.met ? 'check_circle' : 'error'}
                size={18}
                className={`mt-0.5 ${row.met ? 'text-ds-success-fg' : 'text-ds-warning-fg'}`}
              />
              <div className="min-w-0 flex-1">
                <p className="ds-body-s text-fg-primary">
                  <span className="sr-only">{row.met ? 'Met: ' : 'Not met: '}</span>
                  {polish(row.label)}
                </p>
                {row.met && row.evidence && onEvidence ? (
                  <LinkButton onClick={() => onEvidence(row)} className="text-left font-normal">
                    {polish(row.evidence)}
                  </LinkButton>
                ) : (
                  <p className="ds-support text-fg-tertiary">
                    {row.met ? polish(row.evidence ?? '') : clinic ? 'Not in the packet yet' : 'Not found in the chart'}
                  </p>
                )}
              </div>
              <span className="ds-support mt-0.5 shrink-0 text-fg-tertiary">{clinic ? 'Clinic rule' : `${payer} policy`}</span>
              {clinic && (
                <IconButton
                  icon="close"
                  size="xs"
                  label={`Remove the rule: ${row.label}`}
                  onClick={() => saveRules(rules.filter((rule) => rule !== row.label))}
                />
              )}
            </li>
          );
        })}
      </ul>
      {canAdd &&
        (adding ? (
          <form
            className="flex flex-col gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              addRule();
            }}
          >
            <TextField
              label={`Rule for every ${payer} request`}
              name="payer-rule"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="X-ray report attached for every MRI request…"
              hint={`The agent checks this on top of ${payer}’s own criteria.`}
            />
            <div className="flex items-center gap-2">
              <Button kind="primary" type="submit">
                Add Rule
              </Button>
              <Button
                onClick={() => {
                  setAdding(false);
                  setDraft('');
                }}
              >
                Cancel
              </Button>
            </div>
          </form>
        ) : (
          <LinkButton onClick={() => setAdding(true)} className="self-start">
            <Icon name="add" size={16} />
            Add a Rule for {payer}
          </LinkButton>
        ))}
    </Section>
  );
}

/** The documents in the packet. Each opens as it will be sent, without leaving the item. */
function Packet({ item }: { item: WorkItem }) {
  const { record, agentCase, facts } = item;
  const { packet } = useMemo(() => caseDocumentsFor(record, agentCase, facts.criteria), [record, agentCase, facts.criteria]);
  const [openId, setOpenId] = useState<string | null>(null);
  const at = packet.findIndex((doc) => doc.id === openId);
  const open: CaseDocument | undefined = packet[at];
  const title = agentCase.round === 'appeal' ? 'Appeal Packet' : agentCase.round === 'extension' ? 'Extension Packet' : 'Packet';

  return (
    <Section title={title} aside={<span className="ds-body-s text-fg-tertiary">{plural(packet.length, 'document')}</span>}>
      <ul className="flex flex-col divide-y divide-ds-line rounded-xl border border-ds-line">
        {packet.map((doc) => (
          <li key={doc.id}>
            <button
              type="button"
              onClick={() => setOpenId(doc.id)}
              className="flex min-h-9 w-full items-center gap-2.5 px-3 py-1.5 text-left first:rounded-t-xl last:rounded-b-xl hover:bg-ds-1"
            >
              {doc.drafted ? <Emblem size={16} /> : <Icon name="description" size={18} className="text-fg-secondary" />}
              <span className="min-w-0 flex-1">
                <span className="ds-body-s block truncate text-fg-primary">{doc.title}</span>
                <span className="ds-support block truncate text-fg-tertiary">
                  {doc.drafted
                    ? 'Written by the agent'
                    : doc.supports.length > 0
                      ? `Evidence for ${plural(doc.supports.length, 'criterion', 'criteria')}`
                      : `${polish(doc.source)}, ${plural(doc.pages, 'page')}`}
                </span>
              </span>
              {doc.added && <Tag tone="success">Added</Tag>}
              <span className="ds-label-s shrink-0 text-fg-accent">Preview</span>
            </button>
          </li>
        ))}
      </ul>
      {open && (
        <Modal
          title={open.title}
          width={760}
          onClose={() => setOpenId(null)}
          footer={
            <>
              <span className="ds-body-s mr-auto tabular-nums text-fg-tertiary">
                Document {at + 1} of {packet.length}
              </span>
              <Button disabled={at <= 0} onClick={() => setOpenId(packet[at - 1].id)}>
                Previous
              </Button>
              <Button disabled={at >= packet.length - 1} onClick={() => setOpenId(packet[at + 1].id)}>
                Next
              </Button>
              <Button kind="primary" data-autofocus onClick={() => setOpenId(null)}>
                Done
              </Button>
            </>
          }
        >
          <p className="ds-body-s pb-3 text-fg-tertiary">
            {open.drafted ? 'The agent wrote this from the chart. Check it before you approve.' : `${polish(open.source)}, ${open.date}`}
          </p>
          <div className="rounded-xl bg-ds-2 p-4">
            <DocumentPreview document={open} facility={record.facility} />
          </div>
        </Modal>
      )}
    </Section>
  );
}

function longDay(date: Date): string {
  return new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' }).format(date);
}

/** The approval as the tracker has it, and how the visits on the schedule line up with it. */
function Coverage({ item }: { item: WorkItem }) {
  const { record, facts } = item;
  const { coverage } = facts;
  const showApproval = coverage.approved && (coverage.tracksVisits || !!coverage.end);
  const unapproved = !coverage.approved && record.visitsCompleted > 0;
  if (!showApproval && !unapproved && coverage.booked.length === 0) return null;
  const used = record.visitsAuthorized > 0 ? Math.min(1, record.visitsCompleted / record.visitsAuthorized) : 0;

  return (
    <Section title="Approval and Visits">
      {showApproval && (
        <div className="flex flex-col gap-1.5 rounded-xl border border-ds-line px-3 py-2">
          <p className="ds-body-s flex items-baseline justify-between gap-2 text-fg-primary">
            <span className="font-medium tabular-nums">{usageLine(item)}</span>
            {coverage.tracksVisits && <span className="tabular-nums text-fg-tertiary">{coverage.visitsLeft} left</span>}
          </p>
          {coverage.tracksVisits && (
            <div
              role="progressbar"
              aria-label="Visits used"
              aria-valuemin={0}
              aria-valuemax={record.visitsAuthorized}
              aria-valuenow={record.visitsCompleted}
              className="h-1.5 overflow-hidden rounded-full bg-ds-3"
            >
              <div
                className={`h-full rounded-full ${coverage.visitsLeft <= 3 ? 'bg-ds-warning' : 'bg-ds-accent'}`}
                style={{ width: `${used * 100}%` }}
              />
            </div>
          )}
          <p className="ds-support text-fg-tertiary">
            {record.authNumber ? (
              <>
                Authorization <span translate="no">{record.authNumber}</span>
              </>
            ) : (
              'Authorization on file'
            )}
            {coverage.end ? `, ends ${fullDay(coverage.end)}` : ''}
          </p>
        </div>
      )}
      {unapproved && (
        <Alert tone="warning">
          {plural(record.visitsCompleted, 'visit')} already happened with no approval in place. {record.visitsCompleted === 1 ? 'It' : 'They'} may not
          be paid unless {payerName(facts.payer)} approves care from the first visit.
        </Alert>
      )}
      {coverage.booked.length > 0 && (
        <ul aria-label="Visits on the schedule" className="flex flex-col divide-y divide-ds-line rounded-xl border border-ds-line">
          {coverage.booked.map((date) => {
            const covered = !coverage.uncovered.includes(date);
            return (
              <li key={date.getTime()} className="flex min-h-9 items-center gap-2 px-3 py-1">
                <Icon name="event" size={18} className="text-fg-secondary" />
                <span className="ds-body-s min-w-0 flex-1 text-fg-primary">{longDay(date)}</span>
                <Tag size="xs" tone={covered ? 'success' : 'danger'} icon={covered ? 'check' : 'error'}>
                  {covered ? 'Covered' : coverage.approved ? 'Not Covered' : 'Not Covered Yet'}
                </Tag>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}

const LOG_RECENT = 4;

/** Everything the agents and the people around them did on this request, newest last. */
function Log({ item }: { item: WorkItem }) {
  const { actions } = useAgent();
  const [all, setAll] = useState(false);
  const events = item.agentCase.events.filter(isLogEvent);
  if (events.length === 0) return null;
  const shown = all ? events : events.slice(-LOG_RECENT);
  return (
    <Section
      title="Activity"
      aside={
        events.length > LOG_RECENT && (
          <LinkButton onClick={() => setAll((before) => !before)} aria-expanded={all}>
            {all ? 'Show Recent' : `Show All ${events.length}`}
          </LinkButton>
        )
      }
    >
      <ol className="flex flex-col">
        {shown.map((entry, index) => {
          const actor = actorOf(entry);
          return (
            <li key={entry.id} className="flex gap-2">
              <span className="flex w-5 shrink-0 flex-col items-center gap-1 pt-1">
                {actor === 'you' ? (
                  <Icon name="person" size={18} className="text-fg-secondary" />
                ) : actor === 'others' ? (
                  <Icon name="group" size={18} className="text-fg-secondary" />
                ) : (
                  <Emblem size={18} />
                )}
                {index < shown.length - 1 && <span aria-hidden="true" className="w-px flex-1 bg-ds-line-strong" />}
              </span>
              <div className="min-w-0 flex-1 pb-3">
                <p className="ds-body-s text-fg-primary">
                  {polish(entry.text)}
                  {entry.sourceId && (
                    <LinkButton onClick={() => actions.openSource(entry.sourceId!)} className="ml-1.5">
                      View Source
                    </LinkButton>
                  )}
                </p>
                <p className="ds-support text-fg-tertiary">{formatWhen(entry.at)}</p>
              </div>
            </li>
          );
        })}
      </ol>
    </Section>
  );
}

const CRITERIA_STAGES = new Set<AgentStage>(['draft_ready', 'needs_info', 'assembling', 'submitting', 'blocked', 'denied']);
const PACKET_STAGES = new Set<AgentStage>(['draft_ready', 'submitting', 'blocked']);

/** The evidence behind an item: criteria, the packet, the approval and the schedule, messages, and team notes. */
function Evidence({ item, onEvidence }: { item: WorkItem; onEvidence?: (criterion: Criterion) => void }) {
  const { state } = useAgent();
  const { record, agentCase, facts } = item;
  const shown = new Set(item.sourceIds);
  const messages = state.messages
    .filter((message) => message.recordId === record.id && !shown.has(message.id))
    .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt))
    .slice(0, 3);
  const notes = teamNotes(record);
  return (
    <>
      {CRITERIA_STAGES.has(agentCase.stage) && facts.criteria.length > 0 && <Criteria item={item} onEvidence={onEvidence} />}
      {PACKET_STAGES.has(agentCase.stage) && agentCase.packet.length > 0 && <Packet item={item} />}
      <Coverage item={item} />
      {messages.length > 0 && (
        <Section title="Messages About This Authorization">
          <div className="flex flex-col gap-2">
            {messages.map((message) => (
              <Source key={message.id} message={message} />
            ))}
          </div>
        </Section>
      )}
      {notes.length > 0 && (
        <Section title="Team Notes">
          <ul className="flex flex-col gap-2">
            {notes.slice(0, 3).map((note) => (
              <li key={note.id} className="border-l-2 border-ds-line-strong pl-3">
                <p className="ds-body-s text-fg-primary">{polish(note.text)}</p>
                <p className="ds-support text-fg-tertiary">
                  {note.author === ME ? 'You' : note.author}, {shortDate(note.timestamp)}
                </p>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}

/** How sure the agent is, and what that rests on. */
function ConfidenceNote({ item }: { item: WorkItem }) {
  if (!item.confidence) return null;
  return (
    <p className="ds-body-s flex flex-wrap items-start gap-x-2 text-fg-secondary">
      <ConfidenceTag level={item.confidence.level} />
      <span className="min-w-[200px] flex-1 pt-0.5">{polish(item.confidence.text)}</span>
    </p>
  );
}

export interface BriefProps extends Pick<ActionsProps, 'onWatchLive' | 'onWatchStop'> {
  item: WorkItem;
  /**
   * `page` has room for two columns. `card` is the request page's chat column. `row` is a table row
   * opened in place, where the row above already says when, who, and why.
   */
  layout: 'page' | 'card' | 'row';
  /** True where the agent's browser is on screen. */
  paced?: boolean;
  /** True once the authorizer has acted on this item in this sitting. */
  acted?: boolean;
  onActed?: () => void;
  /** Shows the chart document behind a criterion, where the page can. */
  onEvidence?: (criterion: Criterion) => void;
}

/**
 * One authorization, told the same way every time: what happened, what it means, and what the
 * authorizer can do about it, with the evidence underneath. A routine item says only its headline,
 * how sure the agent is, and the one step to take. The rest is a click away.
 */
export default function Brief({ item, layout, paced = false, acted = false, onActed, onEvidence, onWatchLive, onWatchStop }: BriefProps) {
  const { state } = useAgent();
  const waiting = item.lane !== 'track';
  const sources = item.sourceIds.flatMap((id) => state.messages.find((message) => message.id === id) ?? []).slice(0, 2);
  const meaning = !!item.why || !!item.confidence || hasStake(item.stake);
  const risk = item.lane === 'risk' ? riskLine(item) : '';
  const actions = { item, paced, onActed, onWatchLive, onWatchStop };
  // A row opened in place has the room of a page.
  const page = layout !== 'card';
  const headline = polish(item.headline);

  // A request's own page says when and its status in the bar across the top, and an open row says
  // them in the row itself, so neither says them again here.
  const head = layout !== 'row' && (
    <header className="flex flex-col gap-2">
      {layout === 'page' && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {waiting && <WhenTag item={item} />}
          <StateStatus item={item} />
        </div>
      )}
      <h2 className={`text-pretty text-fg-primary ${page ? 'ds-h3' : 'ds-label-l'}`}>{headline}</h2>
    </header>
  );

  const sourceList = sources.length > 0 && (
    <div data-tour="agent-source" className="flex flex-col gap-2">
      {sources.map((message) => (
        <Source key={message.id} message={message} />
      ))}
    </div>
  );

  const happened = (
    <Section title="What Happened">
      <p className={`text-fg-primary ${page ? 'ds-body-m' : 'ds-body-s'} max-w-[68ch]`}>{polish(item.happened)}</p>
      {sourceList}
    </Section>
  );

  const means = meaning && (
    <Section title="What It Means">
      {item.why && <p className={`text-fg-primary ${page ? 'ds-body-m' : 'ds-body-s'} max-w-[68ch]`}>{polish(item.why)}</p>}
      <Stakes stake={item.stake} />
      <ConfidenceNote item={item} />
    </Section>
  );

  if (item.routine) {
    return (
      <article aria-label={headline} className="@container flex flex-col gap-4">
        {head}
        {sourceList}
        <ConfidenceNote item={item} />
        <Actions {...actions} show="main" />
        <Disclosure label="Details and Other Options">
          <div className="flex flex-col gap-5">
            <Actions {...actions} show="rest" />
            <Section title="What Happened">
              <p className="ds-body-s max-w-[68ch] text-fg-primary">{polish(item.happened)}</p>
            </Section>
            {(item.why || hasStake(item.stake)) && (
              <Section title="What It Means">
                {item.why && <p className="ds-body-s max-w-[68ch] text-fg-primary">{polish(item.why)}</p>}
                <Stakes stake={item.stake} />
              </Section>
            )}
            <Evidence item={item} onEvidence={onEvidence} />
            <Log item={item} />
          </div>
        </Disclosure>
        <Feedback />
      </article>
    );
  }

  return (
    <article aria-label={headline} className="@container flex flex-col gap-5">
      {head}
      {acted && !waiting && (
        <Alert tone="success" live>
          {item.kind === 'working' ? 'Done. The agent is on it now, and nothing more is needed from you.' : 'Done. Nothing more is needed from you here.'}
        </Alert>
      )}
      {risk && (
        <Alert tone={item.due?.tone === 'danger' || item.kind === 'stopped' || item.kind === 'denied' ? 'danger' : 'warning'} title="What Is at Risk">
          {polish(risk)}
        </Alert>
      )}
      <div
        className={
          page
            ? 'grid grid-cols-1 gap-x-8 gap-y-5 @min-[700px]:grid-cols-[minmax(0,1fr)_minmax(288px,380px)]'
            : 'flex flex-col gap-5'
        }
      >
        <div className="flex min-w-0 flex-col gap-5">
          {happened}
          {means}
        </div>
        <div className="flex min-w-0 flex-col gap-3">
          <Section title={waiting ? 'What You Can Do' : 'What Happens Next'}>
            <Actions {...actions} />
          </Section>
          {waiting && <Feedback />}
        </div>
      </div>
      <div
        className={`border-t border-ds-line pt-5 ${
          page ? 'grid grid-cols-1 gap-x-8 gap-y-5 @min-[700px]:grid-cols-2' : 'flex flex-col gap-5'
        }`}
      >
        <div className="flex min-w-0 flex-col gap-5">
          <Evidence item={item} onEvidence={onEvidence} />
        </div>
        <Log item={item} />
      </div>
    </article>
  );
}

/** What the scale's three levels mean, for a legend. */
export function ConfidenceLegend() {
  return (
    <ul className="flex flex-col gap-1.5">
      {(Object.keys(CONFIDENCE) as Array<keyof typeof CONFIDENCE>).map((level) => (
        <li key={level} className="ds-body-s flex flex-wrap items-center gap-x-2 text-fg-secondary">
          <ConfidenceTag level={level} />
          {CONFIDENCE[level].means}
        </li>
      ))}
    </ul>
  );
}
