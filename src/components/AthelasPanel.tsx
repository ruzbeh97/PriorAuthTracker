import { useState } from 'react';
import { ArrowUp, ChevronLeft, FileUp, Mic, SquarePen } from 'lucide-react';

const QUICK_START = [
  'Preventive care for...',
  "Review my next patient's note history",
  'Check for scheduling conflicts for...',
];

interface Turn {
  id: number;
  from: 'you' | 'assistant';
  text: string;
}

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good Morning';
  if (hour < 18) return 'Good Afternoon';
  return 'Good Evening';
}

/** Four soft, overlapping circles. */
function Bloom() {
  // Each petal is a soft-edged circle, so the places where they overlap come out deeper blue.
  const petals: Array<[number, number, number]> = [
    [96, 58, 0.62],
    [128, 96, 0.4],
    [88, 128, 0.58],
    [58, 90, 0.42],
  ];
  return (
    <svg viewBox="0 0 190 190" className="h-[170px] w-[170px]" aria-hidden="true">
      <defs>
        <radialGradient id="athelas-bloom" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#4a63f3" stopOpacity="1" />
          <stop offset="78%" stopColor="#5b73f5" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#7d90f7" stopOpacity="0.35" />
        </radialGradient>
      </defs>
      {petals.map(([cx, cy, opacity]) => (
        <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="44" fill="url(#athelas-bloom)" opacity={opacity} />
      ))}
    </svg>
  );
}

/**
 * Athelas AI assistant. It sits on the app frame itself, in the same light blue as the header
 * and sidebar, instead of in a white card like the other panels.
 */
export default function AthelasPanel() {
  const [hello] = useState(greeting);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState('');

  const send = (text: string) => {
    const value = text.trim();
    if (!value) return;
    setTurns((current) => [
      ...current,
      { id: current.length, from: 'you', text: value },
      {
        id: current.length + 1,
        from: 'assistant',
        text: 'Athelas Assistant is not connected in this prototype, so there is no answer to show yet.',
      },
    ]);
    setDraft('');
  };

  return (
    <section data-tour="athelas-panel" aria-label="Athelas AI" className="my-2 flex w-[380px] shrink-0 flex-col">
      <header className="flex shrink-0 items-center justify-between px-2 pt-1">
        <button
          type="button"
          className="flex items-center gap-1 rounded-md px-1 py-1 text-[13px] font-medium text-shell-fg-subtle transition-colors hover:text-shell-fg"
        >
          <ChevronLeft className="h-3.5 w-3.5" strokeWidth={2} />
          History
        </button>
        <button
          type="button"
          aria-label="New chat"
          title="New chat"
          onClick={() => {
            setTurns([]);
            setDraft('');
          }}
          className="flex h-7 w-7 items-center justify-center rounded-md text-text-primary transition-colors hover:bg-black/5"
        >
          <SquarePen className="h-[18px] w-[18px]" strokeWidth={1.75} />
        </button>
      </header>

      {turns.length === 0 ? (
        <>
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-6 pb-4">
            <Bloom />
            <h2 className="mt-4 text-[22px] font-semibold leading-7 text-text-primary">{hello}, Ruzbeh</h2>
            <p className="text-[13px] text-text-secondary">How can I help you today?</p>
          </div>

          <div className="mx-2 mb-3 flex shrink-0 flex-col gap-2 rounded-xl bg-white p-3 shadow-[0px_1px_4px_rgba(0,0,0,0.08)]">
            <p className="text-xs text-text-secondary">Quick Start:</p>
            {QUICK_START.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setDraft(item.endsWith('...') ? item.slice(0, -3) : item)}
                className="rounded-lg bg-surface-variant px-3 py-2.5 text-left text-[13px] text-text-primary transition-colors hover:bg-black/[0.07]"
              >
                {item}
              </button>
            ))}
          </div>
        </>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-3 py-4">
          {turns.map((turn) => (
            <p
              key={turn.id}
              className={`max-w-[85%] rounded-2xl px-3 py-2 text-[13px] leading-5 ${
                turn.from === 'you'
                  ? 'self-end bg-primary text-white'
                  : 'self-start border border-outline bg-white text-text-primary'
              }`}
            >
              {turn.text}
            </p>
          ))}
        </div>
      )}

      <form
        onSubmit={(event) => {
          event.preventDefault();
          send(draft);
        }}
        className="mx-2 flex shrink-0 items-center gap-2 rounded-lg border border-primary/30 bg-white/40 px-3 py-2.5 focus-within:border-primary"
      >
        <Mic className="h-4 w-4 shrink-0 text-primary" strokeWidth={2} />
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Ask Athelas Assistant..."
          className="min-w-0 flex-1 bg-transparent text-[13px] text-text-primary outline-none placeholder:text-text-secondary/70"
        />
        <FileUp className="h-[18px] w-[18px] shrink-0 text-primary" strokeWidth={1.75} />
        <button
          type="submit"
          aria-label="Send"
          disabled={!draft.trim()}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-primary transition-colors disabled:text-black/25"
        >
          <ArrowUp className="h-4 w-4" strokeWidth={2} />
        </button>
      </form>
    </section>
  );
}
