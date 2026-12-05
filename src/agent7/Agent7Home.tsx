import { lazy, Suspense, useEffect, type ComponentType } from 'react';
import { useAgent } from '../agent/agentStore';
import { AGENT7_VERSIONS, agent7Home, usePrototypeVersion, type Agent7Home as HomeId } from '../prototypeVersion';
import { forgetThread } from './ConversationHomeMemory';
import ListHome from './ListHome';
import { useItems } from './model';
import { Page, Welcome, type HomeProps } from './parts';

function DesksHome(props: HomeProps) {
  return <ListHome {...props} desks />;
}

// The table is 7.4's home, so it has no page here. Each of the others is loaded when its version is picked.
const HOMES: Record<Exclude<HomeId, 'tracker'>, ComponentType<HomeProps>> = {
  list: ListHome,
  desks: DesksHome,
  card: lazy(() => import('./CardHome')),
  brief: lazy(() => import('./BriefHome')),
  conversation: lazy(() => import('./ConversationHome')),
  inbox: lazy(() => import('./InboxHome')),
  dashboard: lazy(() => import('./DashboardHome')),
  today: lazy(() => import('./TodayHome')),
};

/** The home page of an Agent 7 version: the welcome until the agent is on, then the version's own home. */
export default function Agent7Home({ records, ...rest }: Omit<HomeProps, 'items'>) {
  const { on } = useAgent();
  const { version } = usePrototypeVersion();
  const items = useItems(records);
  const home = agent7Home(version);
  // A conversation is with the agent as it was set up. Turning it off ends it.
  useEffect(() => {
    if (!on) forgetThread();
  }, [on]);
  if (!home || home === 'tracker') return null;
  if (!on) {
    return (
      <Page>
        <Welcome about={AGENT7_VERSIONS.find((entry) => entry.id === version)?.about ?? ''} />
      </Page>
    );
  }
  const Home = HOMES[home];
  return (
    <Suspense fallback={<Page>{null}</Page>}>
      <Home key={home} items={items} records={records} {...rest} />
    </Suspense>
  );
}
