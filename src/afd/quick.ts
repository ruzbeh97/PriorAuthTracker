import { useAgent } from '../agent/agentStore';
import { portalById } from '../agent/scripts';
import { payerName, type WorkItem } from './work';

export interface QuickAction {
  label: string;
  /** What taking the step does, in a sentence, for a list of several about to be taken at once. */
  effect: string;
  /** What the row says in the few seconds before the step happens, while it can still be taken back. */
  waiting: string;
  run: () => void;
}

/**
 * The one step a routine item needs, so it can be taken from its row without opening it. An item
 * gets one only when the agent is sure and nothing has to be filled in first.
 */
export function useQuickAction(): (item: WorkItem) => QuickAction | null {
  const { state, actions } = useAgent();
  return (item) => {
    if (!item.batchable) return null;
    const { first, patient, payer } = item.facts;
    switch (item.kind) {
      case 'review':
        return {
          label: 'Approve and Submit',
          effect: `Sends the request to ${payerName(payer)} through ${portalById(item.agentCase.portalId).name}. State changes to Auth Requested.`,
          waiting: 'Submitting…',
          // With no browser beside a list, the portal session runs at full speed.
          run: () => actions.approve(item.id, { paced: false }),
        };
      case 'confirm':
        return {
          label: 'Confirm and Record',
          effect: 'Records the approval the agent read on the tracker.',
          waiting: 'Recording…',
          run: () => actions.confirmUpdate(item.id),
        };
      case 'patient_text': {
        const draft = state.smsDrafts[patient];
        if (!draft) return null;
        const reply = !!item.agentCase.extension?.approvedAt;
        return {
          label: reply ? 'Send Reply' : 'Send Text',
          effect: reply ? `Sends ${first} the reply the agent drafted.` : `Sends ${first} the scheduling text the agent drafted. It has no clinical detail.`,
          waiting: 'Sending…',
          run: () => actions.sendSms(patient, draft.text),
        };
      }
      case 'patient_replied':
        return {
          label: 'Move to Ready To Schedule',
          effect: 'State changes to Ready To Schedule.',
          waiting: 'Moving…',
          run: () => actions.markReadyToSchedule(item.id),
        };
      default:
        return null;
    }
  };
}
