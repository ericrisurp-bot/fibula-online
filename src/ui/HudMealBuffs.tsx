import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

type HudMealBuffsProps = {
  items: ReactNode[];
};

export default function HudMealBuffs({ items }: HudMealBuffsProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [visibleCount, setVisibleCount] = useState(items.length);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const maxRows = Number.parseInt(getComputedStyle(container).getPropertyValue('--hud-meal-max-rows').trim(), 10) || 0;
      if (maxRows <= 0 || items.length < 2) {
        setVisibleCount(items.length);
        return;
      }
      const buffs = Array.from(container.querySelectorAll<HTMLElement>('.cooking-active-meal'));
      if (buffs.length < 2) {
        setVisibleCount(items.length);
        return;
      }
      const first = buffs[0].getBoundingClientRect();
      const second = buffs[1].getBoundingClientRect();
      const width = container.getBoundingClientRect().width;
      const style = getComputedStyle(container);
      const declaredGap = Number.parseFloat(style.columnGap || style.gap) || 0;
      const gap = Math.abs(first.top - second.top) < 1 ? Math.max(0, second.left - first.right) : declaredGap;
      const perRow = Math.max(1, Math.floor((width + gap + 0.01) / (first.width + gap)));
      const capacity = perRow * maxRows;
      const next = items.length > capacity ? Math.max(0, capacity - 1) : items.length;
      setVisibleCount(current => current === next ? current : next);
    };
    const schedule = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    setVisibleCount(current => current === items.length ? current : items.length);
    schedule();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
    observer?.observe(container);
    window.addEventListener('resize', schedule);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener('resize', schedule);
    };
  }, [items.length]);

  if (items.length === 0) return null;
  const overflow = Math.max(0, items.length - visibleCount);
  return (
    <div ref={containerRef} className="cooking-match-actions" aria-label="Refeições ativas"
      data-total-buffs={items.length} data-visible-buffs={visibleCount} data-overflow-count={overflow}>
      {items.slice(0, visibleCount)}
      {overflow > 0 && <div className="cooking-overflow-chip" aria-label={overflow + ' refeições adicionais'}>+{overflow}</div>}
    </div>
  );
}
