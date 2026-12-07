import { Check, CircleAlert, CircleHelp, Info, Sparkles } from 'lucide-react';
import { useAgent } from '../agent/agentStore';
import type { AgentNote, DraftingAgentSettings, Interval, ResponseAgentSettings } from '../agent/types';
import {
  applyAllAdvice,
  customPayers,
  intervalText,
  readDocument,
  readDraftingNote,
  readResponseNote,
  timingAdvice,
  type Reading,
} from './settingsModel';

// What Agent 6.1's settings say back. Under each written instruction: how the agent reads it, and where it
// disagrees with a control. Under a described document: what the agent will look for. Beside each payer's
// timing: what its own speed suggests.

const FIX_BUTTON =
  'inline-flex min-h-7 items-center rounded-full border border-[#8a5a00]/35 bg-white px-2.5 py-0.5 text-left text-xs font-medium text-[#6b4500] transition-colors hover:bg-[#fffaf0]';

function ReadingBlock<Settings>({ reading, onChange }: { reading: Reading<Settings>; onChange: (patch: Partial<Settings>) => void }) {
  if (!reading.clear) {
    return (
      <p className="flex items-start gap-1.5 rounded-md bg-[#fff4d6] px-2 py-1.5 text-xs leading-4 text-[#6b4500]">
        <CircleHelp className="mt-px h-3.5 w-3.5 shrink-0" strokeWidth={2} />
        <span>
          <span className="font-medium">Needs clarifying. </span>
          {reading.does}
        </span>
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-1.5">
      <p className="flex items-start gap-1.5 text-xs leading-4 text-text-secondary">
        <Check className="mt-px h-3.5 w-3.5 shrink-0 text-[#256b2a]" strokeWidth={2.5} />
        <span>
          <span className="font-medium text-[#256b2a]">Understood. </span>
          Applies to <span className="font-medium text-text-primary">{reading.scope}</span>. {reading.does}
        </span>
      </p>
      {reading.conflict && (
        <div role="alert" className="flex flex-col gap-1.5 rounded-md bg-[#fff4d6] px-2 py-1.5">
          <p className="flex items-start gap-1.5 text-xs leading-4 text-[#6b4500]">
            <CircleAlert className="mt-px h-3.5 w-3.5 shrink-0" strokeWidth={2} />
            <span>
              <span className="font-medium">Disagrees with the settings above. </span>
              {reading.conflict.text}
            </span>
          </p>
          <div className="flex flex-wrap gap-1.5 pl-5">
            {reading.conflict.fixes.map((fix) => (
              <button key={fix.label} type="button" onClick={() => onChange(fix.patch)} className={FIX_BUTTON}>
                {fix.label}
              </button>
            ))}
          </div>
        </div>
      )}
      {reading.aside && (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 pl-5 text-xs leading-4 text-text-secondary">
          {reading.aside.text}
          <button type="button" onClick={() => onChange(reading.aside!.fix.patch)} className="font-medium text-primary hover:underline">
            {reading.aside.fix.label}
          </button>
        </p>
      )}
    </div>
  );
}

export function DraftingNoteReading({
  note,
  drafting,
  onChange,
}: {
  note: AgentNote;
  drafting: DraftingAgentSettings;
  onChange: (patch: Partial<DraftingAgentSettings>) => void;
}) {
  return <ReadingBlock reading={readDraftingNote(note, drafting)} onChange={onChange} />;
}

export function ResponseNoteReading({
  note,
  response,
  payers,
  onChange,
}: {
  note: AgentNote;
  response: ResponseAgentSettings;
  payers: string[];
  onChange: (patch: Partial<ResponseAgentSettings>) => void;
}) {
  return <ReadingBlock reading={readResponseNote(note, response, payers)} onChange={onChange} />;
}

/** Under a document the clinic described: what the agent took from the words, and how many open charts have one. */
export function DocumentReadingLine({ description }: { description: string }) {
  const { state } = useAgent();
  const reading = readDocument(description, Object.keys(state.cases).length);
  const none = reading.found === 0;
  return (
    <p className={`flex items-start gap-1 text-xs leading-4 ${none ? 'text-[#8a5a00]' : 'text-text-secondary'}`}>
      {none ? <CircleAlert className="mt-px h-3 w-3 shrink-0" strokeWidth={2} /> : <Check className="mt-px h-3 w-3 shrink-0 text-[#256b2a]" strokeWidth={2.5} />}
      <span>
        {reading.conditions.length > 0 ? `The agent looks for one that is ${reading.conditions.join(', ')}. ` : 'The agent matches on the name alone. '}
        {none ? (
          'No open chart has one, so check the wording.'
        ) : (
          <>
            Found in{' '}
            <span className="font-medium text-text-primary">
              {reading.found} of {reading.of}
            </span>{' '}
            open charts.
          </>
        )}
      </span>
    </p>
  );
}

/** Above the timing table: which payers are on their own numbers, and the agent's suggestions as one decision. */
export function TimingSummary({
  response,
  payers,
  onlyCustom,
  onOnlyCustom,
  onChange,
}: {
  response: ResponseAgentSettings;
  payers: string[];
  onlyCustom: boolean;
  onOnlyCustom: (next: boolean) => void;
  onChange: (patch: Partial<ResponseAgentSettings>) => void;
}) {
  const custom = customPayers(response, payers);
  const pending = payers.filter((payer) => timingAdvice(payer, response).differs);
  return (
    <div className="flex flex-col gap-2">
      {pending.length > 0 && (
        <div className="flex items-start gap-2.5 rounded-lg border border-primary/20 bg-[#f6f7ff] px-3 py-2.5">
          <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" strokeWidth={1.75} />
          <p className="min-w-0 flex-1 text-[13px] leading-5 text-text-primary">
            <span className="font-medium">
              The agent suggests a follow-up time for {pending.length} {pending.length === 1 ? 'payer' : 'payers'}.
            </span>{' '}
            <span className="text-text-secondary">
              Each is one business day after that payer usually answers, from its decisions over the last 90 days. They are marked in the table.
            </span>
          </p>
          <button
            type="button"
            onClick={() => onChange({ timingByPayer: applyAllAdvice(response, payers) })}
            className="inline-flex h-8 shrink-0 items-center rounded-full border border-primary/40 bg-white px-3 text-[13px] font-medium text-primary transition-colors hover:bg-primary/5"
          >
            Apply all {pending.length}
          </button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] leading-5">
        <p className="min-w-0 flex-1 text-text-secondary">
          {custom.length === 0 ? (
            'Every payer follows the defaults.'
          ) : (
            <>
              <span className="font-medium text-text-primary">
                {custom.length} of {payers.length} payers differ from the defaults:
              </span>{' '}
              {custom.join(', ')}.
            </>
          )}
        </p>
        {custom.length > 0 && (
          <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 text-text-primary">
            <input type="checkbox" checked={onlyCustom} onChange={(event) => onOnlyCustom(event.target.checked)} className="accent-primary" />
            Show only those
          </label>
        )}
      </div>
    </div>
  );
}

/** Under a payer's name in the timing table: how fast it has answered. */
export function UsualAnswer({ payer, response }: { payer: string; response: ResponseAgentSettings }) {
  const advice = timingAdvice(payer, response);
  return (
    <span className="block text-[11px] leading-4 text-text-secondary" title={`From ${advice.decisions} decisions over the last 90 days`}>
      Usually answers in {advice.usual} {advice.usual === 1 ? 'day' : 'days'}
    </span>
  );
}

/** Beside a payer's follow-up: the suggested time, when the payer isn't on it already. */
export function FollowUpHint({ payer, response, onApply }: { payer: string; response: ResponseAgentSettings; onApply: (next: Interval) => void }) {
  const advice = timingAdvice(payer, response);
  if (!advice.differs) {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] leading-4 text-text-secondary" title="Matches how fast this payer answers">
        <Check className="h-3 w-3 text-[#256b2a]" strokeWidth={2.5} />
        Fits
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={() => onApply(advice.suggested)}
      title={`${payer} usually answers in ${advice.usual} ${advice.usual === 1 ? 'day' : 'days'} (${advice.decisions} decisions). Follow up one business day later.`}
      className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-full border border-primary/30 bg-[#f6f7ff] px-2 text-xs font-medium text-primary transition-colors hover:bg-primary/10"
    >
      <Sparkles className="h-3 w-3" strokeWidth={2} />
      Use {intervalText(advice.suggested)}
    </button>
  );
}

/** Says, once, which wins when a control and an instruction disagree. */
export function PrecedenceNote({ controls }: { controls: string }) {
  return (
    <p className="flex items-start gap-1.5 text-xs leading-4 text-text-secondary">
      <Info className="mt-px h-3.5 w-3.5 shrink-0 text-primary" strokeWidth={1.75} />
      <span>
        Use {controls} for anything it can say, and an instruction for the rest. An instruction about one kind of request wins over the general
        setting. Where the two flatly disagree, it is flagged below and the agent asks you instead of guessing.
      </span>
    </p>
  );
}
