'use client';

import { useEffect, useState, type RefObject } from 'react';
import type { OutlineItem } from '@/lib/markdown';

/**
 * Tracks which heading is currently at the top of a scroll container so the
 * sidebar outline can highlight the section being read.
 */
export function useActiveHeading(container: RefObject<HTMLElement | null>, outline: OutlineItem[], enabled = true) {
  const [activeId, setActiveId] = useState('');

  useEffect(() => {
    const node = container.current;
    if (!enabled || !node || !outline.length) {
      setActiveId('');
      return;
    }

    let frame = 0;
    const measure = () => {
      frame = 0;
      const top = node.getBoundingClientRect().top;
      let current = outline[0].id;
      for (const item of outline) {
        const element = node.querySelector<HTMLElement>(`[id="${CSS.escape(item.id)}"]`);
        if (!element) continue;
        if (element.getBoundingClientRect().top - top <= 96) current = item.id;
        else break;
      }
      setActiveId(current);
    };

    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };

    measure();
    node.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      if (frame) cancelAnimationFrame(frame);
      node.removeEventListener('scroll', onScroll);
    };
  }, [container, outline, enabled]);

  return activeId;
}
