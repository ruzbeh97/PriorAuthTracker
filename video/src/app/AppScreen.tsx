/**
 * The prototype's screen, built from its real components: sidebar, header, the Agent 3
 * dashboard and the request page.
 *
 * Two things are not the prototype's own. The agents' state comes from the video's script
 * (see story.ts) and not from the prototype's timers. And the few layout wrappers around the
 * page are copied from the prototype's App.tsx, which also loads every other page of the app
 * and cannot be imported on its own.
 */

import { useMemo } from "react";
import { AgentContext, type AgentActions, type AgentContextValue } from "@prototype/agent/agentStore";
import { CommButton } from "@prototype/agent/CommBar";
import AgentCasePage from "@prototype/agent2/AgentCasePage";
import AgentDashboard from "@prototype/agent3/AgentDashboard";
import Header from "@prototype/components/Header";
import Sidebar from "@prototype/components/Sidebar";
import { PrototypeVersionProvider } from "@prototype/prototypeVersion";
import type { Scene } from "./story";

const nothing = () => undefined;

/** Nobody clicks in a video. The cursor is drawn, and the script moves the state. */
const NO_ACTIONS = new Proxy({}, { get: () => nothing }) as AgentActions;

/** The sidebar's name for the prior authorization page. */
const TRACKER_PAGE = "Prior Auth Tracker 2";

export function AppScreen({ scene }: { scene: Scene }) {
  const { state, records, page } = scene;

  const agent = useMemo<AgentContextValue>(
    () => ({ enabled: true, on: true, level: 2, levels: true, state, actions: NO_ACTIONS }),
    [state],
  );

  // The dashboard counts every authorization that is not archived, as the tracker page does.
  const open = useMemo(() => records.filter((record) => record.state !== "Archived"), [records]);
  const selected = page.kind === "request" ? records.find((record) => record.id === page.recordId) : undefined;
  const position = selected ? records.indexOf(selected) + 1 : 0;

  return (
    <PrototypeVersionProvider>
      <AgentContext.Provider value={agent}>
        <div className="flex h-full w-full overflow-hidden bg-shell">
          <Sidebar collapsed activePage={TRACKER_PAGE} onPageChange={nothing} onExpand={nothing} />
          <div className="flex h-full min-w-0 flex-1 flex-col">
            <Header
              onToggleSidebar={nothing}
              activePage={TRACKER_PAGE}
              detailHeaderInfo={
                selected
                  ? {
                      patientName: selected.patient.name,
                      authNumber: selected.authNumber || "---",
                      index: position,
                      total: records.length,
                    }
                  : null
              }
              actions={<CommButton />}
            />
            <div className="flex min-h-0 flex-1 pb-2 pr-2">
              <main className="relative flex min-h-0 min-w-0 flex-1 overflow-hidden p-2">
                {selected ? (
                  <AgentCasePage
                    key={selected.id}
                    record={selected}
                    allRecords={records}
                    onDetailChange={nothing}
                    onReassignVisit={nothing}
                    onAddNote={nothing}
                    onDeleteNote={nothing}
                    onBack={nothing}
                  />
                ) : (
                  <AgentDashboard records={open} view={{ kind: "home" }} onViewChange={nothing} onOpenRecord={nothing} />
                )}
              </main>
            </div>
          </div>
        </div>
      </AgentContext.Provider>
    </PrototypeVersionProvider>
  );
}
