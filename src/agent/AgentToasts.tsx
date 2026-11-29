import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { hasAgentsHome, isRedesign, usePrototypeVersion } from '../prototypeVersion';
import { useAgent } from './agentStore';
import { AgentMark } from './ui';

/** Short notices when a payer or patient answers while the authorizer is doing something else. */
export default function AgentToasts() {
  const { state, actions, proactive } = useAgent();
  const { version } = usePrototypeVersion();
  // Agent 4 and Agent 5 tell the news on the open request itself, so a notice about that request would repeat it.
  const inPlace = proactive || hasAgentsHome(version);
  const toasts = inPlace ? state.toasts.filter((toast) => toast.recordId !== state.openRecordId) : state.toasts;
  // The tour narrates each reply itself, so a toast on top of it would say the same thing twice.
  if (toasts.length === 0 || state.tutorial.active) return null;

  return createPortal(
    <div
      aria-live="polite"
      // Agent 4 and Agent 5 keep a request's actions along the right, so notices sit at the top, clear of them.
      className={`fixed z-[9990] flex w-[340px] flex-col gap-2 ${inPlace ? 'top-2' : 'bottom-4'} ${isRedesign(version) ? 'afd' : ''}`}
      // Sits left of the inbox panel when it is open.
      style={{ right: state.comm.open ? 404 : 16 }}
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="flex items-start gap-2.5 rounded-xl border border-outline bg-white p-3 shadow-[0px_8px_24px_rgba(0,0,0,0.16)]"
        >
          <AgentMark size={20} />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <p className="text-[13px] font-medium leading-5 text-text-primary">{toast.title}</p>
            <p className="text-xs leading-4 text-text-secondary">{toast.detail}</p>
            <div className="flex items-center gap-3 pt-0.5">
              {toast.sourceId && (
                <button
                  type="button"
                  onClick={() => {
                    actions.openSource(toast.sourceId!);
                    actions.dismissToast(toast.id);
                  }}
                  className="text-xs font-medium text-primary hover:underline"
                >
                  See the original
                </button>
              )}
              {toast.recordId && (
                <button
                  type="button"
                  onClick={() => {
                    actions.focusRecord(toast.recordId!);
                    actions.dismissToast(toast.id);
                  }}
                  className="text-xs font-medium text-primary hover:underline"
                >
                  Open authorization
                </button>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => actions.dismissToast(toast.id)}
            aria-label="Dismiss"
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-text-secondary hover:bg-surface-variant"
          >
            <X className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>
        </div>
      ))}
    </div>,
    document.body,
  );
}
