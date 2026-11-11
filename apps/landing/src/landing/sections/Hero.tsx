import clsx from 'clsx';
import { CalendarBlank, Sparkle } from '@phosphor-icons/react';
import { Wordmark } from '../components/Wordmark';
import { SplitLines } from '../components/SplitLines';
import { Cta } from '../components/Cta';
import { brand, heroContent } from '../content';

interface HeroProps {
  /** true khi intro bắt đầu nhấc màn che (trạng thái "loaded" của Lenis) */
  revealed: boolean;
}

/**
 * Hero bố cục theo trang chủ Lenis: wordmark phủ ngang ở trên, subtitle Panchang canh phải,
 * hàng dưới gồm vạch gợi ý cuộn + tagline + 2 CTA trượt lên (1850ms / 2050ms).
 */
export function Hero({ revealed }: HeroProps) {
  const rise = clsx(
    'dt:transition-[translate,opacity] dt:duration-[1850ms,2050ms] dt:ease-out-expo motion-reduce:transition-none',
    revealed ? 'dt:translate-y-0 dt:opacity-100' : 'dt:translate-y-full dt:opacity-50'
  );

  return (
    <section
      id="top"
      className="relative mb-[calc(160*var(--px))] flex h-svh flex-col justify-between pt-(--header-height) dt:mb-[calc(320*var(--px))] dt:h-screen"
    >
      <div className="layout-grid">
        <div className="col-span-full mt-[calc(30*var(--px))] text-pink dt:absolute dt:top-(--header-height) dt:left-(--safe) dt:w-(--layout-width)">
          <Wordmark text={brand.wordmark} visible={revealed} />
        </div>
        <SplitLines
          as="h2"
          variant="hero"
          align="end"
          visible={revealed}
          lines={heroContent.subtitle}
          className="type-h3 col-[2/-1] mt-[calc(16*var(--px))] mb-[calc(8*var(--px))] dt:relative dt:top-[calc(395*var(--px))] dt:col-[6/span_7] dt:mt-0 dt:mb-[calc(12*var(--px))]"
        />
      </div>

      <div className="layout-grid items-end gap-y-[calc(11*var(--px))] overflow-hidden pb-[calc(16*var(--px))] dt:pb-[calc(20*var(--px))]">
        <div className="relative col-[1/span_2] hidden before:absolute before:top-0 before:left-0 before:h-full before:w-[calc(2*var(--px))] before:origin-[50%_0] before:bg-pink before:[transform:scale(0)] before:animate-[scroll-hint_4s_infinite] dt:block">
          <SplitLines
            variant="hero"
            visible={revealed}
            lines={heroContent.scrollHint}
            className="pl-[calc(16*var(--px))] font-anton text-[length:calc(24*var(--px))] uppercase leading-none"
          />
        </div>

        <SplitLines
          as="h1"
          variant="hero"
          visible={revealed}
          lines={heroContent.tagline}
          className="type-p-s col-span-full dt:col-[3/span_3]"
        />

        <Cta
          href={heroContent.primaryCta.href}
          label={heroContent.primaryCta.label}
          icon={<CalendarBlank weight="bold" />}
          external
          className={clsx('col-span-full dt:col-[7/10]', rise)}
        />
        <Cta
          href={heroContent.secondaryCta.href}
          label={heroContent.secondaryCta.label}
          icon={<Sparkle weight="bold" />}
          className={clsx('col-span-full dt:col-[10/-1]', rise)}
        />
      </div>
    </section>
  );
}
