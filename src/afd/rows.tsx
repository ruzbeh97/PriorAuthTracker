import { useEffect, useRef, type ReactNode } from 'react';
import { AgentName, ConfidenceTag, ServiceLine, StateStatus, WhenTag } from './parts';
import type { QuickAction } from './quick';
import { bringIntoView } from './scroll';
import { Assignee, Button, Checkbox, Icon, Spinner } from './ui';
import { polish, type WorkItem } from './work';

/** Keeps the open item's row in view when it is opened from somewhere other than the list. */
function useInView(selected: boolean) {
  const row = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (selected && row.current) bringIntoView(row.current);
  }, [selected]);
  return row;
}

const SELECTED = 'bg-ds-accent-5 shadow-[inset_3px_0_0_0_var(--color-ds-accent)]';

/** The people an item is assigned to: the first one's initials, and a count when there are more. */
function Owners({ item }: { item: WorkItem }) {
  const [first = '', ...rest] = item.assignees;
  return (
    <span className="inline-flex shrink-0 items-center gap-1">
      <Assignee name={first} />
      {rest.length > 0 && (
        <span className="ds-support text-fg-tertiary" title={rest.join(', ')}>
          +{rest.length}
        </span>
      )}
    </span>
  );
}

interface RowProps {
  item: WorkItem;
  selected?: boolean;
  /** Dealt with in this sitting and back with the agents. It keeps its place so the list does not jump. */
  done?: boolean;
  onOpen: () => void;
  /** The one step a routine item needs, offered on the row itself. */
  quick?: QuickAction | null;
  onQuick?: () => void;
  /** Set for the few seconds after the step is clicked, while it can still be taken back. */
  waiting?: string;
  onUndo?: () => void;
  /** Lets the row be ticked for approving several at once. */
  pick?: { checked: boolean; onChange: (checked: boolean) => void };
}

/** A routine row's one step. Once clicked, it waits a few seconds and can be taken back, since it cannot be recalled after that. */
export function QuickStep({ quick, onQuick, waiting, onUndo }: Pick<RowProps, 'onQuick' | 'waiting' | 'onUndo'> & { quick: QuickAction }) {
  if (waiting) {
    return (
      <span role="status" className="ds-body-s inline-flex items-center gap-1.5 whitespace-nowrap text-fg-secondary">
        <Spinner />
        {waiting}
        <Button kind="tertiary" onClick={onUndo} title="Stops this before it happens">
          Undo
        </Button>
      </span>
    );
  }
  return (
    <Button kind="secondary" onClick={onQuick}>
      {quick.label}
    </Button>
  );
}

/**
 * One authorization in a narrow list: when its consequence lands, who it is, and why it is here.
 * A routine one carries its single step on the row, so it never has to be opened.
 */
export function ListRow({ item, selected = false, done = false, onOpen, quick, onQuick, waiting, onUndo, pick }: RowProps) {
  const button = useInView(selected);
  return (
    <li className={`relative flex flex-col ${selected ? SELECTED : 'hover:bg-ds-1'}`}>
      <button
        ref={button}
        type="button"
        data-tour={`agent-row-${item.id}`}
        aria-current={selected ? 'true' : undefined}
        onClick={onOpen}
        className="flex min-w-0 items-start gap-3 py-2.5 pl-4 pr-3 text-left"
      >
        <span className="flex w-[104px] shrink-0 pt-px">
          <WhenTag item={item} done={done} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className={`ds-label-m truncate ${done ? 'text-fg-secondary' : 'text-fg-primary'}`}>{item.facts.patient}</span>
          <span className={`ds-body-s line-clamp-2 ${done ? 'text-fg-secondary' : 'text-fg-primary'}`}>
            {polish(done ? item.status : item.headline)}
          </span>
          <ServiceLine item={item} onTint={selected} />
        </span>
        <Owners item={item} />
      </button>
      {/* The step sits under the text, so the dates down the left stay in one column whatever a row offers. */}
      {quick && !done && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pb-2.5 pl-[132px] pr-3">
          {pick && !waiting && (
            <span className="-ml-1.5">
              <Checkbox label={`Select ${item.facts.patient}`} checked={pick.checked} onChange={pick.onChange} />
            </span>
          )}
          <QuickStep quick={quick} onQuick={onQuick} waiting={waiting} onUndo={onUndo} />
          {item.confidence && !waiting && <ConfidenceTag level={item.confidence.level} short />}
        </div>
      )}
    </li>
  );
}

/** One authorization the agents have in hand: who, and where it stands. */
export function TrackRow({ item, selected = false, onOpen }: { item: WorkItem; selected?: boolean; onOpen: () => void }) {
  const button = useInView(selected);
  return (
    <li className={selected ? SELECTED : 'hover:bg-ds-1'}>
      <button
        ref={button}
        type="button"
        aria-current={selected ? 'true' : undefined}
        onClick={onOpen}
        className="flex min-h-9 w-full items-center gap-3 px-4 py-1.5 text-left"
      >
        <span className="ds-label-s min-w-0 flex-1 truncate text-fg-primary">{item.facts.patient}</span>
        <span className={`ds-body-s max-w-[60%] shrink-0 truncate ${selected ? 'text-fg-secondary' : 'text-fg-tertiary'}`}>
          {polish(item.status)}
        </span>
      </button>
    </li>
  );
}

/**
 * One authorization across a wide board, read left to right as a timetable: when, who and why,
 * which agent has it, how sure that agent is, and whose it is.
 */
export function BoardRow({
  item,
  onOpen,
  quick,
  onQuick,
  waiting,
  onUndo,
  pick,
  gutter = false,
  actionSlot = false,
  trailing,
}: RowProps & {
  /** Leaves room for a tick box on every row of a list where some rows have one. */
  gutter?: boolean;
  /** Leaves room for a step on every row of a list where some rows offer one, so the columns line up. */
  actionSlot?: boolean;
  trailing?: ReactNode;
}) {
  // Its status, the agent holding it, and how sure that agent is. Beside the text where there is room, under it where there is not.
  const meta = (
    <>
      <StateStatus item={item} />
      <AgentName agent={item.agent} />
      {item.confidence && <ConfidenceTag level={item.confidence.level} />}
    </>
  );
  return (
    <li className="flex items-start hover:bg-ds-1">
      {/* Every row keeps the same gutter, ticked or not, so the dates stay in one column. */}
      <span className={`flex shrink-0 justify-end pt-2 ${gutter ? 'w-10' : 'w-3'}`}>
        {pick && <Checkbox label={`Select ${item.facts.patient}`} checked={pick.checked} onChange={pick.onChange} />}
      </span>
      <button
        type="button"
        data-tour={`agent-row-${item.id}`}
        onClick={onOpen}
        className="grid min-w-0 flex-1 grid-cols-[104px_minmax(0,1fr)] items-start gap-x-3 py-2.5 pl-1 pr-2 text-left @min-[720px]/list:grid-cols-[104px_minmax(0,1fr)_200px]"
      >
        <span className="flex pt-px">
          <WhenTag item={item} />
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="ds-label-m truncate text-fg-primary">{item.facts.patient}</span>
          <span className="ds-body-s line-clamp-2 text-fg-primary">{polish(item.headline)}</span>
          <ServiceLine item={item} />
          <span className="flex flex-wrap items-center gap-x-4 gap-y-0.5 pt-1 @min-[720px]/list:hidden">{meta}</span>
        </span>
        <span className="hidden min-w-0 flex-col gap-0.5 @min-[720px]/list:flex">{meta}</span>
      </button>
      <span className="flex shrink-0 items-center gap-2 py-2.5 pr-3">
        {(quick || actionSlot) && (
          <span className="hidden w-[216px] justify-end @min-[940px]/list:flex">
            {quick && <QuickStep quick={quick} onQuick={onQuick} waiting={waiting} onUndo={onUndo} />}
          </span>
        )}
        <Owners item={item} />
        {trailing}
        <Icon name="chevron_right" size={18} className="text-fg-tertiary" />
      </span>
    </li>
  );
}
