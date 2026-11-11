import type { ReactNode } from 'react';
import clsx from 'clsx';

interface CtaProps {
  label: string;
  /** Có href → thẻ <a>; không có → <button> (ví dụ nút "Load more") */
  href?: string;
  onClick?: () => void;
  /** Ô icon vuông bên trái; bỏ trống thì nút chỉ có nhãn (giống "Load more" của Lenis) */
  icon?: ReactNode;
  className?: string;
  external?: boolean;
}

/**
 * Nút CTA kiểu Lenis: nền hồng, hover thì lớp trắng quét từ dưới lên (scaleY + đổi origin),
 * nhãn cũ co lại biến mất, nhãn mới bung ra từ dưới.
 */
export function Cta({ label, href, onClick, icon, className, external = false }: CtaProps) {
  const classes = clsx(
    'type-cta group relative isolate flex min-h-[calc(48*var(--px))] cursor-pointer select-none items-center justify-between overflow-hidden rounded-[calc(12*var(--px))] text-center text-black',
    'before:absolute before:inset-0 before:bg-contrast',
    'after:absolute after:inset-0 after:z-0 after:origin-top after:scale-y-0 after:bg-secondary after:transition-transform after:duration-[600ms] after:ease-out-expo hover:after:origin-bottom hover:after:scale-y-100',
    className
  );

  const content = (
    <>
      {icon && (
        <span className="z-10 flex aspect-square w-[calc(48*var(--px))] rounded-[calc(12*var(--px))] border border-pink bg-primary p-[calc(12*var(--px))] text-secondary transition-[border-color] duration-[600ms] ease-out-expo group-hover:border-secondary [&_svg]:m-auto [&_svg]:size-[calc(24*var(--px))]">
          {icon}
        </span>
      )}
      <span className="relative z-10 grow self-stretch">
        <span className="relative flex h-full origin-bottom items-center justify-center px-[calc(24*var(--px))] transition-[scale,opacity] duration-[600ms] ease-out-expo group-hover:origin-top group-hover:scale-y-0 group-hover:opacity-0">
          {label}
        </span>
        <span
          aria-hidden="true"
          className="absolute top-0 left-0 flex h-full w-full origin-top scale-y-0 items-center justify-center px-[calc(24*var(--px))] opacity-0 transition-[scale,opacity] duration-[600ms,400ms] ease-out-expo group-hover:origin-bottom group-hover:scale-y-100 group-hover:opacity-100"
        >
          {label}
        </span>
      </span>
    </>
  );

  if (!href) {
    return (
      <button type="button" onClick={onClick} className={classes}>
        {content}
      </button>
    );
  }

  return (
    <a
      href={href}
      aria-label={label}
      onClick={onClick}
      target={external ? '_blank' : undefined}
      rel={external ? 'noopener noreferrer' : undefined}
      className={classes}
    >
      {content}
    </a>
  );
}
