import type { Certainty } from '../agent4/attention';
import type { AgentId } from '../agent3/model';
import { stateOf } from '../afd42/queue';
import { hasReviewFixes, usePrototypeVersion } from '../prototypeVersion';
import { DotStatus, Emblem, Icon, Tag } from './ui';
import { AGENT_TITLE, CONFIDENCE, DUE_TONE, payerName, polish, stateTone, titleCase, type WorkItem } from './work';

/** "Answer by Dec 12" is "By Dec 12" where a column already says the tag is a date. */
function shortDue(label: string): string {
  return titleCase(label.replace(/^Answer by /, 'By '));
}

/**
 * When an item's consequence lands: the first thing a row says. Authorization work runs on visit
 * dates and end dates, so the date leads and the eye can run down a column of them.
 */
export function WhenTag({ item, done = false }: { item: WorkItem; done?: boolean }) {
  if (done) {
    return (
      <Tag tone="success" icon="check">
        Done
      </Tag>
    );
  }
  if (item.due) return <Tag tone={DUE_TONE[item.due.tone]}>{shortDue(item.due.label)}</Tag>;
  if (item.lane === 'finish') return <Tag tone="accent">Ready</Tag>;
  if (item.lane === 'risk') return <Tag tone="danger">Now</Tag>;
  if (item.lane === 'soon') return <Tag tone="warning">Soon</Tag>;
  return null;
}

/** How far the agent would vouch for what it says, on the one scale every screen uses. */
export function ConfidenceTag({ level, short = false }: { level: Certainty; short?: boolean }) {
  const { label, tone, icon, means } = CONFIDENCE[level];
  return (
    <Tag size="xs" tone={tone} icon={icon} title={`${label}. ${means}`}>
      {short ? label.replace(' Confidence', '') : label}
      {short && <span className="sr-only"> confidence</span>}
    </Tag>
  );
}

/**
 * The one status a request carries: the tracker's State. What the agents are doing about it is said
 * in words beside it. Agent 4.2 adds Denied as a state, and names an appeal or extension in flight,
 * and since this is the one place a State is drawn, its list, panel, table, and request page agree.
 */
export function StateStatus({ item, className = '' }: { item: WorkItem; className?: string }) {
  const { version } = usePrototypeVersion();
  const { label, tone } = hasReviewFixes(version) ? stateOf(item) : { label: item.record.state, tone: stateTone(item.record.state) };
  return (
    <DotStatus tone={tone} className={className}>
      {label}
    </DotStatus>
  );
}

/** Which agent holds a request, as the emblem and the agent's name. */
export function AgentName({ agent, short = false }: { agent: AgentId; short?: boolean }) {
  const name = AGENT_TITLE[agent];
  return (
    <span className="ds-body-s inline-flex min-w-0 items-center gap-1.5 text-fg-primary" title={name}>
      <Emblem size={16} />
      <span className="min-w-0 truncate">{short ? name.replace(' Agent', '') : name}</span>
    </span>
  );
}

/**
 * The service and the payer, which is what tells two requests for one patient apart. `onTint` is
 * for a row with a tinted background, where the lighter grey would be too faint to read.
 */
export function ServiceLine({ item, onTint = false }: { item: WorkItem; onTint?: boolean }) {
  return (
    <span className={`ds-support block truncate ${onTint ? 'text-fg-secondary' : 'text-fg-tertiary'}`}>
      {item.facts.service}, {payerName(item.facts.payer)}
    </span>
  );
}

/** A line for an empty list: what would appear here, so the space reads as "nothing to do" and not as broken. */
export function Empty({ icon = 'check_circle', children }: { icon?: string; children: string }) {
  return (
    <p className="ds-body-s flex items-start gap-2 px-4 py-5 text-fg-tertiary">
      <Icon name={icon} size={18} className="mt-0.5 text-ds-success-fg" />
      {polish(children)}
    </p>
  );
}
