import { Check, X } from 'lucide-react';
import { Spinner } from '../agent/ui';
import { BATCH_WORDS, type BatchKind, type CheckLine } from './BriefHomeModel';
import { PRIMARY, QUIET, SECONDARY } from './Decide';
import { LINK } from './parts';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';

/**
 * The step between a batch button and anything being sent: every request the batch would decide, ticked,
 * with the fact that makes it safe to decide with the rest. Once approved, the same panel holds the undo.
 */
export function Checklist({
  kind,
  lines,
  skipped,
  waiting,
  onToggle,
  onToggleAll,
  onSubmit,
  onCancel,
  onUndo,
  onView,
}: {
  kind: BatchKind;
  lines: CheckLine[];
  /** Ids the authorizer unticked. */
  skipped: string[];
  /** What the undo bar says while the batch waits to be sent. */
  waiting?: string;
  onToggle: (id: string) => void;
  onToggleAll: (ticked: boolean) => void;
  onSubmit: () => void;
  onCancel: () => void;
  onUndo: () => void;
  onView: (id: string) => void;
}) {
  const words = BATCH_WORDS[kind];
  const ticked = lines.filter((line) => !skipped.includes(line.id)).length;
  const all = ticked === lines.length;
  return (
    <div className="flex flex-col gap-3 border-t border-outline bg-[#fafbff] px-4 py-4">
      <div className="flex items-baseline gap-3">
        <p className="min-w-0 flex-1 text-[13px] leading-5 text-text-secondary">{words.intro}</p>
        {lines.length > 1 && !waiting && (
          <button type="button" onClick={() => onToggleAll(!all)} className={`shrink-0 rounded ${LINK} ${FOCUS}`}>
            {all ? 'Untick all' : 'Tick all'}
          </button>
        )}
      </div>
      <ul className="flex flex-col divide-y divide-outline overflow-hidden rounded-lg border border-outline bg-white">
        {lines.map((line) => {
          const checked = !skipped.includes(line.id);
          return (
            <li key={line.id} className={`flex items-start gap-3 px-3 py-2.5 ${checked ? '' : 'bg-[#fafafb]'}`}>
              <label className={`flex min-w-0 flex-1 items-start gap-3 ${waiting ? '' : 'cursor-pointer'}`}>
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={!!waiting}
                  onChange={() => onToggle(line.id)}
                  className="mt-[3px] h-4 w-4 shrink-0 accent-primary"
                />
                <span className={`flex min-w-0 flex-1 flex-col gap-1 ${checked ? '' : 'opacity-60'}`}>
                  <span className="flex items-baseline gap-2">
                    <span className="shrink-0 text-sm font-medium leading-5 text-text-primary">{line.name}</span>
                    <span className="min-w-0 truncate text-[13px] leading-5 text-text-secondary">{line.about}</span>
                  </span>
                  {line.detail && <span className="text-[13px] leading-5 text-text-primary">{line.detail}</span>}
                  {line.text && (
                    <span className="self-start rounded-2xl rounded-bl-md bg-[#eef1fe] px-3 py-2 text-[13px] leading-5 text-text-primary">
                      {line.text}
                    </span>
                  )}
                </span>
                {line.fact && (
                  <span className={`flex shrink-0 items-center gap-1 text-[13px] leading-5 text-text-secondary ${checked ? '' : 'opacity-60'}`}>
                    <Check className="h-3.5 w-3.5 text-[#256b2a]" strokeWidth={2.5} />
                    {line.fact}
                  </span>
                )}
              </label>
              {!waiting && (
                <button
                  type="button"
                  onClick={() => onView(line.id)}
                  aria-label={`Open ${line.name}'s request`}
                  className={`shrink-0 rounded leading-5 ${LINK} ${FOCUS}`}
                >
                  Open
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {waiting ? (
        <div role="status" className="relative flex items-center gap-3 overflow-hidden rounded-xl border border-primary/30 bg-white py-2 pl-3.5 pr-2">
          <Spinner className="h-4 w-4 shrink-0 text-primary" />
          <p className="min-w-0 flex-1 text-sm leading-5 text-text-primary">{waiting}</p>
          <button type="button" autoFocus onClick={onUndo} className={`${SECONDARY} ${FOCUS}`}>
            Undo
          </button>
          {/* Drains over the same five seconds the undo lasts. */}
          <span aria-hidden="true" className="absolute bottom-0 left-0 h-0.5 w-0 bg-primary transition-[width] duration-[5000ms] ease-linear starting:w-full" />
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <button type="button" disabled={ticked === 0} onClick={onSubmit} className={`${PRIMARY} ${FOCUS}`}>
            {words.submit(ticked)}
          </button>
          <button type="button" onClick={onCancel} className={`${QUIET} ${FOCUS}`}>
            Cancel
          </button>
          <p className="min-w-0 flex-1 text-right text-[13px] leading-5 text-text-secondary">{words.caution} You get 5 seconds to undo.</p>
        </div>
      )}
    </div>
  );
}

/** What a batch did, left where the batch was until the authorizer puts it away. */
export function SentLine({ text, onDismiss }: { text: string; onDismiss: () => void }) {
  return (
    <p role="status" className="flex items-center gap-1.5 text-[13px] leading-5 text-[#256b2a]">
      <Check className="h-4 w-4 shrink-0" strokeWidth={2.5} />
      <span className="min-w-0">{text}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss"
        title="Dismiss"
        className={`ml-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-text-secondary hover:bg-black/5 hover:text-text-primary ${FOCUS}`}
      >
        <X className="h-3.5 w-3.5" strokeWidth={2} />
      </button>
    </p>
  );
}
