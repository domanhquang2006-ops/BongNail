import { useCallback, useEffect } from 'react';
import { useLenis } from '../hooks/useLenis';
import { Cursor } from '../components/Cursor';
import { ScrollProgress } from '../components/ScrollProgress';
import { Background } from '../components/Background';
import { Header } from '../components/Header';
import { LookbookHero } from '../sections/LookbookHero';
import { LookbookGrid } from '../sections/LookbookGrid';
import { Footer } from '../sections/Footer';
import { lookbookContent } from '../content';

/** Dữ liệu có cấu trúc cho máy tìm kiếm, giống JSON-LD CollectionPage + ItemList trên /showcase của Lenis. */
const jsonLd = {
  '@context': 'https://schema.org',
  '@type': 'CollectionPage',
  name: 'Lookbook — BongBeauty',
  description: 'Tuyển tập mẫu nail art, spa dưỡng sinh, chăm sóc da và không gian salon tại BongBeauty.',
  mainEntity: {
    '@type': 'ItemList',
    numberOfItems: lookbookContent.items.length,
    itemListElement: lookbookContent.items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.title,
      url: item.href
    }))
  }
};

/**
 * Trang /lookbook/ (entry: src/lookbook.tsx). Dùng chung engine Lenis, header, footer và nền sao với trang chủ;
 * không có intro, không có dải lụa — giống quan hệ giữa trang chủ và /showcase của lenis.dev.
 */
export function LookbookPage() {
  const lenisRef = useLenis();

  // useLenis khởi tạo ở trạng thái stop() chờ intro; trang này không có intro nên mở cuộn ngay.
  useEffect(() => {
    lenisRef.current?.start();
  }, [lenisRef]);

  const handleMenuToggle = useCallback(
    (open: boolean) => (open ? lenisRef.current?.stop() : lenisRef.current?.start()),
    [lenisRef]
  );

  return (
    <div className="relative min-h-screen overflow-x-clip bg-black text-secondary selection:bg-[#ff98a2] selection:text-black">
      <Cursor />
      <ScrollProgress />
      <Background showRibbons={false} />
      <Header linkBase="/" onMenuToggle={handleMenuToggle} />

      <main className="relative z-10">
        <LookbookHero />
        <LookbookGrid />
      </main>

      <Footer />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
    </div>
  );
}
