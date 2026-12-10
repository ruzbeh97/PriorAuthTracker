import { useEffect, useRef } from 'react';
import { formatWhen } from '../agent/scripts';
import type { AgentCase } from '../agent/types';
import { AUTH_AGENT_NAME, useVoice } from '../agent/voice';
import { isLogEvent } from '../agent3/model';
import { Mark } from '../agent7/parts';

/** What you and the agent have said to each other about the request, oldest first, as the composer under it adds to it. */
export default function Conversation({ agentCase, divided = true }: { agentCase: AgentCase; divided?: boolean }) {
  const say = useVoice();
  const end = useRef<HTMLDivElement>(null);
  const said = agentCase.events.filter((entry) => !isLogEvent(entry));
  const count = said.length;
  const seen = useRef(count);

  // A new message, yours or the agent's answer, comes into view. Opening a request leaves the page at its top.
  useEffect(() => {
    if (count > seen.current) end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
    seen.current = count;
  }, [count]);

  if (count === 0) return null;
  return (
    <div className={`flex flex-col gap-2 ${divided ? 'border-t border-outline pt-3' : ''}`}>
      <p className="text-xs font-medium text-text-secondary">You and the {AUTH_AGENT_NAME}</p>
      <ol className="flex flex-col gap-2">
        {said.map((entry) =>
          entry.byUser ? (
            <li key={entry.id} className="flex flex-col items-end gap-0.5 pl-10">
              <p className="whitespace-pre-wrap rounded-2xl rounded-tr-md bg-primary px-3 py-1.5 text-[13px] leading-5 text-white">
                {entry.text}
                {entry.files && entry.files.length > 0 && ` (${entry.files.join(', ')})`}
              </p>
              <span className="text-[11px] leading-4 text-text-secondary">You · {formatWhen(entry.at)}</span>
            </li>
          ) : (
            <li key={entry.id} className="flex items-start gap-2 pr-10">
              <span className="mt-1 shrink-0">
                <Mark size={18} />
              </span>
              <div className="flex min-w-0 flex-col gap-0.5">
                <p className="rounded-2xl rounded-tl-md bg-surface-variant px-3 py-1.5 text-[13px] leading-5 text-text-primary">{say(entry.text)}</p>
                <span className="text-[11px] leading-4 text-text-secondary">
                  {AUTH_AGENT_NAME} · {formatWhen(entry.at)}
                </span>
              </div>
            </li>
          ),
        )}
      </ol>
      <div ref={end} />
    </div>
  );
}
