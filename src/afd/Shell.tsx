import { useMemo, useState, type ReactNode } from 'react';
import { OPEN_CREATE_AUTH_EVENT } from '../components/CreateAuthDrawer';
import { useAgent } from '../agent/agentStore';
import { LEVEL_STEP, formatWhen, levelName } from '../agent/scripts';
import type { AgentCase } from '../agent/types';
import { buildFeed, patientList, type FeedItem } from '../agent3/model';
import QueryContainer from '../agent3/QueryContainer';
import { ConfidenceTag } from './parts';
import { useQuickAction } from './quick';
import {
  Alert,
  Button,
  Checkbox,
  Chip,
  Emblem,
  Icon,
  LinkButton,
  Modal,
  ScoreCard,
  Segmented,
  Tag,
  type Choice,
} from './ui';
import {
  AMOUNT_SOURCE,
  SCOPES,
  duration,
  exposure,
  measuresOf,
  money,
  needsYou,
  payerName,
  percent,
  plural,
  polish,
  titleCase,
  type Scope,
  type WorkItem,
} from './work';

/** The white panel every redesigned page sits in, which is also where its tokens and type take effect. */
export function PageFrame({ children, title }: { children: ReactNode; /** The page's name, for pages that do not show one. */ title?: string }) {
  return (
    <div className="afd flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-lg border border-ds-line bg-ds-base">
      {title && <h1 className="sr-only">{title}</h1>}
      {children}
    </div>
  );
}

/** The bar across the top of a page: which view is open, then the agents' level and settings. */
export function PageHeader<T extends string>({
  views,
  view,
  onView,
}: {
  views: Array<Choice<T>>;
  view: T;
  onView: (view: T) => void;
}) {
  const { on, level, levels, actions } = useAgent();
  return (
    <header className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-ds-line px-4 py-2">
      <Segmented label="Prior authorization view" options={views} value={view} onChange={onView} />
      <span className="flex-1" />
      {on && (
        <>
          {/* The first thing to go on a small window. It is also under Help in the sidebar. */}
          <span className="hidden min-[1180px]:inline-flex">
            <LinkButton onClick={actions.startTutorial}>Replay Tour</LinkButton>
          </span>
          {levels && (
            <Chip
              selected
              aria-pressed={undefined}
              data-tour="agent-level"
              title="Change how much the agents do without asking"
              onClick={() => actions.openSetup(LEVEL_STEP)}
            >
              Level {level}:<span className="font-normal">{titleCase(levelName(level))}</span>
            </Chip>
          )}
          <Button icon="settings" onClick={() => actions.openSetup(0)}>
            Agent Settings
          </Button>
        </>
      )}
      <Button kind="secondary" icon="add" onClick={() => window.dispatchEvent(new CustomEvent(OPEN_CREATE_AUTH_EVENT))}>
        Create Authorization
      </Button>
    </header>
  );
}

/** A page's scrolling body, as a container its layout can measure. */
export function PageBody({ children, scroll = true }: { children: ReactNode; scroll?: boolean }) {
  return (
    <QueryContainer
      className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
      containerClassName={scroll ? 'min-h-0 flex-1 overflow-y-auto' : 'flex min-h-0 flex-1'}
    >
      {children}
    </QueryContainer>
  );
}

/** Shown until setup is finished, since the agents hold no requests before then. */
export function Welcome({ title, children }: { title: string; children: string }) {
  const { actions } = useAgent();
  return (
    <div className="mx-auto flex min-h-full w-full max-w-[560px] flex-col items-start justify-center gap-4 px-6 py-12">
      <Emblem size={56} />
      <h1 className="ds-h2 text-balance text-fg-primary">{title}</h1>
      <p className="ds-body-l text-fg-secondary">{children}</p>
      <p className="ds-body-m text-fg-secondary">
        To turn them on, connect your clinic inbox and payer portals. Setup and a short tour take about two minutes.
      </p>
      <div className="flex flex-wrap items-center gap-3 pt-1">
        <Button kind="primary" size="m" onClick={() => actions.openSetup(0)}>
          Set Up the Agents
        </Button>
        <Button kind="tertiary" size="m" onClick={actions.startTutorial}>
          Show Me How They Work
        </Button>
      </div>
    </div>
  );
}

/** Whose authorizations a page lists. Work nobody is assigned to counts as the team's. */
export function ScopeSwitch({ scope, counts, onChange }: { scope: Scope; counts: Record<Scope, number>; onChange: (scope: Scope) => void }) {
  return (
    <Segmented
      label="Whose authorizations to show"
      options={SCOPES.map((entry) => ({ ...entry, count: counts[entry.id] }))}
      value={scope}
      onChange={onChange}
    />
  );
}

/**
 * Signing off several routine items in one go. Each is listed with the step it takes and what that
 * step does, and any of them can be left out before anything happens.
 */
export function SignOffSeveral({
  items,
  onClose,
  onSigned,
}: {
  /** Items the agent is sure of, each with one step and nothing to fill in. */
  items: WorkItem[];
  onClose: () => void;
  /** Called with the items that were signed off, after their steps are taken. */
  onSigned: (items: WorkItem[]) => void;
}) {
  const quick = useQuickAction();
  const [left, setLeft] = useState<string[]>([]);
  const picked = items.filter((item) => !left.includes(item.id));
  return (
    <Modal
      title={`Sign off ${plural(picked.length, 'routine item')}`}
      onClose={onClose}
      width={600}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            kind="primary"
            data-autofocus
            disabled={picked.length === 0}
            onClick={() => {
              for (const item of picked) quick(item)?.run();
              onSigned(picked);
              onClose();
            }}
          >
            Sign Off {picked.length}
          </Button>
        </>
      }
    >
      <p className="ds-body-m pb-3 text-fg-secondary">
        The agent is sure of each of these, and none needs anything filled in. Untick any you want to look at first.
      </p>
      <ul className="flex flex-col divide-y divide-ds-line rounded-xl border border-ds-line">
        {items.map((item) => {
          const action = quick(item);
          return (
            <li key={item.id} className="flex items-start gap-2 px-2 py-2">
              <Checkbox
                label={`Sign off ${item.facts.patient}`}
                checked={!left.includes(item.id)}
                onChange={(next) => setLeft((before) => (next ? before.filter((id) => id !== item.id) : [...before, item.id]))}
              />
              <div className="min-w-0 flex-1 pt-0.5">
                <p className="ds-label-s flex flex-wrap items-center gap-x-2 text-fg-primary">
                  {item.facts.patient}
                  <span className="font-normal text-fg-tertiary">
                    {item.facts.service}, {payerName(item.facts.payer)}
                  </span>
                </p>
                <p className="ds-body-s text-fg-primary">
                  <span className="font-medium">{action?.label}.</span> {action?.effect}
                </p>
              </div>
              <ConfidenceTag level="sure" short />
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}

/** Says what was just signed off in one go, to anyone listening as well as anyone looking. */
export function BatchNotice({ count, onDismiss }: { count: number; onDismiss: () => void }) {
  return (
    <Alert
      tone="success"
      live
      actions={
        <Button kind="tertiary" onClick={onDismiss}>
          Dismiss
        </Button>
      }
    >
      {plural(count, 'item')} signed off. The agents have {count === 1 ? 'it' : 'them'} from here, and will tell you when a payer or a patient
      answers.
    </Alert>
  );
}

const ACTOR_ICON = { you: 'person', others: 'group' } as const;

/** One line of the activity log: who did it, what, which request, and when. */
function FeedLine({ item, onOpenRecord }: { item: FeedItem; onOpenRecord: (recordId: string) => void }) {
  const { actions } = useAgent();
  const only = item.cases.length === 1 ? item.cases[0] : null;
  return (
    <li className="flex items-start gap-2 py-2">
      <span className="flex h-5 w-5 shrink-0 items-center justify-center pt-0.5">
        {item.actor === 'you' || item.actor === 'others' ? (
          <Icon name={ACTOR_ICON[item.actor]} size={18} className="text-fg-secondary" />
        ) : (
          <Emblem size={18} />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <p className="ds-body-s text-fg-primary">
          {polish(item.text)}
          {item.sourceId && (
            <LinkButton onClick={() => actions.openSource(item.sourceId!)} className="ml-1.5">
              View Source
            </LinkButton>
          )}
        </p>
        <p className="ds-support flex flex-wrap items-center gap-x-2 text-fg-tertiary">
          {only ? (
            <button type="button" onClick={() => onOpenRecord(only.recordId)} className="min-h-6 rounded hover:text-fg-accent hover:underline">
              {only.snapshot.patientName}
            </button>
          ) : (
            <span title={item.cases.map((entry) => entry.snapshot.patientName).join(', ')}>
              {item.cases.length} requests: {patientList(item.cases)}
            </span>
          )}
          <span>{formatWhen(item.at)}</span>
        </p>
      </div>
    </li>
  );
}

const FEED_PAGE = 6;

/** What the agents and the people around them did, newest first, across every request on the page. */
export function Feed({ cases, onOpenRecord, page = FEED_PAGE }: { cases: AgentCase[]; onOpenRecord: (recordId: string) => void; page?: number }) {
  const [limit, setLimit] = useState(page);
  const feed = useMemo(() => buildFeed(cases), [cases]);
  if (feed.length === 0) return <p className="ds-body-s text-fg-tertiary">Nothing is logged yet. Each step an agent takes shows up here.</p>;
  return (
    <div className="flex flex-col">
      <ol className="flex flex-col divide-y divide-ds-line">
        {feed.slice(0, limit).map((entry) => (
          <FeedLine key={entry.id} item={entry} onOpenRecord={onOpenRecord} />
        ))}
      </ol>
      {feed.length > limit && (
        <LinkButton onClick={() => setLimit((current) => current + page)} className="self-start">
          Show More
        </LinkButton>
      )}
    </div>
  );
}

/**
 * The measures the problem statement asks a clinic to watch, in place of counts about the agents:
 * what needs a person, what is at risk, how fast a signed order becomes a request, and how often
 * the payer says yes the first time.
 */
export function MeasureCards({ items, wide = false }: { items: WorkItem[]; wide?: boolean }) {
  const waiting = needsYou(items);
  const atRisk = waiting.filter((item) => item.lane === 'risk').length;
  const open = exposure(items);
  const measures = useMemo(() => measuresOf(items.map((item) => item.agentCase)), [items]);
  const time = measures.timeToSubmit === null ? null : duration(measures.timeToSubmit);
  return (
    <div className={`grid grid-cols-1 gap-3 @min-[640px]:grid-cols-2 ${wide ? '@min-[1100px]:grid-cols-5' : '@min-[1100px]:grid-cols-4'}`}>
      <ScoreCard
        heading="h2"
        title="Needs You"
        subtitle="Authorizations waiting on a decision"
        value={String(waiting.length)}
        info="Everything that waits on a person, across both agents: drafts to approve, denials, approvals running out, and texts to send."
      >
        {atRisk > 0 ? <Tag tone="danger">{atRisk} at Risk</Tag> : <Tag tone="success">None at Risk</Tag>}
        <span>{waiting.length - atRisk} ready to finish</span>
      </ScoreCard>
      <ScoreCard
        heading="h2"
        title="Visits at Risk"
        subtitle="Booked visits with no approval yet"
        value={String(open.visits)}
        unit={open.visits === 1 ? 'visit' : 'visits'}
        info={AMOUNT_SOURCE}
      >
        {open.visits > 0 ? (
          <>
            <Tag tone="warning">About {money(open.amount)}</Tag>
            <span>{plural(open.patients.length, 'patient')}</span>
          </>
        ) : (
          <span>Every booked visit is covered</span>
        )}
      </ScoreCard>
      <ScoreCard
        heading="h2"
        title="Time to Submission"
        subtitle="Signed order to submitted request, median"
        value={time?.value ?? 'None'}
        unit={time ? time.unit : 'yet'}
        info="Counted from the moment an agent picks up a signed order to the moment the complete request is submitted, for requests the agents have taken from order to submission since setup."
      >
        <span>
          {measures.submitted > 0
            ? `Across ${plural(measures.submitted, 'request')} since setup`
            : 'No request has gone from order to submission since setup'}
        </span>
      </ScoreCard>
      <ScoreCard
        heading="h2"
        title="First-Pass Approval"
        subtitle="Approved without a resubmission"
        value={measures.answered > 0 ? percent(measures.firstPass, measures.answered) : 'None'}
        unit={measures.answered > 0 ? '%' : 'yet'}
        info="Of the requests a payer has answered, the share it approved the first time, with no denial and no request for more information."
      >
        <span>
          {measures.firstPass} of {plural(measures.answered, 'answer')}
        </span>
      </ScoreCard>
      {wide && (
        <ScoreCard
          heading="h2"
          title="Override Rate"
          subtitle="Drafts sent back to be changed"
          value={measures.decided > 0 ? percent(measures.sentBack, measures.decided) : 'None'}
          unit={measures.decided > 0 ? '%' : 'yet'}
          info="Of the drafts a person has decided on, the share they sent back to the agent with a note instead of approving."
        >
          <span>
            {measures.sentBack} of {plural(measures.decided, 'decision')}
          </span>
        </ScoreCard>
      )}
    </div>
  );
}
