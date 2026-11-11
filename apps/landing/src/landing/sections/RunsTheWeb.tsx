import { useLayoutEffect, useRef } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitLines } from '../components/SplitLines';
import { MediaCard } from '../components/MediaCard';
import { servicesContent } from '../content';

gsap.registerPlugin(ScrollTrigger);

/**
 * Section "RUNS THE WEB" theo trang chủ Lenis:
 * - Tiêu đề và đoạn văn trôi ngược chiều nhau ±72px (parallax scrub).
 * - Desktop: runway cao đúng bằng chiều rộng track, khung sticky h-screen,
 *   track trượt ngang từ card đầu ở giữa màn hình tới card cuối ở giữa màn hình.
 * - Mobile: card xếp dọc, không pin.
 */
export function RunsTheWeb() {
  const titleRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const runwayRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const mm = gsap.matchMedia();

    mm.add('(min-width: 800px) and (prefers-reduced-motion: no-preference)', () => {
      const unit = () => window.innerWidth / 1440;

      gsap.fromTo(
        titleRef.current,
        { y: () => -72 * unit() },
        { y: () => 72 * unit(), ease: 'none', scrollTrigger: { trigger: titleRef.current, start: 'top bottom', end: 'bottom top', scrub: true, invalidateOnRefresh: true } }
      );
      gsap.fromTo(
        textRef.current,
        { y: () => 72 * unit() },
        { y: () => -72 * unit(), ease: 'none', scrollTrigger: { trigger: textRef.current, start: 'top bottom', end: 'bottom top', scrub: true, invalidateOnRefresh: true } }
      );
    });

    mm.add('(min-width: 800px)', () => {
      const runway = runwayRef.current;
      const track = trackRef.current;
      if (!runway || !track) return;

      // Runway cao bằng chiều rộng track (cách Lenis làm: 10 card → 6480px ở 1440)
      const sizeRunway = () => {
        runway.style.height = `${track.scrollWidth}px`;
      };
      sizeRunway();
      ScrollTrigger.addEventListener('refreshInit', sizeRunway);

      gsap.to(track, {
        x: () => -(track.scrollWidth - window.innerWidth),
        ease: 'none',
        scrollTrigger: { trigger: runway, start: 'top top', end: 'bottom bottom', scrub: true, invalidateOnRefresh: true }
      });

      return () => {
        ScrollTrigger.removeEventListener('refreshInit', sizeRunway);
        runway.style.height = '';
      };
    });

    return () => mm.revert();
  }, []);

  return (
    <section id="services" className="relative">
      <div className="layout-grid mb-[calc(160*var(--px))] dt:mb-[calc(240*var(--px))]">
        <div className="col-span-full mb-[calc(32*var(--px))] dt:col-[3/span_4] dt:mb-0 dt:py-[calc(24*var(--px))] dt:pl-[calc(32*var(--px))]">
          <div ref={titleRef}>
            <SplitLines as="h2" lines={servicesContent.heading} className="type-h2" />
          </div>
        </div>
        <div className="col-span-full dt:col-[7/span_4] dt:mt-[calc(256*var(--px))]">
          <div ref={textRef}>
            <p className="type-p">{servicesContent.intro}</p>
          </div>
        </div>
      </div>

      <div className="max-dt:mx-auto max-dt:w-(--layout-width) dt:mb-[calc(240*var(--px))]">
        <div ref={runwayRef} data-runway>
          <div className="flex overflow-hidden dt:sticky dt:top-0 dt:h-screen dt:items-center dt:pt-[calc(var(--safe)_+_var(--header-height))]">
            <div
              ref={trackRef}
              className="flex w-full flex-col gap-(--gap) will-change-transform dt:w-max dt:flex-row dt:gap-0 dt:[&>*]:shrink-0"
            >
              {servicesContent.cards.map((card) => (
                <MediaCard
                  key={card.id}
                  card={card}
                  className="dt:w-[calc(480*var(--px))] dt:first:ml-[calc(6*var(--column-width)_+_6*var(--gap)_+_var(--safe))] dt:last:mr-[calc(6*var(--column-width)_+_6*var(--gap)_+_var(--safe))] dt:not-last:mr-(--gap)"
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
