import { AgentHeader, Page, type HomeProps } from './parts';

export default function TodayHome({ items, onOpen, onOpenTable }: HomeProps) {
  return (
    <Page>
      <AgentHeader items={items} onOpenTable={onOpenTable} onOpenRecord={onOpen} />
      <div className="flex min-h-0 flex-1 items-center justify-center bg-[#fafafb] text-sm text-text-secondary">7.8 Today Chat</div>
    </Page>
  );
}
