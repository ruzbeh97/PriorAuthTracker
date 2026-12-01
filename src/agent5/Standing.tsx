import type { ReactNode } from 'react';
import { MemberFacts, PortalSource, QuestionFacts, SectionLabel, SourceCard } from '../agent/AgentCasePanel';
import { useAgent, watchPhrase } from '../agent/agentStore';
import { caseSummary, portalById } from '../agent/scripts';
import type { Criterion } from '../agent/types';
import { formatAuthDate } from '../utils';
import { standing, type Row } from './model';

const PROSE = 'text-[13px] leading-[21px] text-[#5c5c5c]';

function Facts({ rows }: { rows: { label: string; value: string }[] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
      {rows.map((row) => (
        <div key={row.label}>
          <dt className="text-xs text-text-secondary">{row.label}</dt>
          <dd className="text-[13px] font-medium text-text-primary">{row.value || '--'}</dd>
        </div>
      ))}
    </dl>
  );
}

function Waiting({ on, task }: { on: string; task?: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-lg bg-[#fff1d6] px-3 py-2.5">
      <p className="text-xs font-medium text-[#8a5a00]">Waiting on {on}</p>
      {task && <p className="text-[13px] leading-5 text-[#3d2900]">Task sent: {task}</p>}
    </div>
  );
}

/**
 * Agent 6's left column of an open row, laid out like "Where it stands" on the request's page:
 * the agent's one-line summary, then the evidence behind it. The steps to act on it sit beside it.
 */
export default function Standing({ row, criteria, plain }: { row: Row; criteria: Criterion[]; plain: boolean }) {
  const { state } = useAgent();
  const { agentCase, record } = row;
  const source = agentCase.sourceId ? state.messages.find((message) => message.id === agentCase.sourceId) : undefined;
  const portal = portalById(agentCase.portalId).name;
  const origin = (
    <div className="flex flex-col gap-1.5">
      <SectionLabel>Where this came from</SectionLabel>
      {source ? <SourceCard message={source} /> : <PortalSource agentCase={agentCase} />}
    </div>
  );

  if (agentCase.stage === 'monitoring' || agentCase.stage === 'extension_due') {
    return (
      <div className="flex flex-col gap-0.5">
        {standing(row, criteria, state.setup).map((line) => (
          <p key={line} className={PROSE}>
            {line}
          </p>
        ))}
      </div>
    );
  }

  let body: ReactNode = null;
  switch (agentCase.stage) {
    case 'denied':
      body = (
        <>
          {source && origin}
          <div className="flex flex-col gap-1 rounded-lg bg-[#fde8e7] px-3 py-2.5">
            <p className="text-xs font-medium text-[#b3261e]">Payer's reason</p>
            <p className="text-[13px] leading-5 text-[#5c1512]">{agentCase.denialReason}</p>
          </div>
          {agentCase.recommendation && (
            <div className="flex flex-col gap-1">
              <SectionLabel>What the agent found</SectionLabel>
              <p className="text-[13px] leading-5 text-text-primary">{agentCase.recommendation}</p>
            </div>
          )}
        </>
      );
      break;
    case 'blocked': {
      const { issue } = agentCase;
      if (issue) {
        body =
          issue.kind === 'clinical_question' ? (
            <QuestionFacts agentCase={agentCase} issue={issue} />
          ) : (
            <MemberFacts agentCase={agentCase} issue={issue} />
          );
      }
      break;
    }
    case 'confirm_update': {
      const patch = agentCase.proposed?.patch;
      body = (
        <>
          {origin}
          {patch && (
            <div className="flex flex-col gap-2 rounded-lg border border-outline bg-white p-3">
              <SectionLabel>Update the agent will record</SectionLabel>
              <Facts
                rows={[
                  { label: 'Authorization number', value: patch.authNumber ?? '' },
                  {
                    label: 'Valid',
                    value: `${formatAuthDate(patch.startDate ?? '', '--')} to ${formatAuthDate(patch.endDate ?? '', '--')}`,
                  },
                  { label: 'State', value: patch.state ?? '' },
                ]}
              />
              <p className="text-[11px] leading-4 text-text-secondary">
                Nothing is on the tracker yet. Check it against the original before you confirm.
              </p>
            </div>
          )}
        </>
      );
      break;
    }
    case 'approved':
      body = (
        <>
          <Facts
            rows={[
              { label: 'Authorization number', value: record.authNumber || 'Recording' },
              {
                label: 'Valid',
                value: `${formatAuthDate(record.startDate, '--')} to ${formatAuthDate(record.endDate, '--')}`,
              },
            ]}
          />
          {origin}
        </>
      );
      break;
    case 'needs_info':
      body = (
        <>
          {source && origin}
          {agentCase.task && <Waiting on={agentCase.task.assignedTo} task={agentCase.task.name} />}
        </>
      );
      break;
    case 'p2p_requested':
      body = <Waiting on={agentCase.snapshot.provider} task={agentCase.task?.name} />;
      break;
    case 'awaiting_payer':
      body = (
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-primary" />
          <p className="text-[13px] leading-5 text-text-primary">
            Checking {watchPhrase(state.setup, portal)} for the reply
            {agentCase.reference ? `. Reference ${agentCase.reference}` : ''}
          </p>
        </div>
      );
      break;
  }

  return (
    <div className="flex max-w-[560px] flex-col gap-3">
      <p className="text-[13px] font-medium leading-5 text-text-primary">{caseSummary(agentCase, criteria, { plain })}</p>
      {body}
    </div>
  );
}
