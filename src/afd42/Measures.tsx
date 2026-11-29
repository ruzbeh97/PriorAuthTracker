import { useMemo } from 'react';
import { ScopeSwitch } from '../afd/Shell';
import { ScoreCard, Tag } from '../afd/ui';
import { AGENT_TITLE, AMOUNT_SOURCE, SCOPES, duration, exposure, measuresOf, money, percent, plural, type Scope } from '../afd/work';
import { Owner } from './parts';
import type { Counts, Queue } from './queue';

const SCOPE_NAME: Record<Scope, string> = Object.fromEntries(SCOPES.map((entry) => [entry.id, entry.label])) as Record<Scope, string>;

/**
 * Every authorization, once, by whose move it is. These are the counts Today and All Authorizations
 * show, in one table, under the names those screens give them.
 */
const STEPS: Array<{ step: string; who: string; count: (counts: Counts) => number }> = [
  { step: 'At Risk', who: 'You', count: (counts) => counts.atRisk },
  { step: 'Ready to Finish', who: 'You', count: (counts) => counts.readyToFinish },
  { step: 'Coming Up', who: 'You, within days', count: (counts) => counts.comingUp },
  { step: 'Being Built or Sent', who: AGENT_TITLE.drafting, count: (counts) => counts.workingNow },
  { step: 'With the Payer', who: AGENT_TITLE.response, count: (counts) => counts.withPayer },
  { step: 'Waiting on Others', who: 'A provider or the patient', count: (counts) => counts.waitingOnOthers },
  { step: 'Active Approvals', who: AGENT_TITLE.response, count: (counts) => counts.activeApprovals },
  { step: 'Wrapped Up', who: 'Nobody. Nothing is left to do', count: (counts) => counts.wrappedUp },
];

const HEAD = 'ds-label-s h-7 border-b border-ds-line bg-ds-2 px-3 text-left text-fg-primary';
const CELL = 'ds-body-s h-9 border-b border-ds-line px-3 text-fg-primary';

/**
 * The view for whoever runs the team, taken from Agent 3.1: the measures the problem statement
 * names, where the work is sitting, and whose decisions are waiting. It is kept off Today, which is
 * for doing the work. Its counts are the same ones Today and the table show.
 */
export function Measures({ queue, scope, onScope }: { queue: Queue; scope: Scope; onScope: (scope: Scope) => void }) {
  const { items, counts, scopeCounts } = queue;
  const open = exposure(items);
  const measures = useMemo(() => measuresOf(items.map((item) => item.agentCase)), [items]);
  const time = measures.timeToSubmit === null ? null : duration(measures.timeToSubmit);
  const owners = useMemo(() => {
    const byOwner = new Map<string, { risk: number; finish: number; soon: number }>();
    for (const item of items) {
      if (item.lane === 'track') continue;
      for (const name of item.assignees.length > 0 ? item.assignees : ['']) {
        const row = byOwner.get(name) ?? { risk: 0, finish: 0, soon: 0 };
        row[item.lane] += 1;
        byOwner.set(name, row);
      }
    }
    return [...byOwner.entries()].sort((a, b) => b[1].risk - a[1].risk || b[1].finish - a[1].finish || a[0].localeCompare(b[0]));
  }, [items]);
  const held = STEPS.reduce((sum, row) => sum + row.count(counts), 0);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-6 px-6 pb-10 pt-6">
        <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
          <div className="flex min-w-0 flex-col gap-1">
            <h1 className="ds-h3 text-fg-primary">Measures</h1>
            <p className="ds-body-m max-w-[72ch] text-fg-secondary">
              How the work is going, for whoever runs the team. These count{' '}
              {scope === 'all' ? 'every authorization' : `the authorizations under ${SCOPE_NAME[scope]}`} the agents hold.
            </p>
          </div>
          <ScopeSwitch scope={scope} counts={scopeCounts} onChange={onScope} />
        </header>

        <div className="grid grid-cols-1 gap-3 @min-[640px]:grid-cols-2 @min-[1100px]:grid-cols-5">
          <ScoreCard
            heading="h2"
            title="Needs You"
            subtitle="Authorizations waiting on a decision"
            value={String(counts.needsYou)}
            info="Everything that waits on a person, across both agents: drafts to approve, denials, approvals running out, and texts to send."
          >
            {counts.atRisk > 0 ? <Tag tone="danger">{counts.atRisk} at Risk</Tag> : <Tag tone="success">None at Risk</Tag>}
            <span>{counts.readyToFinish} ready to finish</span>
          </ScoreCard>
          <ScoreCard
            heading="h2"
            title="Visits at Risk"
            subtitle="Booked visits with no approval yet"
            value={String(open.visits)}
            unit={open.visits === 1 ? 'visit' : 'visits'}
            info={AMOUNT_SOURCE}
          >
            {open.visits > 0 ? (
              <>
                <Tag tone="warning">About {money(open.amount)}</Tag>
                <span>{plural(open.patients.length, 'patient')}</span>
              </>
            ) : (
              <span>Every booked visit is covered</span>
            )}
          </ScoreCard>
          <ScoreCard
            heading="h2"
            title="Time to Submission"
            subtitle="Signed order to submitted request, median"
            value={time?.value ?? 'None'}
            unit={time ? time.unit : 'yet'}
            info="Counted from the moment an agent picks up a signed order to the moment the complete request is submitted, for requests the agents have taken from order to submission since setup."
          >
            <span>
              {measures.submitted > 0
                ? `Across ${plural(measures.submitted, 'request')} since setup`
                : 'No request has gone from order to submission since setup'}
            </span>
          </ScoreCard>
          <ScoreCard
            heading="h2"
            title="First-Pass Approval"
            subtitle="Approved without a resubmission"
            value={measures.answered > 0 ? percent(measures.firstPass, measures.answered) : 'None'}
            unit={measures.answered > 0 ? '%' : 'yet'}
            info="Of the requests a payer has answered, the share it approved the first time, with no denial and no request for more information."
          >
            <span>
              {measures.firstPass} of {plural(measures.answered, 'answer')}
            </span>
          </ScoreCard>
          <ScoreCard
            heading="h2"
            title="Override Rate"
            subtitle="Drafts sent back to be changed"
            value={measures.decided > 0 ? percent(measures.sentBack, measures.decided) : 'None'}
            unit={measures.decided > 0 ? '%' : 'yet'}
            info="Of the drafts a person has decided on, the share they sent back to the agent with a note instead of approving."
          >
            <span>
              {measures.sentBack} of {plural(measures.decided, 'decision')}
            </span>
          </ScoreCard>
        </div>

        <div className="grid grid-cols-1 gap-6 @min-[1000px]:grid-cols-2">
          <section aria-label="Requests by step" className="flex min-w-0 flex-col gap-2">
            <h2 className="ds-label-m text-fg-primary">Requests by Step</h2>
            <div className="overflow-hidden rounded-lg border border-ds-line">
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    <th scope="col" className={HEAD}>
                      Step
                    </th>
                    <th scope="col" className={HEAD}>
                      Who Moves It
                    </th>
                    <th scope="col" className={`${HEAD} text-right`}>
                      Requests
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {STEPS.map((row) => (
                    <tr key={row.step}>
                      <td className={CELL}>{row.step}</td>
                      <td className={`${CELL} text-fg-secondary`}>{row.who}</td>
                      <td className={`${CELL} text-right tabular-nums`}>{row.count(counts)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row" colSpan={2} className="ds-label-s h-9 px-3 text-left text-fg-primary">
                      Held by the Agents
                    </th>
                    <td className="ds-label-s h-9 px-3 text-right tabular-nums text-fg-primary">{held}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
            <p className="ds-support text-fg-secondary">
              Each authorization is counted once, by whose move it is. One that needs you or is coming up is counted there, whatever step its
              request is on.{' '}
              {counts.expired > 0 &&
                `${plural(counts.expired, 'expired authorization')} with nothing booked ${counts.expired === 1 ? 'is' : 'are'} left out, since the agents hold no request for ${
                  counts.expired === 1 ? 'it' : 'them'
                }.`}
            </p>
          </section>

          <section aria-label="Decisions waiting, by assignee" className="flex min-w-0 flex-col gap-2">
            <h2 className="ds-label-m text-fg-primary">Decisions Waiting, by Assignee</h2>
            {owners.length === 0 ? (
              <p className="ds-body-s text-fg-secondary">No decisions are waiting on anyone.</p>
            ) : (
              <div className="overflow-hidden rounded-lg border border-ds-line">
                <table className="w-full border-collapse">
                  <thead>
                    <tr>
                      <th scope="col" className={HEAD}>
                        Assignee
                      </th>
                      <th scope="col" className={`${HEAD} text-right`}>
                        At Risk
                      </th>
                      <th scope="col" className={`${HEAD} text-right`}>
                        Ready to Finish
                      </th>
                      <th scope="col" className={`${HEAD} text-right`}>
                        Coming Up
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {owners.map(([name, row]) => (
                      <tr key={name || 'none'}>
                        <td className={CELL}>
                          <Owner name={name} showName />
                        </td>
                        <td className={`${CELL} text-right tabular-nums`}>{row.risk}</td>
                        <td className={`${CELL} text-right tabular-nums`}>{row.finish}</td>
                        <td className={`${CELL} text-right tabular-nums`}>{row.soon}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <th scope="row" className="ds-label-s h-9 px-3 text-left text-fg-primary">
                        Total
                      </th>
                      <td className="ds-label-s h-9 px-3 text-right tabular-nums text-fg-primary">{counts.atRisk}</td>
                      <td className="ds-label-s h-9 px-3 text-right tabular-nums text-fg-primary">{counts.readyToFinish}</td>
                      <td className="ds-label-s h-9 px-3 text-right tabular-nums text-fg-primary">{counts.comingUp}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
