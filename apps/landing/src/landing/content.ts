import { bookingConfig } from '../config/booking.config';
import { ASSET_MANIFEST } from '../data/assetManifest';

/**
 * Nội dung landing tách khỏi phần chuyển động.
 * Câu chữ lấy lại từ bản App.tsx cũ; Panchang chỉ dùng cho chữ tiếng Anh (chưa xác minh hỗ trợ dấu tiếng Việt).
 */

export const brand = {
  wordmark: 'BONGBEAUTY',
  monogram: 'B',
  introFooter: ['Hà Nội • Việt Nam', 'Est. 2026']
};

export const navLinks = {
  left: [
    { label: 'Lookbook', href: '/lookbook/' },
    { label: 'Dịch vụ', href: '#services' },
    { label: 'Vì sao', href: '#section-why' },
    { label: 'Liên hệ', href: '#contact' }
  ],
  right: [
    { label: 'Quản trị', href: bookingConfig.adminUrl, external: false },
    { label: 'Đặt lịch', href: bookingConfig.bookingUrl, external: false }
  ]
};

export const heroContent = {
  subtitle: ['Nail artistry', '& wellness'],
  scrollHint: ['Cuộn', 'để khám phá'],
  tagline: ['Trị liệu dưỡng sinh & nail đương đại', 'Hà Nội • Việt Nam • Est. 2026'],
  primaryCta: { label: 'Đặt lịch', href: bookingConfig.bookingUrl },
  secondaryCta: { label: 'Dịch vụ', href: '#services' }
};

/* ---------- Phase B: WHY ---------- */

// Tiêu đề Anton cột 3–6 (~373px ở 1440): "BONGBEAUTY?" rộng 493px nên tách 2 dòng.
export const whyContent = {
  heading: ['Vì sao', 'chọn', 'Bong', 'Beauty?'],
  // MOCK COPY — tóm tắt từ 4 mục bên dưới, thay bằng câu chính thức của salon
  intro:
    'Tiêu chuẩn phục vụ đẳng cấp: từ thảo dược nấu tươi trong ngày, sơn gel nhập khẩu chính hãng, đến lịch hẹn được giữ chỗ theo thời gian thực.',
  // Nhãn h4 giữ tiếng Anh: Panchang không có glyph tiếng Việt (đã đo: "Ư" rơi về font dự phòng).
  items: [
    {
      title: 'Herbal formula',
      body: 'Canh thuốc dưỡng sinh độc quyền. Toàn bộ thảo dược được nấu tươi trong ngày từ bồ kết, sả, chanh, vỏ bưởi và hà thủ ô đỏ, giúp nuôi dưỡng nang tóc chắc khỏe và kích thích mọc tóc tự nhiên.'
    },
    {
      title: 'Korean nail design',
      body: 'Sơn gel & đính đá cao cấp. Nhập khẩu chính hãng 100% dòng sơn gel hữu cơ Hàn Quốc, không chứa hóa chất độc hại, cam kết không ố vàng móng và giữ độ bóng gương hoàn hảo.'
    },
    {
      title: 'Bio-light therapy',
      body: 'Công nghệ chăm sóc da đa tầng. Sử dụng ánh sáng sinh học quang phổ hẹp kết hợp điện di ion âm, đẩy sâu dưỡng chất collagen vào hạ bì mà không gây xâm lấn hay bong tróc.'
    },
    {
      title: 'Real-time scheduling',
      body: 'Động cơ đặt lịch thông minh. Tính toán khung giờ trống thời gian thực theo ca làm và kỹ năng thợ. Khách đặt xong là được giữ chỗ chắc chắn, đến là làm ngay không phải chờ đợi.'
    }
  ]
};

/* ---------- Phase B: RUNS THE WEB → dịch vụ + lookbook ---------- */

export interface ShowcaseCard {
  id: string;
  title: string;
  image: string;
  alt: string;
  href: string;
  /** Dòng phụ: giá dịch vụ, hoặc ghi công tác giả ảnh (bắt buộc với ảnh có license) */
  meta: string;
  metaHref?: string;
  /** Nhãn góc dưới trái (giống "FEATURED" của Lenis) */
  badge?: string;
  /** Video thay cho ảnh (ảnh vẫn dùng làm poster) */
  video?: string;
  /** Dữ liệu lọc cho Lookbook */
  category?: string;
  provider?: string;
}

const asset = (id: string) => ASSET_MANIFEST[id];

/* Video Mixkit (Stock Video Free License: dùng thương mại, không bắt buộc ghi nguồn) — public/media/videos */
const MIXKIT_VIDEO = (id: number) => `/media/videos/mixkit-${id}-720.mp4`;

// Video gắn cho ảnh dịch vụ (ảnh gốc vẫn làm poster trước khi video tải)
const SERVICE_VIDEOS: Record<string, string> = {
  'ch10-service-spa': MIXKIT_VIDEO(52149),
  'ch10-service-nail': MIXKIT_VIDEO(13083),
  'ch10-service-skin': MIXKIT_VIDEO(52156)
};

const service = (id: string, assetId: string, title: string, meta: string): ShowcaseCard => ({
  id,
  title,
  image: asset(assetId).localPath,
  alt: asset(assetId).alt,
  href: bookingConfig.bookingUrl,
  meta,
  video: SERVICE_VIDEOS[assetId]
});

const lookbook = (assetId: string): ShowcaseCard => ({
  id: assetId,
  title: asset(assetId).title,
  image: asset(assetId).localPath,
  alt: asset(assetId).alt,
  href: asset(assetId).sourceUrl,
  meta: `Ảnh: ${asset(assetId).author} / ${asset(assetId).provider}`,
  metaHref: asset(assetId).authorUrl
});

export const servicesContent = {
  // Tiêu đề Anton cột 3–6 có padding trái 32px (~405px): "TIÊU BIỂU" rộng 320px.
  heading: ['Dịch vụ', 'tiêu biểu'],
  // MOCK COPY — thay bằng mô tả chính thức của salon
  intro:
    'Ba liệu trình chủ lực: gội đầu dưỡng sinh cổ truyền, sơn gel Hàn Quốc độc bản và trẻ hóa da Bio-Light. Đặt lịch trực tuyến, giữ chỗ theo thời gian thực.',
  cards: [
    service('svc-headspa', 'ch10-service-spa', 'Gội đầu dưỡng sinh cổ truyền', '250.000 ₫ • 60 phút'),
    service('svc-nail', 'ch10-service-nail', 'Sơn gel Hàn Quốc độc bản', '320.000 ₫ • 75 phút'),
    service('svc-skin', 'ch10-service-skin', 'Trẻ hóa da mặt Bio-Light', '450.000 ₫ • 90 phút'),
    lookbook('nail-design-gallery'),
    lookbook('ch06-stack-01'),
    lookbook('ch06-stack-02'),
    lookbook('ch09-lookbook-01'),
    lookbook('ch09-lookbook-02'),
    lookbook('ch08-herbal-lavender'),
    lookbook('ch11-hospitality-tea')
  ] satisfies ShowcaseCard[]
};

/* ---------- Phase C: SO WE BUILT ---------- */

// Câu chữ lấy từ sticky runway cũ ("SO WE REDEFINED BEAUTY CARE" / "CHUẨN MỰC MỚI...").
export const soWeBuiltContent = {
  top: 'So we redefined',
  topContrast: 'beauty care',
  // Panchang → chỉ tiếng Anh
  center: ['Welcome to', 'BongBeauty'],
  bottom: 'Chuẩn mực mới'
};

/* ---------- Phase C: FEATURES (7 glass card) ---------- */

export type RichText = Array<string | { text: string; href: string }>;

export interface FeatureCard {
  title: string;
  note: string;
  href?: string;
}

export const featuresContent = {
  // MOCK COPY — ghép từ mô tả cũ của landing, thay bằng câu chính thức của salon
  lead: [
    'BongBeauty là không gian trị liệu dưỡng sinh và nghệ thuật nail đương đại, vận hành bằng ',
    { text: 'hệ thống đặt lịch thời gian thực', href: bookingConfig.bookingUrl },
    '. Khách đặt xong là được giữ chỗ chắc chắn.'
  ] satisfies RichText,
  sub: [
    'Là khách hàng? ',
    { text: 'Đặt lịch ngay', href: bookingConfig.bookingUrl },
    ' — Quản lý salon? ',
    { text: 'Vào hệ thống quản trị', href: bookingConfig.adminUrl },
    '.'
  ] satisfies RichText,
  // Panchang → chỉ tiếng Anh
  heading: ['BongBeauty brings', 'the glow'],
  cards: [
    { title: 'Real-time scheduling', note: 'Tính khung giờ trống theo ca làm và kỹ năng thợ.' },
    { title: 'No overlapping', note: 'Đổi lịch chống trùng giờ, đến là làm ngay.' },
    { title: 'Open daily 09–20', note: 'Mở cửa 09:00 – 20:00 tất cả các ngày.' },
    { title: 'Korean gel formula', note: 'Sơn gel hữu cơ nhập khẩu, bền màu 4 tuần.' },
    { title: 'Herbal wellness', note: 'Canh thuốc thảo dược nấu tươi mỗi ngày.' },
    { title: 'Customer booking app', note: 'Chọn dịch vụ, kỹ thuật viên và tự hủy lịch.', href: bookingConfig.bookingUrl },
    { title: 'Salon management portal', note: 'Tổng quan chỉ số, ca làm và cấu hình salon.', href: bookingConfig.adminUrl }
  ] satisfies FeatureCard[]
};

/* ---------- Phase D: FOOTER ---------- */

// Thông tin lấy từ footer cũ (địa chỉ, hotline, giờ mở cửa, link quản trị).
export const footerContent = {
  top: 'BongBeauty',
  topContrast: 'mở cửa mỗi ngày',
  // Dòng 2 giữ ngắn để không đè lên CTA ở góc dưới trái (đo: "SỐ 88 PHỐ VỌNG, HÀ NỘI" rộng 1261px)
  bottom: ['09:00 – 20:00', 'Phố Vọng, Hà Nội'],
  cta: { label: 'Đặt lịch hẹn', href: bookingConfig.bookingUrl },
  links: [
    { label: 'Đặt lịch hẹn', href: bookingConfig.bookingUrl, external: true },
    { label: 'Bảng điều khiển', href: bookingConfig.adminUrl, external: true },
    { label: 'Quản lý lịch hẹn', href: `${bookingConfig.adminUrl}/appointments.html`, external: true },
    { label: 'Đội ngũ chuyên viên', href: `${bookingConfig.adminUrl}/staff.html`, external: true },
    { label: 'Hotline 0988 123 456', href: 'tel:0988123456', external: false }
  ],
  copyright: '© 2026 BongBeauty'
};

/* ---------- Phase E: LOOKBOOK (trang /lookbook/, kiểu /showcase của Lenis) ---------- */

export const lookbookCategoryLabels: Record<string, string> = {
  'nail-art': 'Nail art',
  editorial: 'Editorial',
  'spa-wellness': 'Spa & dưỡng sinh',
  skincare: 'Chăm sóc da',
  'salon-atmosphere': 'Không gian salon',
  'macro-details': 'Cận cảnh chất liệu',
  manicure: 'Chăm sóc móng'
};

// Ảnh đang dùng cho 3 thẻ dịch vụ → đưa lên đầu grid (2 ô span-6 + 1 ô span-4) với badge "Dịch vụ"
const LOOKBOOK_FEATURED = ['ch10-service-nail', 'ch10-service-spa', 'ch10-service-skin'];

const lookbookItems: ShowcaseCard[] = Object.values(ASSET_MANIFEST)
  .map((a) => ({
    id: a.id,
    title: a.title,
    image: a.localPath,
    alt: a.alt,
    href: a.sourceUrl,
    meta: `Ảnh: ${a.author} / ${a.provider}`,
    metaHref: a.authorUrl,
    badge: LOOKBOOK_FEATURED.includes(a.id) ? 'Dịch vụ' : undefined,
    video: SERVICE_VIDEOS[a.id],
    category: a.category,
    provider: a.provider
  }))
  .sort((x, y) => Number(Boolean(y.badge)) - Number(Boolean(x.badge)));

// 3 video Mixkit bổ sung cho Lookbook (poster = thumbnail chính thức của Mixkit)
const mixkitClip = (id: number, title: string, alt: string, slug: string, category: string): ShowcaseCard => ({
  id: `mixkit-${id}`,
  title,
  image: `/media/videos/mixkit-${id}-poster.jpg`,
  alt,
  href: `https://mixkit.co/free-stock-video/${slug}-${id}/`,
  meta: 'Video: Mixkit',
  metaHref: `https://mixkit.co/free-stock-video/${slug}-${id}/`,
  video: MIXKIT_VIDEO(id),
  category,
  provider: 'Mixkit'
});

const lookbookVideos: ShowcaseCard[] = [
  mixkitClip(13087, 'Applying manicure sparkles', 'Đính kim tuyến lên móng sau khi sơn gel', 'applying-manicure-sparkles', 'nail-art'),
  mixkitClip(15804, "Closeup of manicurist filing woman's nails", 'Cận cảnh kỹ thuật viên dũa form móng', 'closeup-of-manicurist-filing-womans-nails', 'manicure'),
  mixkitClip(15835, 'Manicurist giving hand massage', 'Massage tay thư giãn sau khi làm móng', 'top-view-of-manicurist-giving-hand-massage', 'manicure')
];

export const lookbookContent = {
  title: 'Lookbook',
  // Panchang → chỉ tiếng Anh
  subtitle: 'explore our nail & spa artistry.',
  // Thay cho form email của Lenis (project không có backend nhận đăng ký)
  ctas: [
    { label: 'Đặt lịch theo mẫu', href: bookingConfig.bookingUrl, external: false },
    { label: 'Về trang chủ', href: '/', external: false }
  ],
  note: 'Chọn mẫu bạn thích rồi đặt lịch — giữ chỗ theo thời gian thực.',
  searchPlaceholder: 'Tìm kiếm',
  allLabel: 'Tất cả',
  categoryLabel: 'Danh mục',
  providerLabel: 'Nguồn',
  loadMore: 'Xem thêm',
  empty: 'Không có mẫu phù hợp.',
  clear: 'Xóa bộ lọc',
  pageSize: 16,
  // 3 ảnh dịch vụ (badge) đứng đầu, tiếp theo 3 video, rồi tới phần còn lại của bộ ảnh
  items: [...lookbookItems.slice(0, 3), ...lookbookVideos, ...lookbookItems.slice(3)]
};
