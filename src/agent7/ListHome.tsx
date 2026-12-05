import { useEffect, useRef, useState } from 'react';
import { ArrowRight, ChevronDown } from 'lucide-react';
import { plural } from '../agent5/model';
import { SECONDARY } from './Decide';
import {
  KINDS,
  KIND_INFO,
  countItems,
  inSection,
  needsPhrase,
  nextNeeding,
  ofKind,
  statusOf,
  type Desk,
  type Item,
  type Kind,
  type Section,
} from './model';
import { AgentHeader, CARD, CaughtUp, Connections, ItemDetail, ItemRow, Page, type HomeProps } from './parts';

const SECTIONS: Array<{ id: Section; label: string }> = [
  { id: 'needs', label: 'Needs you' },
  { id: 'progress', label: 'In progress' },
  { id: 'done', label: 'Done' },
  { id: 'watching', label: 'Active approvals' },
];

const SECTION_NOTE: Record<Section, string> = {
  needs: '',
  progress: 'With the agent, a payer, a provider, or the patient',
  done: 'Approved and recorded',
  watching: 'The agent tracks visits used and end dates',
};

const DESKS: Array<{ id: Desk; label: string }> = [
  { id: 'send', label: 'To send' },
  { id: 'back', label: 'Came back' },
];

/** A request stays where it was opened, section and row, so acting on it does not move it out from under the authorizer. */
interface Pin {
  id: string;
  section: Section;
  index: number;
}

function deskStatus(desk: Desk, items: Item[]): string {
  const needs = inSection(items, 'needs');
  const lead = needs.length > 0 ? `${needsPhrase(needs)} for you. ` : '';
  const rest = statusOf(items);
  if (desk === 'send') return `${lead}${rest === 'Caught up.' ? 'Nothing else is being prepared.' : rest}`;
  return `${lead}${rest === 'Caught up.' ? 'Nothing is out with payers.' : rest}`;
}

/**
 * Agent 7's home: every request in one list, in the order of who has the next move. A request opens in
 * place to the evidence and the decision. With `desks` the list is split into what is still to be sent
 * and what came back from payers, which is 7.1.
 */
export default function ListHome({ items, open, onOpen, onOpenRequest, onOpenTable, desks = false }: HomeProps & { desks?: boolean }) {
  const [desk, setDesk] = useState<Desk>('send');
  const [filter, setFilter] = useState<Kind | null>(null);
  const [expanded, setExpanded] = useState<Section[]>(['needs']);
  const [pin, setPin] = useState<Pin | null>(null);

  const openItem = items.find((item) => item.id === open) ?? null;
  // Coming back from a request's own page, the list opens where that request is.
  const openAtFirst = useRef(open);
  useEffect(() => {
    if (openAtFirst.current) document.getElementById(`a7-row-${openAtFirst.current}`)?.scrollIntoView({ block: 'center' });
  }, []);
  // A request opened from somewhere else, such as a toast, brings its desk with it.
  const [seenOpen, setSeenOpen] = useState(open);
  if (open !== seenOpen) {
    setSeenOpen(open);
    if (desks && openItem && pin?.id !== open) setDesk(openItem.desk);
  }

  const sectionOf = (item: Item): Section => (pin?.id === item.id && open === item.id ? pin.section : item.section);
  const shown = desks ? items.filter((item) => item.desk === desk || item.id === open) : items;
  const inPlace = (section: Section) => {
    const list = shown.filter((item) => sectionOf(item) === section);
    const held = pin && open === pin.id && pin.section === section ? list.findIndex((item) => item.id === pin.id) : -1;
    if (held === -1) return list;
    const [item] = list.splice(held, 1);
    list.splice(Math.min(pin!.index, list.length), 0, item);
    return list;
  };
  const pinFor = (item: Item): Pin => ({
    id: item.id,
    section: item.section,
    index: items.filter((entry) => entry.section === item.section && (!desks || entry.desk === item.desk)).findIndex((entry) => entry.id === item.id),
  });
  const needs = inPlace('needs');
  const kinds = KINDS.filter((kind) => ofKind(needs, kind).length > 0);
  const activeFilter = filter && kinds.includes(filter) ? filter : null;
  const counts = countItems(items);

  const toggle = (item: Item) => {
    if (open === item.id) {
      onOpen(null);
      setPin(null);
      return;
    }
    setPin(pinFor(item));
    onOpen(item.id);
  };
  const openRecord = (recordId: string) => {
    const item = items.find((entry) => entry.id === recordId);
    if (!item) return;
    setPin(pinFor(item));
    if (desks) setDesk(item.desk);
    onOpen(item.id);
  };

  const rows = (list: Item[]) => (
    <ul className={`flex flex-col divide-y divide-outline overflow-hidden ${CARD}`}>
      {list.map((item) => {
        const isOpen = open === item.id;
        // The next one is the one below it in the list it is being read in, where there is one.
        const below = list.slice(list.indexOf(item) + 1).find((entry) => entry.section === 'needs');
        const next = isOpen && item.section !== 'needs' ? (below ?? nextNeeding(items, item.id)) : null;
        return (
          <li key={item.id} id={`a7-row-${item.id}`} className="@container">
            <ItemRow item={item} open={isOpen} onClick={() => toggle(item)} />
            {isOpen && (
              <div className="flex flex-col gap-4 border-t border-outline bg-[#fafbff] px-4 py-4">
                <ItemDetail item={item} onOpenRequest={() => onOpenRequest(item.id)} />
                {next && (
                  <button type="button" onClick={() => openRecord(next.id)} className={`${SECONDARY} self-end`}>
                    Next: {next.record.patient.name}
                    <ArrowRight className="h-4 w-4" strokeWidth={2} />
                  </button>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );

  return (
    <Page>
      <AgentHeader
        items={items}
        status={counts.needs > 0 ? `${plural(counts.needs, 'request needs', 'requests need')} you. ${statusOf(items)}` : undefined}
        onOpenTable={onOpenTable}
        onOpenRecord={openRecord}
      />
      <div className="min-h-0 flex-1 overflow-y-auto bg-[#fafafb]">
        <div className="mx-auto flex w-full max-w-[960px] flex-col gap-5 px-6 py-5">
          <Connections items={items} onOpenRecord={openRecord} />

          {desks && (
            <div className="flex flex-col gap-2">
              <div role="tablist" aria-label="Desk" className="inline-flex h-10 items-center self-start rounded-full bg-[#eceef6] p-1">
                {DESKS.map((entry) => {
                  const waiting = items.filter((item) => item.desk === entry.id && item.section === 'needs').length;
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      role="tab"
                      aria-selected={desk === entry.id}
                      onClick={() => setDesk(entry.id)}
                      className={`inline-flex h-8 items-center gap-2 rounded-full px-4 text-sm font-medium transition-colors ${
                        desk === entry.id ? 'bg-white text-primary shadow-sm' : 'text-text-secondary hover:text-text-primary'
                      }`}
                    >
                      {entry.label}
                      <span
                        className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-xs tabular-nums ${
                          waiting > 0 ? 'bg-primary text-white' : 'bg-black/10 text-text-secondary'
                        }`}
                      >
                        {waiting}
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="text-[13px] leading-5 text-text-secondary">
                {desk === 'send' ? 'Requests on their way to a payer. ' : 'Requests a payer has, or has answered. '}
                {deskStatus(
                  desk,
                  items.filter((item) => item.desk === desk),
                )}
              </p>
            </div>
          )}

          {SECTIONS.map((section) => {
            const list = inPlace(section.id);
            if (section.id === 'needs') {
              const visible = activeFilter ? list.filter((item) => item.kind === activeFilter || item.id === open) : list;
              return (
                <section key={section.id} aria-label={section.label} className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                    <h2 className="text-base font-medium text-text-primary">
                      {section.label} <span className="font-normal tabular-nums text-text-secondary">{list.length}</span>
                    </h2>
                    {kinds.length > 1 && (
                      <div role="group" aria-label="Kind of decision" className="flex flex-wrap items-center gap-1.5">
                        {kinds.map((kind) => {
                          const active = activeFilter === kind;
                          return (
                            <button
                              key={kind}
                              type="button"
                              aria-pressed={active}
                              onClick={() => setFilter(active ? null : kind)}
                              className={`inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[13px] transition-colors ${
                                active
                                  ? 'border-primary bg-[#e7eafd] font-medium text-primary'
                                  : 'border-outline bg-white text-text-secondary hover:border-primary/40 hover:text-text-primary'
                              }`}
                            >
                              {KIND_INFO[kind].label}
                              <span className="tabular-nums">{ofKind(list, kind).length}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                  {list.length === 0 ? <div className={CARD}><CaughtUp items={shown} /></div> : rows(visible)}
                </section>
              );
            }
            if (list.length === 0) return null;
            const isExpanded = expanded.includes(section.id) || (!!openItem && sectionOf(openItem) === section.id && shown.includes(openItem));
            return (
              <section key={section.id} aria-label={section.label} className="flex flex-col gap-2">
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  onClick={() =>
                    setExpanded((before) => (before.includes(section.id) ? before.filter((id) => id !== section.id) : [...before, section.id]))
                  }
                  className="flex items-center gap-2 self-start rounded-lg py-1 pr-2 text-left"
                >
                  <ChevronDown className={`h-4 w-4 text-text-secondary transition-transform ${isExpanded ? '' : '-rotate-90'}`} strokeWidth={2} />
                  <h2 className="text-base font-medium text-text-primary">
                    {section.label} <span className="font-normal tabular-nums text-text-secondary">{list.length}</span>
                  </h2>
                  <span className="text-[13px] text-text-secondary">{SECTION_NOTE[section.id]}</span>
                </button>
                {isExpanded && rows(list)}
              </section>
            );
          })}
        </div>
      </div>
    </Page>
  );
}
