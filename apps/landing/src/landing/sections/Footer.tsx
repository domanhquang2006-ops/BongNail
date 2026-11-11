import { CalendarBlank } from '@phosphor-icons/react';
import { Cta } from '../components/Cta';
import { footerContent } from '../content';

/**
 * Chữ Anton cỡ 128/816 chiều cao màn hình trên desktop (đúng .h1 trong footer Lenis),
 * nhưng không vượt layout-width / 8: dòng dài nhất ≈ 6.54em → chiếm ~82% bề ngang, chừa chỗ cho CTA góc dưới trái
 * (tránh vỡ bố cục trên màn hình cao & hẹp như iPad Pro dọc 1024×1366).
 */
const big =
  'font-anton uppercase leading-[0.95] text-[length:calc(56*var(--px))] dt:text-[length:min(calc(128*100/816*1vh),calc(var(--layout-width)/8))]';

/**
 * Footer kiểu lenis.dev: cao đúng 1 màn hình, nền trong suốt (thấy sao + dải lụa phía sau),
 * chữ lớn góc trên trái & góc dưới phải, CTA ở đáy trái, hàng link nhỏ gạch chân ở mép dưới.
 */
export function Footer() {
  return (
    <footer
      id="contact"
      className="relative z-10 flex h-svh flex-col justify-between pt-[calc(var(--safe)_+_var(--header-height))] pb-[calc(20*var(--px))] text-secondary dt:pt-[calc(60*var(--px))]"
    >
      <div className="layout-grid relative h-full pb-[calc(20*var(--px))] max-dt:flex max-dt:flex-col dt:pb-[calc(40*var(--px))]">
        <p className={`${big} col-span-full self-start max-dt:mb-auto`}>
          {footerContent.top}
          <br />
          <span className="text-contrast">{footerContent.topContrast}</span>
        </p>
        <p className={`${big} col-span-full self-end text-end`}>
          {footerContent.bottom[0]}
          <br />
          {footerContent.bottom[1]}
        </p>
        <Cta
          href={footerContent.cta.href}
          label={footerContent.cta.label}
          icon={<CalendarBlank weight="bold" />}
          external
          className="mt-(--gap) dt:absolute dt:bottom-[calc(40*var(--px))] dt:left-(--safe) dt:mt-0"
        />
      </div>

      <div className="mx-auto flex w-(--layout-width) max-dt:flex-col dt:items-baseline dt:justify-between">
        <div className="flex flex-wrap gap-x-[calc(32*var(--px))] gap-y-[calc(8*var(--px))] max-dt:justify-between">
          {footerContent.links.map((link) => (
            <a
              key={link.label}
              href={link.href}
              target={link.external ? '_blank' : undefined}
              rel={link.external ? 'noopener noreferrer' : undefined}
              className="type-p-xs link-underline"
            >
              {link.label}
            </a>
          ))}
        </div>
        <span className="type-p-xs max-dt:mt-[calc(12*var(--px))] max-dt:self-end">{footerContent.copyright}</span>
      </div>
    </footer>
  );
}
