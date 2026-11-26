import type { CodedItem, ProcedureLine } from './clinical';
import type { UploadedFile } from './documents';

export interface PortalAttachment {
  docId: string;
  name: string;
  pages: number;
  /** Epoch ms when the upload started; progress is derived from it so no timer has to survive. */
  startedAt: number;
  duration: number;
}

export interface PortalSubmission {
  reference: string;
  at: string;
  documents: number;
}

export interface PortalState {
  opened: boolean;
  signedIn: boolean;
  values: Record<string, string>;
  /** Fields the chart filled, so the portal can mark them. */
  autofilled: string[];
  procedures: ProcedureLine[];
  diagnoses: CodedItem[];
  attachments: PortalAttachment[];
  attested: boolean;
  submitAttempted: boolean;
  submitted: PortalSubmission | null;
  /** Portal tab the user picked; null falls back to the one that fits the authorization's state. */
  page: PortalPage | null;
}

export type PortalPage = 'authorizations' | 'request';

export interface PackageState {
  cart: string[];
  uploads: UploadedFile[];
  portal: PortalState;
}

export type PackageUpdate = (current: PackageState) => PackageState;

export function initialPackage(): PackageState {
  return {
    cart: [],
    uploads: [],
    portal: {
      opened: false,
      signedIn: false,
      values: {},
      autofilled: [],
      procedures: [{ code: '', description: '', units: '' }],
      diagnoses: [{ code: '', description: '' }],
      attachments: [],
      attested: false,
      submitAttempted: false,
      submitted: null,
      page: null,
    },
  };
}

export const UPLOAD_MS = 1400;

/** Queues documents for upload, skipping ones already attached. Each starts a little after the last. */
export function attachDocuments(
  portal: PortalState,
  documents: Array<{ id: string; title: string; pages: number }>,
  now: number,
): PortalState {
  const attached = new Set(portal.attachments.map((item) => item.docId));
  const fresh = documents.filter((doc) => !attached.has(doc.id));
  if (fresh.length === 0) return portal;
  return {
    ...portal,
    attachments: [
      ...portal.attachments,
      ...fresh.map((doc, index) => ({
        docId: doc.id,
        name: doc.title,
        pages: doc.pages,
        startedAt: now + index * 350,
        duration: UPLOAD_MS + doc.pages * 250,
      })),
    ],
  };
}

export function uploadProgress(attachment: PortalAttachment, now: number): number {
  return Math.min(1, Math.max(0, (now - attachment.startedAt) / attachment.duration));
}
