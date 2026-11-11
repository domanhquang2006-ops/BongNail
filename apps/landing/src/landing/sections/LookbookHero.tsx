import { ArrowLeft, CalendarBlank } from '@phosphor-icons/react';
import { Cta } from '../components/Cta';
import { lookbookContent } from '../content';

/**
 * Hero trang Lookbook theo /showcase của Lenis: cao tối thiểu 65vh, căn giữa,
 * H1 Anton 160px (mobile 60px) + H4 Panchang. Vị trí form email của Lenis (cột 5–8)
 * được thay bằng cặp CTA vì project không có backend nhận đăng ký.
 */
export function LookbookHero() {
  const [primary, secondary] = lookbookContent.ctas;

  return (
    <section className="mx-auto flex min-h-[65vh] w-(--layout-width) flex-col items-center justify-center gap-[calc(48*var(--px))] pt-[calc(64*var(--px)_+_var(--header-height))] pb-[calc(64*var(--px))] text-center text-secondary max-dt:mb-[calc(64*var(--px))] max-dt:justify-between">
      <div className="flex flex-col gap-[calc(12*var(--px))]">
        <h1 className="type-h1 max-dt:text-[length:calc(60*var(--px))]">{lookbookContent.title}</h1>
        <h2 className="type-h4 max-dt:text-[length:calc(16*var(--px))]">{lookbookContent.subtitle}</h2>
      </div>

      <div className="flex w-full flex-col gap-[calc(12*var(--px))] dt:w-[calc(6*var(--column-width)_+_5*var(--gap))]">
        <div className="grid gap-[calc(11*var(--px))] dt:grid-cols-2 dt:gap-(--gap)">
          <Cta href={primary.href} label={primary.label} icon={<CalendarBlank weight="bold" />} external={primary.external} />
          <Cta href={secondary.href} label={secondary.label} icon={<ArrowLeft weight="bold" />} />
        </div>
        <p className="font-roboto text-[length:calc(12*var(--px))] font-black tracking-wider opacity-70 max-dt:text-xs">{lookbookContent.note}</p>
      </div>
    </section>
  );
}
