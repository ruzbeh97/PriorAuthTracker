import { useEffect, useMemo, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import type { AuthRecord } from '../types';
import { useAgent } from '../agent/agentStore';
import { PageBody, PageFrame, PageHeader, Welcome } from '../afd/Shell';
import { markDone, nextOpen, type AfdView } from '../afd/view';
import type { WorkItem } from '../afd/work';
import { Measures } from './Measures';
import { ItemPanel } from './Panel';
import { placedRows, spotOf } from './place';
import { queueFor } from './queue';
import { Table } from './Table';
import { Summary, WorkList } from './Today';

type Tab = AfdView['tab'];

const TABS: Array<{ id: Tab; label: string; icon: string }> = [
  { id: 'today', label: 'Today', icon: 'wb_sunny' },
  { id: 'measures', label: 'Measures', icon: 'monitoring' },
  { id: 'table', label: 'All Authorizations', icon: 'table_rows' },
];

/** The list's width beside an open item. The table takes the same room when a row is open, so the panel is the same size on both tabs. */
const LIST_WIDTH = '@min-[1040px]:w-[440px] @min-[1400px]:w-[480px]';

/**
 * Agent 4.2: Agent 4.1's Today briefing, with a Measures tab and the authorization table brought
 * into the same page. All three tabs read one queue, so a count is the same wherever it is shown,
 * and an item opens in the same panel from the list or from the table.
 */
export default function Page({
  records,
  view,
  onViewChange,
  onOpenRecord,
  renderAssignee,
}: {
  /** Authorizations on the tracker. The agents' requests for these are what the page ranks and counts. */
  records: AuthRecord[];
  view: AfdView;
  onViewChange: Dispatch<SetStateAction<AfdView>>;
  /** Opens the full request page, with the chart files, the agent's browser, and the chat. */
  onOpenRecord: (recordId: string) => void;
  renderAssignee: (record: AuthRecord) => ReactNode;
}) {
  const { on, level, state } = useAgent();
  const queue = useMemo(() => queueFor(records, state, level, view.scope), [records, state, level, view.scope]);
  const rows = useMemo(() => placedRows(queue.items, view), [queue.items, view]);
  const current = rows.find((row) => row.item.id === view.open) ?? null;
  const next = nextOpen(rows, current?.item.id ?? null);
  // Items the authorizer has acted on in this sitting. One that comes back for a second step, as an
  // approved request does when its text is ready, still counts once.
  const dealt = queue.items.filter((item) => !!view.done[item.id]).length;

  // The tour follows one request through Today, which has to be on the list whoever it is assigned to.
  const tourStart = state.tutorial.active && state.tutorial.step === 2;
  useEffect(() => {
    if (tourStart) onViewChange((before) => ({ ...before, tab: 'today', scope: 'all', open: null, spot: null }));
  }, [tourStart, onViewChange]);

  const open = (id: string | null) =>
    onViewChange((before) => ({ ...before, open: id, spot: before.spot && before.spot.id === id ? before.spot : null }));
  const acted = (done: WorkItem[]) =>
    onViewChange((before) => {
      const marked = done.reduce(markDone, before);
      // The item on screen keeps its place in the list until the authorizer moves on from it.
      const here = done.find((item) => item.id === before.open);
      return here && before.spot?.id !== here.id ? { ...marked, spot: spotOf(rows, here.id) } : marked;
    });
  // Each tab opens on the whole of itself: Today on its summary, the table at full width. Choosing the tab already on screen does the same.
  const showTab = (tab: Tab) => onViewChange((before) => ({ ...before, tab, open: null, spot: null }));

  const panel = (closeLabel: string, closeButton: boolean) =>
    current && (
      <ItemPanel
        row={current}
        next={next}
        closeLabel={closeLabel}
        closeButton={closeButton}
        onOpen={open}
        onActed={() => acted([current.item])}
        onOpenRecord={onOpenRecord}
      />
    );

  return (
    <PageFrame title={on && view.tab === 'today' ? 'Today' : undefined}>
      <PageHeader views={TABS} view={view.tab} onView={showTab} />
      <PageBody scroll={!on}>
        {!on ? (
          <Welcome title="Start each day knowing what needs you">
            Your authorization agents work every request in the tracker. They bring you the few that need a decision, say what is at
            risk, and do the work you hand them.
          </Welcome>
        ) : view.tab === 'measures' ? (
          <Measures queue={queue} scope={view.scope} onScope={(scope) => onViewChange((before) => ({ ...before, scope, open: null, spot: null }))} />
        ) : view.tab === 'table' ? (
          <>
            {/* Below two columns the table gives way to the item that is open. */}
            <div
              className={`min-h-0 min-w-0 flex-col border-ds-line @min-[1040px]:flex ${
                current ? `hidden w-full shrink-0 @min-[1040px]:border-r ${LIST_WIDTH}` : 'flex flex-1'
              }`}
            >
              <Table
                queue={queue}
                rows={rows}
                view={view}
                compact={!!current}
                onViewChange={onViewChange}
                onOpen={open}
                onActed={acted}
                onOpenRecord={onOpenRecord}
                renderAssignee={renderAssignee}
              />
            </div>
            {current && (
              <section aria-label={current.item.facts.patient} className="flex min-h-0 min-w-0 flex-1 flex-col">
                {panel('Close', true)}
              </section>
            )}
          </>
        ) : (
          <>
            {/* Below two columns the list gives way to the item that is open. */}
            <aside
              className={`min-h-0 w-full shrink-0 flex-col border-ds-line @min-[1040px]:flex @min-[1040px]:border-r ${LIST_WIDTH} ${
                current ? 'hidden' : 'flex'
              }`}
            >
              <WorkList
                rows={rows}
                counts={queue.counts}
                view={view}
                scopeCounts={queue.scopeCounts}
                onView={onViewChange}
                onOpen={open}
                onActed={acted}
                onShowExpired={() =>
                  onViewChange((before) => ({
                    ...before,
                    tab: 'table',
                    open: null,
                    spot: null,
                    agentFilter: 'all',
                    closedGroups: before.closedGroups.filter((id) => id !== 'expired'),
                  }))
                }
              />
            </aside>

            <section
              data-tour="agent-case"
              aria-label={current ? current.item.facts.patient : 'Today’s summary'}
              className={`min-h-0 min-w-0 flex-1 flex-col @min-[1040px]:flex ${current ? 'flex' : 'hidden'}`}
            >
              {panel('Back to Summary', false) || (
                <Summary rows={rows} items={queue.items} counts={queue.counts} dealt={dealt} view={view} onView={onViewChange} onOpen={open} />
              )}
            </section>
          </>
        )}
      </PageBody>
    </PageFrame>
  );
}
