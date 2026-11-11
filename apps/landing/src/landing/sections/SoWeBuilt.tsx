import { useLayoutEffect, useRef, type CSSProperties } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { soWeBuiltContent } from '../content';

gsap.registerPlugin(ScrollTrigger);

const clamp = gsap.utils.clamp(0, 1);

/**
 * Section "SO WE BUILT" theo trang chủ Lenis (1000vh desktop / 500vh mobile).
 * Tiến độ cuộn p được map ra 2 biến CSS, đúng công thức đo trên lenis.dev:
 *  --p1 = (p − 0.056) / 0.567 → cả khối phóng to ×4, chữ giữa phóng ×10 và hiện dần.
 *  --p2 = (p − 0.57) / 0.43   → lớp màu sáng quét ngang từ giữa ra (scaleX), dẫn sang nền sáng.
 */
export function SoWeBuilt() {
  const sectionRef = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const el = sectionRef.current;
    if (!el) return;

    const trigger = ScrollTrigger.create({
      trigger: el,
      start: 'top top',
      end: 'bottom bottom',
      onUpdate: ({ progress }) => {
        el.style.setProperty('--p1', String(clamp((progress - 0.056) / 0.567)));
        el.style.setProperty('--p2', String(clamp((progress - 0.57) / 0.43)));
      }
    });
    return () => trigger.kill();
  }, []);

  // Cỡ chữ theo chiều cao màn hình (như Lenis) nhưng không vượt layout-width / 6.3:
  // "CHUẨN MỰC MỚI" (text-nowrap) rộng ≈ 6.1em → luôn nằm trọn trong màn hình, kể cả máy cao/hẹp.
  const headline =
    'font-anton uppercase leading-none text-[length:min(calc(56*100/650*1vh),calc(var(--layout-width)/6.3))] dt:leading-[0.9] dt:text-[length:min(calc(128*100/816*1vh),calc(var(--layout-width)/6.3))]';

  return (
    <section
      ref={sectionRef}
      className="relative h-[500vh] text-secondary dt:h-[1000vh]"
      style={{ '--p1': 0, '--p2': 0 } as CSSProperties}
    >
      <div className="sticky top-0 h-svh w-full overflow-hidden px-(--safe) after:pointer-events-none after:absolute after:inset-y-0 after:left-1/2 after:w-full after:bg-current after:[transform:translateX(-50%)_scaleX(var(--p2))] dt:h-screen">
        <div className="flex h-full flex-col justify-between pt-[calc(var(--safe)_+_var(--header-height))] pb-[calc(20*var(--px))] [transform:scale(calc(1_+_var(--p1)*3))]">
          <h2 className={`${headline} translate-y-[calc(var(--p1)*-100%)]`}>
            {soWeBuiltContent.top}
            <br />
            <span className="text-contrast">{soWeBuiltContent.topContrast}</span>
          </h2>

          <p className="type-h3 absolute top-1/2 left-1/2 origin-[50.5%_calc(50%_-_var(--p1)*27%)] text-center opacity-[calc(var(--p1)*2)] [transform:translate(-54.2%,-50%)_scale(calc(var(--p1)*18.2))] dt:origin-[50.7%_calc(50%_-_var(--p1)*25%)] dt:[transform:translate(-50%,-50%)_scale(calc(var(--p1)*10))]">
            {soWeBuiltContent.center[0]}
            <br />
            {soWeBuiltContent.center[1]}
          </p>

          <h2 className={`${headline} text-end text-nowrap`}>{soWeBuiltContent.bottom}</h2>
        </div>
      </div>
    </section>
  );
}
