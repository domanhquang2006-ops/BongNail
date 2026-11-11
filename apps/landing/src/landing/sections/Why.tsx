import { SplitLines } from '../components/SplitLines';
import { whyContent } from '../content';

/**
 * Section "WHY" theo trang chủ Lenis: tiêu đề Anton dính (sticky) ở 33% chiều cao màn hình,
 * cột phải là chuỗi luận điểm cách nhau 400px để tiêu đề "đứng yên" trong lúc nội dung trôi qua.
 */
export function Why() {
  return (
    <section id="section-why" className="relative mb-[calc(160*var(--px))] dt:mb-[calc(640*var(--px))]">
      <div className="layout-grid">
        <SplitLines
          as="h2"
          lines={whyContent.heading}
          className="type-h2 col-span-full dt:sticky dt:top-[33%] dt:col-[3/span_4] dt:self-start dt:px-[calc(32*var(--px))] dt:py-[calc(24*var(--px))]"
        />

        <aside className="col-span-full mt-[calc(48*var(--px))] flex flex-col gap-[calc(120*var(--px))] dt:col-[7/-1] dt:mt-[calc(256*var(--px))] dt:gap-[calc(400*var(--px))] dt:[&>*]:w-[calc(4*var(--column-width)_+_3*var(--gap))]">
          <div>
            <p className="type-p">{whyContent.intro}</p>
          </div>
          {whyContent.items.map((item) => (
            <div key={item.title}>
              <h3 className="type-h4 mb-[calc(16*var(--px))] text-contrast dt:mb-[calc(24*var(--px))]">{item.title}</h3>
              <p className="type-p">{item.body}</p>
            </div>
          ))}
        </aside>
      </div>
    </section>
  );
}
