import type { AgentId } from '../agent3/model';
import { Icon, type Tone } from '../afd/ui';
import { AGENT_TITLE, type WorkItem } from '../afd/work';
import { stateOf } from './queue';

const DOT: Record<Tone, string> = {
  neutral: 'bg-fg-tertiary',
  info: 'bg-ds-info-fg',
  success: 'bg-ds-success-fg',
  warning: 'bg-ds-warning-fg',
  danger: 'bg-ds-danger',
  accent: 'bg-ds-accent',
};

/**
 * An item's State for a list row: the same words every other screen uses, behind a plain dot. The
 * system's Dot Status wears a ring, which is room a narrow row does not have. The words are also
 * in a tooltip, for a row where they are cut short.
 */
export function RowState({ item, className = '' }: { item: WorkItem; className?: string }) {
  const { label, tone } = stateOf(item);
  return (
    <span title={label} className={`ds-body-s inline-flex min-w-0 items-center gap-1.5 text-fg-primary ${className}`}>
      <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT[tone]}`} />
      <span className="min-w-0 truncate">{label}</span>
    </span>
  );
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts.at(-1)![0] : '')).toUpperCase();
}

/**
 * Who an authorization is assigned to: two initials, so Jaime Mandela and Jake Pellegrini read as
 * JM and JP, with the full name on hover and for a screen reader. Nobody is a dashed outline. The
 * initials are set at 12 px, the smallest text these screens use.
 */
export function Owner({ name, showName = false }: { name: string; showName?: boolean }) {
  const none = !name || name === 'Unassigned';
  const label = none ? 'Unassigned' : name;
  return (
    <span className="ds-body-s inline-flex min-w-0 items-center gap-1.5 text-fg-primary" title={label}>
      {none ? (
        <span
          aria-hidden="true"
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-dashed border-ds-line-strong text-fg-tertiary"
        >
          <Icon name="person_add" size={14} />
        </span>
      ) : (
        <span
          aria-hidden="true"
          translate="no"
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ds-violet text-[12px] font-medium leading-none text-white"
        >
          {initialsOf(name)}
        </span>
      )}
      {showName ? <span className="min-w-0 truncate">{label}</span> : <span className="sr-only">{label}</span>}
    </span>
  );
}

/** Everyone an authorization is assigned to: the first person, and a count when there are more. */
export function Owners({ names }: { names: string[] }) {
  const [first = '', ...rest] = names;
  return (
    <span className="inline-flex shrink-0 items-center gap-1">
      <Owner name={first} />
      {rest.length > 0 && (
        <span className="ds-support text-fg-secondary" title={rest.join(', ')}>
          +{rest.length}
        </span>
      )}
    </span>
  );
}

const AGENT_ICON: Record<AgentId, string> = { drafting: 'edit_document', response: 'mark_email_read' };

/**
 * Which agent holds a request, as a small glyph: a document for the one that drafts, a read letter
 * for the one that watches for the payer's answer. A list row has no room for the name, and the
 * State beside it is the row's one label.
 */
export function AgentGlyph({ agent }: { agent: AgentId }) {
  const label = `Held by the ${AGENT_TITLE[agent]}`;
  return (
    <span title={label} className="inline-flex h-6 w-6 shrink-0 items-center justify-center text-fg-tertiary">
      <Icon name={AGENT_ICON[agent]} size={16} />
      <span className="sr-only">{label}</span>
    </span>
  );
}
