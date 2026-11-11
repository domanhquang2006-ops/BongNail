import { useEffect, useState } from 'react';
import clsx from 'clsx';
import { brand, navLinks } from '../content';

interface HeaderProps {
  /** Báo cho App khóa/mở cuộn khi menu mobile mở/đóng */
  onMenuToggle?: (open: boolean) => void;
  /** Tiền tố cho link neo "#..." — '' trên trang chủ, '/' trên trang khác (vd /lookbook/) */
  linkBase?: string;
}

const linkClass = 'type-cta link-underline col-span-1 leading-[113%] no-underline max-dt:hidden';

/**
 * Header kiểu Lenis: trong suốt, cao 56px trên lưới 12 cột, logo ở giữa,
 * phía sau là một lớp blur 10px + nền đen 50% được mask mờ dần xuống dưới.
 */
export function Header({ onMenuToggle, linkBase = '' }: HeaderProps) {
  const [open, setOpen] = useState(false);
  const resolve = (href: string) => (href.startsWith('#') ? `${linkBase}${href}` : href);

  const toggle = (next: boolean) => {
    setOpen(next);
    onMenuToggle?.(next);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        onMenuToggle?.(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onMenuToggle]);

  const external = (isExternal?: boolean) =>
    isExternal ? { target: '_blank', rel: 'noopener noreferrer' } : {};

  return (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 z-[9] h-(--header-height) bg-black/50 backdrop-blur-[10px] transition-colors duration-[600ms] ease-out-expo [mask-image:linear-gradient(to_top,transparent,#000)] in-data-[theme=light]:bg-secondary/50"
      />

      <header className="layout-grid fixed inset-x-0 top-0 z-[12] h-(--header-height) items-center text-secondary transition-colors duration-[600ms] ease-out-expo [view-transition-name:site-header] in-data-[theme=light]:text-primary">
        {navLinks.left.map((link) => (
          <a key={link.href} href={resolve(link.href)} className={clsx(linkClass, 'justify-self-start')}>
            {link.label}
          </a>
        ))}

        <div className="col-span-2 col-start-3 flex justify-center dt:col-span-3 dt:col-start-6">
          <a
            href={resolve('#top')}
            aria-label="BongBeauty — về đầu trang"
            className="flex aspect-square w-[calc(40*var(--px))] items-center justify-center rounded-[calc(4*var(--px))] bg-contrast font-anton text-[length:calc(26*var(--px))] leading-none text-black"
          >
            {brand.monogram}
          </a>
        </div>

        {navLinks.right.map((link, i) => (
          <a
            key={link.href}
            href={link.href}
            {...external(link.external)}
            className={clsx(linkClass, 'justify-self-end', i === 0 ? 'dt:-col-start-2' : 'dt:-col-start-1')}
          >
            {link.label}
          </a>
        ))}

        <button
          type="button"
          aria-label={open ? 'Đóng menu' : 'Mở menu'}
          aria-expanded={open}
          onClick={() => toggle(!open)}
          className="col-start-6 flex size-[calc(44*var(--px))] flex-col items-end justify-center gap-[calc(6*var(--px))] justify-self-end dt:hidden"
        >
          <span className={clsx('block h-[2px] w-[calc(24*var(--px))] bg-current transition-transform duration-300 ease-out-expo', open && 'translate-y-[calc(4*var(--px))] rotate-45')} />
          <span className={clsx('block h-[2px] w-[calc(24*var(--px))] bg-current transition-transform duration-300 ease-out-expo', open && '-translate-y-[calc(4*var(--px))] -rotate-45')} />
        </button>
      </header>

      <nav
        aria-hidden={!open}
        className={clsx(
          'fixed inset-0 z-[11] flex flex-col items-center justify-center gap-[calc(32*var(--px))] bg-primary transition-opacity duration-300 ease-out-expo dt:hidden',
          open ? 'opacity-100' : 'pointer-events-none opacity-0'
        )}
      >
        {[...navLinks.left, ...navLinks.right].map((link) => (
          <a
            key={link.href}
            href={resolve(link.href)}
            tabIndex={open ? 0 : -1}
            {...external('external' in link ? link.external : false)}
            onClick={() => toggle(false)}
            className="type-h2 text-secondary"
          >
            {link.label}
          </a>
        ))}
      </nav>
    </>
  );
}
