import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import clsx from 'clsx';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitLines } from '../components/SplitLines';
import { featuresContent, type FeatureCard, type RichText } from '../content';

gsap.registerPlugin(ScrollTrigger);

const COUNT = featuresContent.cards.length;

/**
 * Section nền sáng sau lớp wipe (Lenis "Lenis brings the heat"):
 * - Đoạn dẫn chữ lớn (p-l 64px).
 * - Runway 1600vh, khung sticky; 7 card kính mờ xếp chéo, card thứ i hiện khi progress > i/7
 *   (opacity + trượt từ translate(100%,100%) về 0, 1200ms ease-out-expo).
 * - Khi section chiếm màn hình, <html data-theme="light"> → header đổi sang chữ tối.
 */
export function Features() {
  const sectionRef = useRef<HTMLElement>(null);
  const runwayRef = useRef<HTMLDivElement>(null);
  const [visibleCount, setVisibleCount] = useState(0);

  useLayoutEffect(() => {
    const section = sectionRef.current;
    const runway = runwayRef.current;
    if (!section || !runway) return;

    const theme = ScrollTrigger.create({
      trigger: section,
      start: 'top top',
      end: 'bottom top',
      onToggle: ({ isActive }) => {
        document.documentElement.dataset.theme = isActive ? 'light' : 'dark';
      }
    });

    const stack = ScrollTrigger.create({
      trigger: runway,
      start: 'top top',
      end: 'bottom bottom',
      onUpdate: ({ progress }) => {
        // card i hiện khi progress > i / count
        setVisibleCount(Math.min(COUNT, Math.ceil(progress * COUNT - 1e-6)));
      }
    });

    return () => {
      theme.kill();
      stack.kill();
      delete document.documentElement.dataset.theme;
    };
  }, []);

  return (
    <section
      ref={sectionRef}
      id="highlights"
      className="relative bg-secondary pb-[calc(160*var(--px))] text-primary dt:pt-[calc(40*var(--px))] dt:pb-[calc(320*var(--px))]"
    >
      <div className="mx-auto mb-[calc(160*var(--px))] w-(--layout-width) pt-[calc(80*var(--px))] dt:mb-[calc(440*var(--px))] dt:pt-[calc(120*var(--px))]">
        <p className="type-p-l">
          <Rich text={featuresContent.lead} />
        </p>
        <p className="type-p mt-[calc(48*var(--px))] dt:mt-[calc(64*var(--px))]">
          <Rich text={featuresContent.sub} />
        </p>
      </div>

      <div ref={runwayRef} className="h-[1600vh] dt:min-h-[calc(1310*var(--px))]">
        <div className="sticky top-0 h-screen overflow-hidden p-(--safe) pt-[calc(var(--safe)_+_var(--header-height))]">
          <aside className="pb-(--safe) text-end dt:absolute dt:right-(--safe) dt:p-0">
            <SplitLines as="p" align="end" lines={featuresContent.heading} className="type-h3 [&>span:last-child]:text-grey" />
          </aside>

          <div className="relative" style={{ '--count': COUNT } as CSSProperties}>
            {featuresContent.cards.map((card, i) => (
              <div
                key={card.title}
                style={{ '--i': i } as CSSProperties}
                className={clsx(
                  'absolute transition-[opacity,translate] duration-[1200ms] ease-out-expo will-change-transform',
                  '[--card:calc(440*var(--px))] [--d:calc(100vh_-_var(--header-height))]',
                  'max-dt:top-[calc(((100svh_-_var(--header-height)_-_var(--card)_-_var(--safe))/(var(--count)_-_1))*var(--i))]',
                  'dt:top-[calc(((var(--d)_-_var(--card)_-_2*var(--safe))/(var(--count)_-_1))*var(--i))]',
                  'dt:left-[calc(((100vw_-_var(--card)_-_2*var(--safe))/(var(--count)_-_1))*var(--i))]',
                  i < visibleCount ? 'translate-0 opacity-100' : 'translate-full opacity-0'
                )}
              >
                <Card card={card} index={i} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function Card({ card, index }: { card: FeatureCard; index: number }) {
  const body = (
    <div
      className={clsx(
        'flex aspect-square w-[calc(343*var(--px))] flex-col justify-between border border-solid border-current p-[calc(24*var(--px))] text-primary backdrop-blur-[5px] dt:w-[calc(4*var(--column-width)_+_3*var(--gap))]',
        card.href &&
          'cursor-pointer transition-[translate,border-color] duration-[400ms] ease-out-expo hover:-translate-y-[calc(8*var(--px))] hover:border-contrast'
      )}
      style={{ backgroundColor: 'rgba(239, 239, 239, 0.8)' }}
    >
      <p className="type-h2 text-contrast">{String(index + 1).padStart(2, '0')}</p>
      <div>
        <p className="type-h4">{card.title}</p>
        <p className="type-p mt-[calc(12*var(--px))] text-[#555]">{card.note}</p>
      </div>
    </div>
  );

  if (!card.href) return body;
  return (
    <a href={card.href} target="_blank" rel="noopener noreferrer" style={{ display: 'contents' }}>
      {body}
    </a>
  );
}

function Rich({ text }: { text: RichText }) {
  return (
    <>
      {text.map((part, i) =>
        typeof part === 'string' ? (
          part
        ) : (
          <a key={i} href={part.href} target="_blank" rel="noopener noreferrer" className="font-semibold text-contrast">
            {part.text}
          </a>
        )
      )}
    </>
  );
}
