import type { ReactNode } from 'react';
import { STEPS, type Queue, type StepId } from '../agent61/model';

// Agent 6.2's queue filters. Agent 6.1's are two labelled rows of plain pills. These are drawn the way the
// dashboard draws a side: a bar cut in proportion to the steps, and each step as a swatch, its count and its
// name. Everything sits on one line, so the filters take less height than the pills did.

type Step = Exclude<StepId, 'needs'>;

/** Each step's colour, in the system's semantic colours. The bar and the swatches share them. */
const FILL: Record<Step, string> = {
  stopped: 'bg-ds-danger',
  ready: 'bg-ds-accent',
  back: 'bg-ds-warning',
  build: 'bg-ds-violet',
  payer: 'bg-fg-tertiary',
  approved: 'bg-ds-success',
};

/** The steps in the order the bar and the filters list them: the authorizer's, most pressing first, then the rest in the order a request moves. */
/** The steps' names, cut to what fits on one line. Two match the dashboard's names for the same requests. */
const SHORT: Record<Step, string> = {
  stopped: 'Stopped',
  ready: 'Ready to send',
  back: 'Payer answered',
  build: 'Being prepared',
  payer: 'With the payer',
  approved: 'Approved',
};

const ORDER: Step[] = ['stopped', 'ready', 'back', 'build', 'payer', 'approved'];

const TILE = 'ds-label-s inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5';
const TILE_ON = 'border-ds-accent bg-ds-accent-10 text-fg-primary';
const TILE_OFF = 'border-ds-line bg-ds-base text-fg-secondary hover:bg-ds-hover active:bg-ds-press';

export default function QueueFilters({ queue, step, onStep, end }: { queue: Queue; step: StepId; onStep: (step: StepId) => void; end?: ReactNode }) {
  const steps = ORDER.map((id) => STEPS.find((info) => info.id === id)!);
  const total = steps.reduce((sum, info) => sum + queue.counts[info.id], 0);

  const tile = (id: Step) => {
    const info = steps.find((entry) => entry.id === id)!;
    const pressed = step === id;
    const count = queue.counts[id];
    return (
      <button
        key={id}
        type="button"
        aria-pressed={pressed}
        onClick={() => onStep(pressed ? 'needs' : id)}
        title={pressed ? 'Back to everything that needs your decision' : `${info.title}. ${info.sub}`}
        className={`${TILE} ${pressed ? TILE_ON : TILE_OFF}`}
      >
        <span aria-hidden="true" className={`h-[9px] w-[9px] shrink-0 rounded-sm ${FILL[id]}`} />
        <span className={`font-geist-mono tabular-nums ${count === 0 ? 'text-fg-tertiary' : 'text-fg-primary'}`}>{count}</span>
        {SHORT[id]}
      </button>
    );
  };

  return (
    <div role="group" aria-label="Show" className="afd flex shrink-0 flex-col border-b border-ds-line bg-ds-base">
      <div
        role="img"
        aria-label={steps.map((info) => `${queue.counts[info.id]} ${info.title.toLowerCase()}`).join(', ')}
        className="flex h-1 gap-px bg-ds-2"
      >
        {total > 0 &&
          steps.map(
            (info) =>
              queue.counts[info.id] > 0 && (
                <span
                  key={info.id}
                  className={`${FILL[info.id]} ${step === 'needs' ? (info.owner === 'you' ? '' : 'opacity-35') : step === info.id ? '' : 'opacity-35'}`}
                  style={{ flexGrow: queue.counts[info.id] }}
                />
              ),
          )}
      </div>
      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1.5 px-4 py-2">
        <button
          type="button"
          aria-pressed={step === 'needs'}
          onClick={() => onStep('needs')}
          title="Everything that waits on your decision"
          className={`${TILE} ${step === 'needs' ? TILE_ON : TILE_OFF}`}
        >
          <span className="font-geist-mono tabular-nums text-fg-primary">{queue.counts.needs}</span>
          Need you
        </button>
        {ORDER.filter((id) => steps.find((info) => info.id === id)!.owner === 'you').map(tile)}
        <span role="separator" aria-label="No action needed" title="The steps after this line need nothing from you" className="mx-1.5 h-5 w-px bg-ds-line-strong" />
        {ORDER.filter((id) => steps.find((info) => info.id === id)!.owner === 'agent').map(tile)}
        {end && <div className="ml-auto">{end}</div>}
      </div>
    </div>
  );
}
