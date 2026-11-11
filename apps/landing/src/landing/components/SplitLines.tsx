import { useState, type CSSProperties } from 'react';
import clsx from 'clsx';
import { useInView } from '../hooks/useInView';

interface SplitLinesProps {
  lines: string[];
  as?: 'span' | 'p' | 'h1' | 'h2' | 'h3';
  className?: string;
  /** Điều khiển từ ngoài (hero chờ intro). Bỏ trống → tự hiện khi cuộn tới. */
  visible?: boolean;
  /** hero: 2050ms, trễ 450ms · view: 1200ms, lệch 200ms mỗi dòng (đo từ lenis.dev) */
  variant?: 'hero' | 'view';
  align?: 'start' | 'end';
}

/**
 * Line mask reveal: mỗi dòng nằm trong khung overflow-hidden, chữ trượt từ translateY(100%) lên 0.
 * Khung được nới 0.2em cả trên lẫn dưới để không cắt dấu tiếng Việt (Ể, Ố ở trên; Ị, Ạ, Ộ ở dưới).
 */
export function SplitLines({ lines, as: Tag = 'span', className, visible, variant = 'view', align = 'start' }: SplitLinesProps) {
  const [el, setEl] = useState<HTMLElement | null>(null);
  const seen = useInView(el, visible === undefined);
  const show = visible ?? seen;

  const motion =
    variant === 'hero'
      ? 'group-data-visible:duration-[2050ms] group-data-visible:delay-[450ms]'
      : 'group-data-visible:duration-[1200ms] group-data-visible:delay-[calc(200ms*var(--i))]';

  return (
    <Tag ref={setEl} className={clsx('group block', className)} data-visible={show ? '' : undefined}>
      <span className="sr-only">{lines.join(' ')}</span>
      {lines.map((line, i) => (
        <span
          key={i}
          aria-hidden="true"
          className="-my-[0.2em] block overflow-hidden py-[0.2em]"
          style={{ '--i': i, textAlign: align } as CSSProperties}
        >
          <span
            className={clsx(
              'block translate-y-[calc(100%_+_0.25em)] group-data-visible:translate-y-0 group-data-visible:transition-transform group-data-visible:ease-out-expo motion-reduce:translate-y-0',
              motion
            )}
          >
            {line}
          </span>
        </span>
      ))}
    </Tag>
  );
}
