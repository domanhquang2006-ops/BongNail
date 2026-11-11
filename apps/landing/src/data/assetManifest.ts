/**
 * BONGBEAUTY LANDING — ASSET MANIFEST
 * Quản lý danh mục 24 media assets cao cấp (hình ảnh nghệ thuật), nguồn gốc, bản quyền và trạng thái tải.
 * Tuân thủ giấy phép Unsplash (Free Commercial Use).
 */

export interface MediaAsset {
  id: string;
  category: 'nail-art' | 'manicure' | 'editorial' | 'spa-wellness' | 'skincare' | 'salon-atmosphere' | 'macro-details';
  title: string;
  author: string;
  authorUrl: string;
  provider: 'Unsplash' | 'Pexels' | 'Pixabay' | 'Wikimedia Commons';
  license: string;
  sourceUrl: string;
  localPath: string;
  placeholderPath?: string;
  width: number;
  height: number;
  aspectRatio: string;
  alt: string;
  isPlaceholder: boolean;
}

export const ASSET_MANIFEST: Record<string, MediaAsset> = {
  'hero-editorial-still-life': {
    id: 'hero-editorial-still-life',
    category: 'nail-art',
    title: 'French Manicure with Glitter nail art on ring finger',
    author: 'Theknowhau',
    authorUrl: 'https://commons.wikimedia.org/wiki/User:Theknowhau',
    provider: 'Wikimedia Commons',
    license: 'CC BY-SA 4.0 (Creative Commons Attribution-ShareAlike 4.0)',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:French_Manicure_with_Glitter_nail_art_on_ring_finger.jpg',
    localPath: '/media/samples/hero-editorial-still-life.jpg',
    width: 3024,
    height: 4032,
    aspectRatio: '3:4',
    alt: 'Nghệ thuật đắp móng French Manicure phối glitter lấp lánh sang trọng (Tác giả: Theknowhau / Wikimedia Commons CC BY-SA 4.0)',
    isPlaceholder: false
  },
  'nail-art-luxury': {
    id: 'nail-art-luxury',
    category: 'nail-art',
    title: 'Minimalist Luxury Gel Nails with Gold Foil Accents',
    author: 'Giorgia Finazzi',
    authorUrl: 'https://unsplash.com/@giorgiafinazzi',
    provider: 'Unsplash',
    license: 'Unsplash License (Free Commercial Use)',
    sourceUrl: 'https://unsplash.com/photos/minimalist-luxury-nails-632345031435',
    localPath: '/media/samples/nail-art-luxury.jpg',
    width: 1200,
    height: 800,
    aspectRatio: '3:2',
    alt: 'Cận cảnh nghệ thuật làm móng đính vàng sang trọng tại BongBeauty',
    isPlaceholder: false
  },
  'spa-wellness': {
    id: 'spa-wellness',
    category: 'spa-wellness',
    title: 'Aromatherapy & Herbal Head Spa Ritual',
    author: 'Conscious Design',
    authorUrl: 'https://unsplash.com/@conscious_design',
    provider: 'Unsplash',
    license: 'Unsplash License (Free Commercial Use)',
    sourceUrl: 'https://unsplash.com/photos/herbal-spa-ritual-1540555700478',
    localPath: '/media/samples/spa-wellness.jpg',
    width: 1200,
    height: 800,
    aspectRatio: '3:2',
    alt: 'Liệu trình gội đầu dưỡng sinh thảo dược và thư giãn tại BongBeauty',
    isPlaceholder: false
  },
  'skincare-botanical': {
    id: 'skincare-botanical',
    category: 'skincare',
    title: 'Botanical Face Oil & Organic Beauty Textures',
    author: 'Sarah Chai',
    authorUrl: 'https://unsplash.com/@sarahchai',
    provider: 'Unsplash',
    license: 'Unsplash License (Free Commercial Use)',
    sourceUrl: 'https://unsplash.com/photos/botanical-skincare-serum-1620916566398',
    localPath: '/media/samples/skincare-botanical.jpg',
    width: 1200,
    height: 800,
    aspectRatio: '3:2',
    alt: 'Tinh dầu thảo dược thiên nhiên nuôi dưỡng làn da thuần khiết',
    isPlaceholder: false
  },
  'salon-atmosphere': {
    id: 'salon-atmosphere',
    category: 'salon-atmosphere',
    title: 'Bespoke Beauty Sanctuary Interior Design',
    author: 'Adam Winger',
    authorUrl: 'https://unsplash.com/@adamwinger',
    provider: 'Unsplash',
    license: 'Unsplash License (Free Commercial Use)',
    sourceUrl: 'https://unsplash.com/photos/luxury-salon-interior-1560066984',
    localPath: '/media/samples/salon-atmosphere.jpg',
    width: 1200,
    height: 800,
    aspectRatio: '3:2',
    alt: 'Không gian tĩnh lặng, ánh sáng vàng ấm và nội thất mộc tại BongBeauty',
    isPlaceholder: false
  },
  'manicure-pedicure-ritual': {
    id: 'manicure-pedicure-ritual',
    category: 'manicure',
    title: 'Artisan Manicure Ritual & Nail Care Precision',
    author: 'Sarah Chai',
    authorUrl: 'https://unsplash.com/@sarahchai',
    provider: 'Unsplash',
    license: 'Unsplash License (Free Commercial Use)',
    sourceUrl: 'https://unsplash.com/photos/photo-1519014816548-bf5fe059798b',
    localPath: '/media/samples/manicure-pedicure-ritual.jpg',
    width: 1200,
    height: 800,
    aspectRatio: '3:2',
    alt: 'Liệu trình chăm sóc và dưỡng móng thủ công tinh tế với dòng sơn hữu cơ',
    isPlaceholder: false
  },
  'nail-design-gallery': {
    id: 'nail-design-gallery',
    category: 'nail-art',
    title: 'Signature Haute Nail Design Gallery & Metallic Accents',
    author: 'Joanna Kosinska',
    authorUrl: 'https://unsplash.com/@joannakosinska',
    provider: 'Unsplash',
    license: 'Unsplash License (Free Commercial Use)',
    sourceUrl: 'https://unsplash.com/photos/photo-1522337360788-8b13dee7a37e',
    localPath: '/media/samples/nail-design-gallery.jpg',
    width: 1200,
    height: 800,
    aspectRatio: '3:2',
    alt: 'Bộ sưu tập mẫu móng nghệ thuật signature độc bản tại BongBeauty',
    isPlaceholder: false
  },
  'beauty-editorial-lighting': {
    id: 'beauty-editorial-lighting',
    category: 'editorial',
    title: 'Optics of Beauty: High-Gloss Luster & Amber Reflection',
    author: 'Mathilde Langevin',
    authorUrl: 'https://unsplash.com/@mathildelangevin',
    provider: 'Unsplash',
    license: 'Unsplash License (Free Commercial Use)',
    sourceUrl: 'https://unsplash.com/photos/photo-1570172619644-dfd03ed5d881',
    localPath: '/media/samples/beauty-editorial-lighting.jpg',
    width: 1200,
    height: 800,
    aspectRatio: '3:2',
    alt: 'Chất liệu tinh dầu bóng mượt và ánh sáng hổ phách ấm áp',
    isPlaceholder: false
  },
  'wellness-head-spa': {
    id: 'wellness-head-spa',
    category: 'spa-wellness',
    title: 'Herbal Head Spa & Meridian Tension Release Sanctuary',
    author: 'Conscious Design',
    authorUrl: 'https://unsplash.com/@conscious_design',
    provider: 'Unsplash',
    license: 'Unsplash License (Free Commercial Use)',
    sourceUrl: 'https://unsplash.com/photos/photo-1540555700478-4be289fbecef',
    localPath: '/media/samples/wellness-head-spa.jpg',
    width: 1200,
    height: 800,
    aspectRatio: '3:2',
    alt: 'Liệu trình gội đầu dưỡng sinh thảo mộc và thư giãn thân tâm',
    isPlaceholder: false
  },
  // ==========================================
  // CHAPTER 06 STACKED GALLERY
  // ==========================================
  'ch06-stack-01': {
    id: 'ch06-stack-01',
    category: 'nail-art',
    title: 'Minimalist Tortoise Gel Art',
    author: 'Giorgia Finazzi',
    authorUrl: 'https://unsplash.com/@giorgiafinazzi',
    provider: 'Unsplash',
    license: 'Unsplash License (Free Commercial Use)',
    sourceUrl: 'https://images.unsplash.com/photo-1632345031435-8727f6897d53',
    localPath: '/media/samples/ch06-stack-01.jpg',
    width: 1200,
    height: 800,
    aspectRatio: '3:2',
    alt: 'Nghệ thuật sơn móng đồi mồi bóng bẩy phối viền vàng',
    isPlaceholder: false
  },
  'ch06-stack-02': {
    id: 'ch06-stack-02',
    category: 'nail-art',
    title: 'Haute Golden Flake Nail Art',
    author: 'Giorgia Finazzi',
    authorUrl: 'https://unsplash.com/@giorgiafinazzi',
    provider: 'Unsplash',
    license: 'Unsplash License (Free Commercial Use)',
    sourceUrl: 'https://images.unsplash.com/photo-1604654894610-df63bc536371',
    localPath: '/media/samples/ch06-stack-02.jpg',
    width: 1200,
    height: 800,
    aspectRatio: '3:2',
    alt: 'Tác phẩm móng nghệ thuật đính vảy vàng champagne tinh xảo',
    isPlaceholder: false
  },
  'ch06-stack-03': {
    id: 'ch06-stack-03',
    category: 'nail-art',
    title: 'Modern Minimal Velvet Gel',
    author: 'Daiga Ellaby',
    authorUrl: 'https://unsplash.com/@daiga_ellaby',
    provider: 'Unsplash',
    license: 'Unsplash License (Free Commercial Use)',
    sourceUrl: 'https://images.unsplash.com/photo-1610992015732-2449b76344bc',
    localPath: '/media/samples/ch06-stack-03.jpg',
    width: 1200,
    height: 800,
    aspectRatio: '3:2',
    alt: 'Mẫu móng tối giản phong cách châu Á với bề mặt mịn như nhung',
    isPlaceholder: false
  },
  // ==========================================
  // CHAPTER 07 MACRO & LIGHTING
  // ==========================================
  'ch07-macro-optic': {
    id: 'ch07-macro-optic',
    category: 'macro-details',
    title: 'Macro Glass & Golden Luster',
    author: 'Curology',
    authorUrl: 'https://unsplash.com/@curology',
    provider: 'Unsplash',
    license: 'Unsplash License (Free Commercial Use)',
    sourceUrl: 'https://images.unsplash.com/photo-1598440947619-2c35fc9aa908',
    localPath: '/media/samples/ch07-macro-optic.jpg',
    width: 1200,
    height: 800,
    aspectRatio: '3:2',
    alt: 'Độ phản chiếu quang học trên chất liệu thủy tinh và tinh chất',
    isPlaceholder: false
  },
  'ch07-texture-drop': {
    id: 'ch07-texture-drop',
    category: 'macro-details',
    title: 'Organic Serum Droplet & Light Refraction',
    author: 'Content Pixie',
    authorUrl: 'https://unsplash.com/@contentpixie',
    provider: 'Unsplash',
    license: 'Unsplash License (Free Commercial Use)',
    sourceUrl: 'https://images.unsplash.com/photo-1556228720-195a672e8a03',
    localPath: '/media/samples/ch07-texture-drop.jpg',
    width: 1200,
    height: 800,
    aspectRatio: '3:2',
    alt: 'Giọt tinh dầu hữu cơ trong suốt khúc xạ ánh sáng ấm',
    isPlaceholder: false
  },
  // ==========================================
  // CHAPTER 08 WELLNESS & HEAD SPA
  // ==========================================
  'ch08-headspa-water': {
    id: 'ch08-headspa-water',
    category: 'spa-wellness',
    title: 'Herbal Head Spa Warm Water Cascade',
    author: 'Toa Heftiba',
    authorUrl: 'https://unsplash.com/@heftiba',
    provider: 'Unsplash',
    license: 'Unsplash License (Free Commercial Use)',
    sourceUrl: 'https://images.unsplash.com/photo-1507652313519-d4e9174996dd',
    localPath: '/media/samples/ch08-headspa-water.jpg',
    width: 1200,
    height: 800,
    aspectRatio: '3:2',
    alt: 'Làn nước ấm thảo mộc nhẹ nhàng trong liệu trình gội đầu dưỡng sinh',
    isPlaceholder: false
  },
  'ch08-herbal-lavender': {
    id: 'ch08-herbal-lavender',
    category: 'spa-wellness',
    title: 'Aromatherapy Lavender & Botanical Infusion',
    author: 'Chelsea Shapouri',
    authorUrl: 'https://unsplash.com/@chelseashapouri',
    provider: 'Unsplash',
    license: 'Unsplash License (Free Commercial Use)',
    sourceUrl: 'https://images.unsplash.com/photo-1515377905703-c4788e51af15',
    localPath: '/media/samples/ch08-herbal-lavender.jpg',
    width: 1200,
    height: 800,
    aspectRatio: '3:2',
    alt: 'Hương thơm thảo mộc tự nhiên xoa dịu giác quan và căng thẳng',
    isPlaceholder: false
  },
  // ==========================================
  // CHAPTER 09 BEAUTY LOOKBOOK
  // ==========================================
  'ch09-lookbook-01': {
    id: 'ch09-lookbook-01',
    category: 'editorial',
    title: 'High Fashion Nail Couture Lookbook',
    author: 'Kris Atomic',
    authorUrl: 'https://unsplash.com/@krisatomic',
    provider: 'Unsplash',
    license: 'Unsplash License (Free Commercial Use)',
    sourceUrl: 'https://images.unsplash.com/photo-1599940824399-b87987ceb72a',
    localPath: '/media/samples/ch09-lookbook-01.jpg',
    width: 1200,
    height: 800,
    aspectRatio: '3:2',
    alt: 'Bộ sưu tập visual nghệ thuật làm móng thời thượng phong cách editorial',
    isPlaceholder: false
  },
  'ch09-lookbook-02': {
    id: 'ch09-lookbook-02',
    category: 'editorial',
    title: 'Graceful Hands & Nude Gel Elegance',
    author: 'Sarah Chai',
    authorUrl: 'https://unsplash.com/@sarahchai',
    provider: 'Unsplash',
    license: 'Unsplash License (Free Commercial Use)',
    sourceUrl: 'https://images.unsplash.com/photo-1519014816548-bf5fe059798b',
    localPath: '/media/samples/ch09-lookbook-02.jpg',
    width: 1200,
    height: 800,
    aspectRatio: '3:2',
    alt: 'Đôi bàn tay thanh tú cùng sắc sơn móng nude thanh lịch tinh tế',
    isPlaceholder: false
  },
  'ch09-lookbook-03': {
    id: 'ch09-lookbook-03',
    category: 'editorial',
    title: 'Artisan Brushes & Chromatic Palette',
    author: 'Joanna Kosinska',
    authorUrl: 'https://unsplash.com/@joannakosinska',
    provider: 'Unsplash',
    license: 'Unsplash License (Free Commercial Use)',
    sourceUrl: 'https://images.unsplash.com/photo-1522337360788-8b13dee7a37e',
    localPath: '/media/samples/ch09-lookbook-03.jpg',
    width: 1200,
    height: 800,
    aspectRatio: '3:2',
    alt: 'Bảng màu vẽ móng và cọ lông nghệ nhân đính hạt ánh kim',
    isPlaceholder: false
  },
  // ==========================================
  // CHAPTER 10 SERVICE DISCOVERY
  // ==========================================
  'ch10-service-spa': {
    id: 'ch10-service-spa',
    category: 'spa-wellness',
    title: 'Therapeutic Head Spa & Tension Relief',
    author: 'Jared Rice',
    authorUrl: 'https://unsplash.com/@jareddrice',
    provider: 'Unsplash',
    license: 'Unsplash License (Free Commercial Use)',
    sourceUrl: 'https://images.unsplash.com/photo-1544161515-4ab6ce6db874',
    localPath: '/media/samples/ch10-service-spa.jpg',
    width: 1200,
    height: 800,
    aspectRatio: '3:2',
    alt: 'Trải nghiệm dịch vụ gội đầu dưỡng sinh thảo dược và massage cổ vai gáy',
    isPlaceholder: false
  },
  'ch10-service-nail': {
    id: 'ch10-service-nail',
    category: 'nail-art',
    title: 'Precision Artisan Manicure Care',
    author: 'Element5 Digital',
    authorUrl: 'https://unsplash.com/@element5digital',
    provider: 'Unsplash',
    license: 'Unsplash License (Free Commercial Use)',
    sourceUrl: 'https://images.unsplash.com/photo-1583001809873-a128495da465',
    localPath: '/media/samples/ch10-service-nail.jpg',
    width: 1200,
    height: 800,
    aspectRatio: '3:2',
    alt: 'Dụng cụ làm móng và quy trình sơn gel Hàn Quốc cao cấp',
    isPlaceholder: false
  },
  'ch10-service-skin': {
    id: 'ch10-service-skin',
    category: 'skincare',
    title: 'Bio-Light Collagen Radiant Skincare',
    author: 'Mathilde Langevin',
    authorUrl: 'https://unsplash.com/@mathildelangevin',
    provider: 'Unsplash',
    license: 'Unsplash License (Free Commercial Use)',
    sourceUrl: 'https://images.unsplash.com/photo-1570172619644-dfd03ed5d881',
    localPath: '/media/samples/ch10-service-skin.jpg',
    width: 1200,
    height: 800,
    aspectRatio: '3:2',
    alt: 'Dịch vụ chăm sóc da mặt chuyên sâu Bio-Light và thải độc than hoạt tính',
    isPlaceholder: false
  },
  // ==========================================
  // CHAPTER 11 ARTISTRY & HOSPITALITY
  // ==========================================
  'ch11-artistry-hands': {
    id: 'ch11-artistry-hands',
    category: 'editorial',
    title: 'Artisan Touch & Delicate Craftsmanship',
    author: 'Curology',
    authorUrl: 'https://unsplash.com/@curology',
    provider: 'Unsplash',
    license: 'Unsplash License (Free Commercial Use)',
    sourceUrl: 'https://images.unsplash.com/photo-1598440947619-2c35fc9aa908',
    localPath: '/media/samples/ch11-artistry-hands.jpg',
    width: 1200,
    height: 800,
    aspectRatio: '3:2',
    alt: 'Triết lý tôn vinh vẻ đẹp tự nhiên và sự tinh tế trong từng chi tiết',
    isPlaceholder: false
  },
  'ch11-hospitality-tea': {
    id: 'ch11-hospitality-tea',
    category: 'salon-atmosphere',
    title: 'Herbal Welcome Tea & Warm Towel Hospitality',
    author: 'Priscilla Du Preez',
    authorUrl: 'https://unsplash.com/@priscilladupreez',
    provider: 'Unsplash',
    license: 'Unsplash License (Free Commercial Use)',
    sourceUrl: 'https://images.unsplash.com/photo-1621607512214-68297480165e',
    localPath: '/media/samples/ch11-hospitality-tea.jpg',
    width: 1200,
    height: 800,
    aspectRatio: '3:2',
    alt: 'Nghi thức đón tiếp với trà thảo mộc thơm và khăn ấm tinh dầu',
    isPlaceholder: false
  }
};
