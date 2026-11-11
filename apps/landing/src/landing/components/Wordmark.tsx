import clsx from 'clsx';

interface WordmarkProps {
  text: string;
  visible: boolean;
  className?: string;
  /** Độ lệch giữa các ký tự — intro của Lenis dùng 75ms */
  staggerMs?: number;
}

/**
 * Logo chữ phủ kín chiều ngang layout. Anton: "BONGBEAUTY" rộng ≈ 4.64em,
 * nên font-size = layout-width / 4.7 để vừa khít, phần dư chia đều bằng justify-between.
 */
export function Wordmark({ text, visible, className, staggerMs = 75 }: WordmarkProps) {
  return (
    <span
      role="img"
      aria-label={text}
      className={clsx(
        'flex w-full justify-between font-anton text-[length:calc(var(--layout-width)/4.7)] uppercase leading-[0.9]',
        className
      )}
    >
      {[...text].map((char, i) => (
        <span key={i} aria-hidden="true" className="block overflow-hidden pt-[0.06em]">
          <span
            className={clsx(
              'block transition-transform duration-[1500ms] ease-out-expo motion-reduce:transition-none',
              visible ? 'translate-y-0' : 'translate-y-[110%]'
            )}
            style={{ transitionDelay: `${i * staggerMs}ms` }}
          >
            {char}
          </span>
        </span>
      ))}
    </span>
  );
}
