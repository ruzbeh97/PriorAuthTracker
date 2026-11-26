import { useLayoutEffect, useRef, type ReactNode } from 'react';

/**
 * A container for `@min-[…]` and `@max-[…]` classes that reads the same in every browser.
 *
 * When a page is zoomed, Safari measures a query container by its on-screen width unless the
 * container has an explicit pixel width. At 50% zoom a 2,800px container reads as 1,400px, so
 * the wide layouts never apply. This writes the room available onto the container in pixels.
 * In other browsers that is the width the container would have had anyway.
 *
 * The width goes straight onto the element before the browser paints. The classes inside still
 * choose the layout, and nothing re-renders.
 */
export default function QueryContainer({
  className,
  containerClassName = '',
  children,
}: {
  /** Classes for the outer frame, which takes its size from the page layout. */
  className: string;
  /** Extra classes for the container itself, which holds the content. */
  containerClassName?: string;
  children: ReactNode;
}) {
  const ruler = useRef<HTMLDivElement>(null);
  const container = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const source = ruler.current;
    const target = container.current;
    if (!source || !target) return;

    const apply = (width: number) => {
      // Rounded down so the container never overflows the frame by a fraction of a pixel.
      const next = width > 0 ? `${Math.floor(width)}px` : '';
      if (target.style.width !== next) target.style.width = next;
    };

    apply(parseFloat(getComputedStyle(source).width));
    const observer = new ResizeObserver((entries) => apply(entries[entries.length - 1].contentRect.width));
    observer.observe(source);
    return () => {
      observer.disconnect();
      target.style.width = '';
    };
  }, []);

  return (
    <div className={className}>
      {/* Its width is the room available. At zero height, the content can never resize it. */}
      <div ref={ruler} aria-hidden="true" className="h-0 w-full shrink-0" />
      <div ref={container} className={`@container ${containerClassName}`}>
        {children}
      </div>
    </div>
  );
}
