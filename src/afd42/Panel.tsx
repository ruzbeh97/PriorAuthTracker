import Brief from '../afd/Brief';
import { Button, IconButton, LinkButton } from '../afd/ui';
import type { Shown } from '../afd/view';
import { payerName } from '../afd/work';
import { Owner } from './parts';

/**
 * One authorization, open beside the list it was picked from. Today and All Authorizations both
 * open this, so an item reads the same and offers the same way onward wherever it was found: its
 * options without scrolling, and Next for the following item that needs the authorizer.
 */
export function ItemPanel({
  row,
  next,
  closeLabel,
  closeButton = false,
  onOpen,
  onActed,
  onOpenRecord,
}: {
  row: Shown;
  /** The next item that needs the authorizer, or nothing when this is the last. */
  next: Shown | null;
  /** What going back is called here: "Back to Summary" beside Today's list, "Close" beside the table. */
  closeLabel: string;
  /** Puts a close button in the corner as well, for a panel that covers part of a table. */
  closeButton?: boolean;
  onOpen: (id: string | null) => void;
  onActed: () => void;
  /** Opens the full request page, with the chart files, the agent's browser, and the chat. */
  onOpenRecord: (recordId: string) => void;
}) {
  const { item, done } = row;
  // Whether the item still waits on the authorizer, which decides how much the way onward is pressed.
  const waiting = row.lane !== 'track' && !done;
  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-ds-line px-5 py-2.5">
        <IconButton icon="arrow_back" label="Back to the list" onClick={() => onOpen(null)} className="@min-[1040px]:hidden" />
        <div className="min-w-0 flex-1">
          <h2 className="ds-h4 truncate text-fg-primary">{item.facts.patient}</h2>
          <p className="ds-support truncate text-fg-secondary">
            {item.facts.service}, {payerName(item.facts.payer)}, ordered by {item.facts.provider}
          </p>
        </div>
        <Owner name={item.assignees[0] ?? ''} showName />
        <Button icon="open_in_new" title="The chart files, the agent’s browser, and the chat" onClick={() => onOpenRecord(item.id)}>
          Open Full Request
        </Button>
        {closeButton && (
          <span className="hidden @min-[1040px]:inline-flex">
            <IconButton icon="close" label={closeLabel} onClick={() => onOpen(null)} />
          </span>
        )}
      </div>

      {/* Keyed by the item, so each one opens at its top and with nothing half-entered. */}
      <div key={item.id} className="min-h-0 flex-1 overflow-y-auto">
        <div className={`mx-auto w-full px-6 pb-10 pt-5 ${item.routine ? 'max-w-[720px]' : 'max-w-[1240px]'}`}>
          <Brief item={item} layout="page" acted={done} onActed={onActed} />
        </div>
      </div>

      <footer className="flex shrink-0 flex-wrap items-center gap-3 border-t border-ds-line px-5 py-2.5">
        <LinkButton onClick={() => onOpen(null)}>{closeLabel}</LinkButton>
        <span className="flex-1" />
        {next ? (
          <Button kind={waiting ? 'neutral' : 'primary'} size="m" onClick={() => onOpen(next.item.id)}>
            Next: {next.item.facts.patient}
          </Button>
        ) : (
          <span className="ds-body-s text-fg-secondary">
            {waiting ? 'This is the last one that needs you.' : 'Nothing else needs you. You’re caught up.'}
          </span>
        )}
      </footer>
    </>
  );
}
