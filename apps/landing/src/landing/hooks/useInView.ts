import { useEffect, useState } from 'react';

/** Trả về true một lần khi phần tử đi vào viewport (giống cờ data-visible của Lenis). */
export function useInView(el: Element | null, enabled = true, rootMargin = '0px 0px -10% 0px') {
  const [inView, setInView] = useState(false);

  useEffect(() => {
    if (!enabled || !el) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [el, enabled, rootMargin]);

  return inView;
}
