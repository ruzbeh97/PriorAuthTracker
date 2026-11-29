import { useEffect, useRef } from 'react';
import { ServiceLine, WhenTag } from '../afd/parts';
import type { QuickAction } from '../afd/quick';
import { QuickStep } from '../afd/rows';
import { bringIntoView } from '../afd/scroll';
import { Checkbox, Icon, Tag } from '../afd/ui';
import { payerName, polish, type WorkItem } from '../afd/work';
import { AgentGlyph, Owners, RowState } from './parts';

/** The height a lane's heading takes at the top of the list, where it stays pinned as the list scrolls. */
const PINNED_HEADING = 40;

/**
 * Keeps the open item's row in view when it is opened from somewhere other than the list. A row
 * brought up to the top would sit under its lane's pinned heading, so it is left clear of it.
 */
function useInView(selected: boolean) {
  const row = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const element = row.current;
    if (!selected || !element) return;
    bringIntoView(element);
    const list = element.closest<HTMLElement>('[data-pinned-headings]');
    if (!list) return;
    const hidden = list.getBoundingClientRect().top + PINNED_HEADING - element.getBoundingClientRect().top;
    if (hidden > 0) list.scrollTop -= hidden;
  }, [selected]);
  return row;
}

const SELECTED = 'bg-ds-accent-5 shadow-[inset_3px_0_0_0_var(--color-ds-accent)]';

interface RowProps {
  item: WorkItem;
  selected?: boolean;
  /** Dealt with while it was open. It keeps its place until the authorizer moves on. */
  done?: boolean;
  onOpen: () => void;
}

/**
 * An item at risk, or one coming up: when its consequence lands, who it is and where it stands,
 * why it is here in up to three lines, and what care it is. Whose it is and which agent holds it
 * sit at the far edge, out of the way of the one label, which is the State.
 */
export function RiskRow({ item, selected = false, done = false, onOpen }: RowProps) {
  const button = useInView(selected);
  return (
    <li className={selected ? SELECTED : 'hover:bg-ds-1'}>
      <button
        ref={button}
        type="button"
        data-tour={`agent-row-${item.id}`}
        aria-current={selected ? 'true' : undefined}
        onClick={onOpen}
        className="grid w-full grid-cols-[124px_minmax(0,1fr)_24px] items-start gap-x-3 py-2.5 pl-4 pr-3 text-left"
      >
        <span className="flex pt-px">
          <WhenTag item={item} done={done} />
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="flex flex-wrap items-center gap-x-2">
            <span className={`ds-label-m break-words ${done ? 'text-fg-secondary' : 'text-fg-primary'}`}>{item.facts.patient}</span>
            <RowState item={item} className="shrink-0" />
          </span>
          <span className={`ds-body-s line-clamp-3 ${done ? 'text-fg-secondary' : 'text-fg-primary'}`}>
            {polish(done ? item.status : item.headline)}
          </span>
          <ServiceLine item={item} onTint={selected} />
        </span>
        <span className="flex flex-col items-center">
          <Owners names={item.assignees} />
          <AgentGlyph agent={item.agent} />
        </span>
      </button>
    </li>
  );
}

interface ReadyRowProps extends RowProps {
  /** The one step a routine item needs, offered on the row itself. */
  quick?: QuickAction | null;
  onQuick?: () => void;
  /** Set for the few seconds after the step is clicked, while it can still be taken back. */
  waiting?: string;
  onUndo?: () => void;
  /** Lets the row be ticked for signing off several at once. */
  pick?: { checked: boolean; onChange: (checked: boolean) => void };
  /** Leaves room for a tick box on every row of a list where some rows have one, so the names line up. */
  gutter?: boolean;
}

/**
 * An item that only needs a sign-off, on one line: who it is, where it stands, and the step to
 * take. A busy day has many of these, and the lane they sit in already says why they are here.
 * One with a date of its own, such as an appeal deadline, shows that date in place of a step.
 */
export function ReadyRow({ item, selected = false, done = false, onOpen, quick, onQuick, waiting, onUndo, pick, gutter = false }: ReadyRowProps) {
  const button = useInView(selected);
  const dated = !!item.due && !done;
  // What the row leaves out to stay on one line: why the item is here, and what care it is for.
  const more = `${polish(done ? item.status : item.headline)}. ${item.facts.service}, ${payerName(item.facts.payer)}`;
  return (
    <li className={`flex min-h-11 items-center gap-0.5 pr-3 ${gutter ? 'pl-2' : 'pl-4'} ${selected ? SELECTED : 'hover:bg-ds-1'}`}>
      {gutter && (
        <span className="flex w-7 shrink-0 justify-center">
          {pick && !waiting && !done && <Checkbox label={`Select ${item.facts.patient}`} checked={pick.checked} onChange={pick.onChange} />}
        </span>
      )}
      <button
        ref={button}
        type="button"
        data-tour={`agent-row-${item.id}`}
        aria-current={selected ? 'true' : undefined}
        title={more}
        onClick={onOpen}
        className="flex min-w-0 flex-1 items-center gap-2 self-stretch py-2 text-left"
      >
        {/* A long name with a long State takes a second line sooner than either is cut short. */}
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5">
          <span className={`ds-label-s max-w-full shrink-0 truncate ${done ? 'text-fg-secondary' : 'text-fg-primary'}`}>{item.facts.patient}</span>
          <RowState item={item} className="max-w-full shrink-0" />
          <span className="sr-only">{more}</span>
        </span>
        {/* A row that offers no step of its own shows what opening it is for: its date, or simply the way in. */}
        {dated && !quick && <WhenTag item={item} />}
        {!quick && !done && <Icon name="chevron_right" size={18} className="text-fg-tertiary" />}
      </button>
      {done ? (
        <Tag tone="success" icon="check">
          Done
        </Tag>
      ) : (
        quick && <QuickStep quick={quick} onQuick={onQuick} waiting={waiting} onUndo={onUndo} />
      )}
    </li>
  );
}

/** One authorization the agents have in hand: who, its State, and where it stands in a few words. */
export function TrackRow({ item, selected = false, onOpen }: { item: WorkItem; selected?: boolean; onOpen: () => void }) {
  const button = useInView(selected);
  return (
    <li className={selected ? SELECTED : 'hover:bg-ds-1'}>
      <button
        ref={button}
        type="button"
        aria-current={selected ? 'true' : undefined}
        onClick={onOpen}
        className="grid min-h-9 w-full grid-cols-[minmax(0,5fr)_minmax(0,5fr)_minmax(0,6fr)] items-center gap-x-3 px-4 py-1.5 text-left"
      >
        <span title={item.facts.patient} className="ds-label-s truncate text-fg-primary">
          {item.facts.patient}
        </span>
        <RowState item={item} />
        <span title={polish(item.status)} className="ds-body-s truncate text-right text-fg-secondary">
          {polish(item.status)}
        </span>
      </button>
    </li>
  );
}
