import { useCallback, useState } from 'react';
import { FileQuestion } from 'lucide-react';
import { CLINIC } from '../agent/scripts';
import type { PacketDocument, PreviewSection } from './documents';

function splitIntoPages(sections: PreviewSection[], pages: number): PreviewSection[][] {
  const count = Math.max(1, Math.min(pages, sections.length));
  const perPage = Math.ceil(sections.length / count);
  return Array.from({ length: count }, (_, index) => sections.slice(index * perPage, (index + 1) * perPage));
}

const PAGE_WIDTH = 600;

// Pages keep their printed layout and scale down as a whole when the preview gets narrower.
function Paper({ children, page, total }: { children: React.ReactNode; page: number; total: number }) {
  const [scale, setScale] = useState(1);
  const measure = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setScale(Math.min(1, entry.contentRect.width / PAGE_WIDTH)));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={measure} className="w-full">
      <div
        style={{ zoom: scale, width: PAGE_WIDTH }}
        className="mx-auto flex min-h-[720px] flex-col bg-white px-10 py-9 font-ui text-[12px] leading-[18px] text-[#202020] shadow-[0px_1px_4px_rgba(0,0,0,0.12),0px_8px_24px_rgba(0,0,0,0.06)]"
      >
        <div className="flex-1">{children}</div>
        <p className="pt-6 text-center text-[10px] text-[#8a8a8a]">
          Page {page} of {total}
        </p>
      </div>
    </div>
  );
}

function Letter({ document, facility }: { document: PacketDocument; facility: string }) {
  if (document.preview.kind !== 'letter') return null;
  const { title, meta, sections, signature } = document.preview;
  const pages = splitIntoPages(sections, document.pages);

  return (
    <div className="flex flex-col gap-4">
      {pages.map((pageSections, index) => (
        <Paper key={index} page={index + 1} total={pages.length}>
          {index === 0 && (
            <>
              <div className="flex items-start justify-between border-b border-[#d8d8d8] pb-3">
                <div>
                  <p className="text-[14px] font-semibold text-[#111]">{facility}</p>
                  <p className="text-[10px] text-[#6b6b6b]">
                    1200 Demo Way, Suite 100 · {CLINIC.phone} · Fax {CLINIC.fax}
                  </p>
                </div>
                <p className="text-[10px] uppercase tracking-wide text-[#6b6b6b]">Confidential</p>
              </div>
              <h3 className="pt-4 text-[16px] font-semibold text-[#111]">{title}</h3>
              <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1 rounded border border-[#e2e2e2] bg-[#fafafa] px-3 py-2">
                {meta.map(([label, value]) => (
                  <div key={label} className="flex gap-2">
                    <dt className="w-[92px] shrink-0 text-[#6b6b6b]">{label}</dt>
                    <dd className="min-w-0 font-medium">{value}</dd>
                  </div>
                ))}
              </dl>
            </>
          )}
          <div className="mt-4 flex flex-col gap-3">
            {pageSections.map((section) => (
              <section key={section.heading}>
                <h4 className="text-[11px] font-semibold uppercase tracking-wide text-[#3a3a3a]">{section.heading}</h4>
                {section.lines.map((line) => (
                  <p key={line} className="mt-0.5">
                    {line}
                  </p>
                ))}
              </section>
            ))}
          </div>
          {index === pages.length - 1 && signature && (
            <p className="mt-8 border-t border-[#e2e2e2] pt-2 text-[11px] italic text-[#4a4a4a]">{signature}</p>
          )}
        </Paper>
      ))}
    </div>
  );
}

function InsuranceCard({ document }: { document: PacketDocument }) {
  if (document.preview.kind !== 'card') return null;
  const { payer, memberName, memberId, group } = document.preview;
  const scan = 'w-[78%] shadow-[0_1px_3px_rgba(0,0,0,0.25)] saturate-[.8] contrast-[1.05] brightness-[.97]';
  return (
    <Paper page={1} total={1}>
      <div className="flex flex-col items-center gap-10 pt-6">
      <div className={`${scan} -rotate-[0.8deg] flex aspect-[1.586] flex-col justify-between rounded-2xl bg-linear-to-br from-[#1d3fbf] to-[#0b1f73] p-5 text-white`}>
        <div className="flex items-start justify-between">
          <p className="text-[18px] font-semibold">{payer}</p>
          <p className="text-[10px] uppercase tracking-widest text-white/70">Member card</p>
        </div>
        <div className="flex flex-col gap-2 text-[12px]">
          <div>
            <p className="text-[10px] uppercase tracking-wide text-white/60">Member</p>
            <p className="text-[14px] font-medium">{memberName}</p>
          </div>
          <div className="flex gap-6">
            <div>
              <p className="text-[10px] uppercase tracking-wide text-white/60">Member ID</p>
              <p className="font-mono">{memberId}</p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wide text-white/60">Group</p>
              <p className="font-mono">{group}</p>
            </div>
          </div>
        </div>
        <div className="flex gap-4 text-[10px] text-white/80">
          <span>PCP $25</span>
          <span>Specialist $50</span>
          <span>ER $250</span>
        </div>
      </div>
      <div className={`${scan} rotate-[0.6deg] flex aspect-[1.586] flex-col justify-between rounded-2xl border border-[#d8d8d8] bg-[#fbfaf7] p-5 text-[11px] leading-4 text-[#303030]`}>
        <p className="font-semibold">Providers</p>
        <p>Prior authorization is required for imaging, surgery, DME, and therapy beyond the initial evaluation.</p>
        <p>Provider services: (555) 010-0188 · Precertification fax: (555) 010-0177</p>
        <p className="text-[10px] text-[#8a8a8a]">Claims: PO Box 0000, Demo City · This card does not guarantee coverage.</p>
      </div>
      </div>
    </Paper>
  );
}

function UploadedPreview({ document }: { document: PacketDocument }) {
  if (document.preview.kind !== 'file') return null;
  const { url, mime } = document.preview;
  if (mime === 'application/pdf') {
    return <iframe title={document.title} src={url} className="h-full min-h-[720px] w-full rounded-lg border border-outline bg-white" />;
  }
  if (mime.startsWith('image/')) {
    return <img src={url} alt={document.title} className="mx-auto max-h-full max-w-full rounded-lg shadow" />;
  }
  return (
    <div className="flex flex-col items-center gap-2 pt-24 text-center">
      <FileQuestion className="h-10 w-10 text-text-secondary" strokeWidth={1.5} />
      <p className="text-sm font-medium text-text-primary">No preview for this file type</p>
      <p className="text-xs text-text-secondary">It can still go in the packet and be uploaded to the portal.</p>
    </div>
  );
}

export default function DocumentPreview({ document, facility }: { document: PacketDocument; facility: string }) {
  if (document.preview.kind === 'card') return <InsuranceCard document={document} />;
  if (document.preview.kind === 'file') return <UploadedPreview document={document} />;
  return <Letter document={document} facility={facility} />;
}
