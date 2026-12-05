import type { ReactNode } from 'react';
import { formatWhen } from '../agent/scripts';
import { oneAgent } from '../agent/voice';
import { dueLabel, urgencyOf, type DueItem, type Urgency } from '../agent3/alerts';
import { patientList, type FeedItem } from '../agent3/model';
import { CARD, LINK } from './parts';

const FOCUS = 'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary';

const DUE_TONE: Record<Urgency, string> = {
  late: 'text-[#b3261e]',
  day: 'text-[#b3261e]',
  soon: 'text-[#8a5a00]',
  later: 'text-text-secondary',
};

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className={`flex flex-col overflow-hidden py-3 ${CARD}`}>
      <h2 className="px-4 pb-1 text-[13px] font-medium leading-5 text-text-primary">{title}</h2>
      {children}
    </section>
  );
}

function Quiet({ children }: { children: ReactNode }) {
  return <p className="px-4 py-1 text-[13px] leading-5 text-text-secondary">{children}</p>;
}

/** The next few things with a date on them. Each one opens its request in the list. */
export function ComingUp({ due, open, onOpenRecord }: { due: DueItem[]; open: string | null; onOpenRecord: (recordId: string) => void }) {
  return (
    <Panel title="Coming up">
      {due.length === 0 ? (
        <Quiet>Nothing with a date is coming up.</Quiet>
      ) : (
        <ul className="flex flex-col">
          {due.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => onOpenRecord(item.recordId)}
                aria-current={open === item.recordId ? 'true' : undefined}
                className={`flex w-full flex-col px-4 py-1.5 text-left transition-colors ${FOCUS} ${
                  open === item.recordId ? 'bg-[#f3f5ff]' : 'hover:bg-[#f7f8fc]'
                }`}
              >
                <span className="flex items-baseline gap-2">
                  <span className="min-w-0 flex-1 truncate text-[13px] font-medium leading-5 text-text-primary">{item.patient}</span>
                  <span className={`shrink-0 text-xs leading-5 ${DUE_TONE[urgencyOf(item.due)]}`}>{dueLabel(item.due)}</span>
                </span>
                <span className="line-clamp-2 text-[13px] leading-5 text-text-secondary">{oneAgent(item.headline)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/** The last few things that happened, one line each, with the way to the whole log. */
export function RecentActivity({
  feed,
  onOpenRecord,
  onSeeAll,
}: {
  feed: FeedItem[];
  onOpenRecord: (recordId: string) => void;
  onSeeAll: () => void;
}) {
  return (
    <Panel title="Recent activity">
      {feed.length === 0 ? (
        <Quiet>Nothing has happened yet.</Quiet>
      ) : (
        <ul className="flex flex-col">
          {feed.map((entry) => {
            const text = oneAgent(entry.text);
            const who = entry.cases.length === 1 ? entry.cases[0].snapshot.patientName : `${entry.cases.length} requests`;
            const line = (
              <>
                <span className="min-w-0 flex-1 truncate text-[13px] text-text-secondary">
                  <span className="text-text-primary">{who}</span> {text}
                </span>
                <span className="shrink-0 text-xs tabular-nums text-text-secondary">{formatWhen(entry.at)}</span>
              </>
            );
            const only = entry.cases.length === 1 ? entry.cases[0] : null;
            return (
              <li key={entry.id}>
                {only ? (
                  <button
                    type="button"
                    onClick={() => onOpenRecord(only.recordId)}
                    title={`${who}: ${text}`}
                    className={`flex w-full items-baseline gap-2 px-4 py-1 text-left leading-5 transition-colors hover:bg-[#f7f8fc] ${FOCUS}`}
                  >
                    {line}
                  </button>
                ) : (
                  <p title={`${patientList(entry.cases)}: ${text}`} className="flex items-baseline gap-2 px-4 py-1 leading-5">
                    {line}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {feed.length > 0 && (
        <button type="button" onClick={onSeeAll} className={`mx-4 mt-2 self-start rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${LINK}`}>
          See all activity
        </button>
      )}
    </Panel>
  );
}
