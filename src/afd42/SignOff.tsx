import { useState } from 'react';
import { ConfidenceTag } from '../afd/parts';
import { useQuickAction } from '../afd/quick';
import { Button, Checkbox, Modal } from '../afd/ui';
import { payerName, plural, type WorkItem } from '../afd/work';

/**
 * Signing off several routine items in one go, sized for a long list. Every item is listed with
 * the step it takes and what that step does, each has its own tick box, and one box at the top
 * ticks or clears them all. The list scrolls inside the dialog, so the buttons never leave it.
 */
export function SignOff({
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
  const all = picked.length === items.length;
  return (
    <Modal
      title={`Sign off ${plural(picked.length, 'routine item')}`}
      onClose={onClose}
      width={640}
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
      <div className="overflow-hidden rounded-xl border border-ds-line">
        <div className="flex items-center gap-2 border-b border-ds-line bg-ds-1 px-2 py-1">
          <Checkbox
            label={all ? 'Clear every item' : 'Select every item'}
            checked={all}
            indeterminate={!all && picked.length > 0}
            onChange={(next) => setLeft(next ? [] : items.map((item) => item.id))}
          />
          <p role="status" className="ds-label-s tabular-nums text-fg-primary">
            {picked.length} of {items.length} selected
          </p>
        </div>
        <ul className="flex flex-col divide-y divide-ds-line">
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
                    <span className="font-normal text-fg-secondary">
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
      </div>
    </Modal>
  );
}
