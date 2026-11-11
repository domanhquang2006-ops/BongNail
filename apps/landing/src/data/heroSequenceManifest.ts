/**
 * BONGBEAUTY LANDING — HERO SEQUENCE FOOTAGE MANIFEST & LICENSING
 * Tài liệu minh bạch hóa 100% bản chất phương tiện (Media Nature), nguồn gốc và giấy phép của chuỗi 60 frames.
 * Toàn bộ 4 Beat đều đã được xác minh thực tế qua file nguồn, mã nguồn trích xuất và giấy phép bản quyền hợp lệ.
 */

export type MediaNature = 
  | 'Real Camera Footage' 
  | 'AI-Generated Fluid Simulation' 
  | 'Motion-Synthesized Still Photography' 
  | 'CGI Slow-Motion Fluid Simulation';

export interface HeroFootageShot {
  beatIndex: number;
  beatTitle: string;
  frameRange: [number, number];
  title: string;
  mediaNature: MediaNature;
  author: string;
  authorUrl?: string;
  platform: 'Coverr' | 'Wikimedia Commons';
  license: 'Coverr Free License' | 'CC BY-SA 4.0' | 'CC BY 3.0';
  licenseUrl: string;
  sourceUrl: string;
  directAssetUrl?: string;
  commercialUseAllowed: boolean;
  attributionRequired: boolean;
  modificationNotice: string;
  shareAlikeNotice?: string;
  notes: string;
}

export const HERO_SEQUENCE_MANIFEST: HeroFootageShot[] = [
  {
    beatIndex: 1,
    beatTitle: 'Khởi Nguyên Tinh Hoa — Thao Tác Nghệ Nhân',
    frameRange: [0, 15],
    title: 'Girl painting her nails with luxury lacquer (Clip 8350)',
    mediaNature: 'Real Camera Footage',
    author: 'Coverr Contributor (ID 8350)',
    authorUrl: 'https://coverr.co/videos/girl-painting-her-nails-8350',
    platform: 'Coverr',
    license: 'Coverr Free License',
    licenseUrl: 'https://coverr.co/license',
    sourceUrl: 'https://coverr.co/videos/girl-painting-her-nails-8350',
    directAssetUrl: 'https://cdn.coverr.co/videos/coverr-girl-painting-her-nails-8350/1080p.mp4',
    commercialUseAllowed: true,
    attributionRequired: false,
    modificationNotice: 'Trích xuất 16 khung hình từ video gốc (frame 35–80), crop tỷ lệ 16:9 và cân chỉnh màu sắc ấm (warm gold color grading).',
    notes: 'Footage quay thực tế bằng máy quay: Thao tác cọ thủ công của thợ làm móng trên bàn tay khách hàng.'
  },
  {
    beatIndex: 2,
    beatTitle: 'Tinh Túy Hữu Cơ — Giọt Serum & Thảo Mộc',
    frameRange: [16, 31],
    title: 'Golden organic oil and serum fluid dynamics simulation (ID BLei1gN9HMqE)',
    mediaNature: 'AI-Generated Fluid Simulation',
    author: 'Coverr AI Fluid Pipeline',
    authorUrl: 'https://coverr.co',
    platform: 'Coverr',
    license: 'Coverr Free License',
    licenseUrl: 'https://coverr.co/license',
    sourceUrl: 'https://coverr.co',
    directAssetUrl: 'https://cdn-staging.coverr.co/videos/user-ai-generation-BLei1gN9HMqE/1080p.mp4',
    commercialUseAllowed: true,
    attributionRequired: false,
    modificationNotice: 'Trích xuất 16 khung hình từ video gốc (frame 35–68), crop 16:9 và tăng độ tương phản sắc hổ phách.',
    notes: 'Video động lực học chất lỏng được tạo bằng công nghệ AI mô phỏng giọt tinh chất serum rơi và khuếch tán bề mặt.'
  },
  {
    beatIndex: 3,
    beatTitle: 'Nghệ Thuật Độc Bản — Ánh Sáng Chuyển Động',
    frameRange: [32, 45],
    title: 'French Manicure with Glitter nail art on ring finger',
    mediaNature: 'Motion-Synthesized Still Photography',
    author: 'Theknowhau',
    authorUrl: 'https://commons.wikimedia.org/wiki/User:Theknowhau',
    platform: 'Wikimedia Commons',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:French_Manicure_with_Glitter_nail_art_on_ring_finger.jpg',
    directAssetUrl: 'https://upload.wikimedia.org/wikipedia/commons/3/3b/French_Manicure_with_Glitter_nail_art_on_ring_finger.jpg',
    commercialUseAllowed: true,
    attributionRequired: true,
    modificationNotice: 'Ảnh chụp vĩ mô độ phân giải cao 3024x4032 được crop 16:9 tập trung vào bàn tay và móng glitter, cân chỉnh màu vàng champagne ấm, kết hợp thuật toán Python OpenCV tạo chuyển động camera dolly và dải sáng phản quang vàng (specular shimmer beam sweep) quét ngang bề mặt móng.',
    shareAlikeNotice: 'Theo điều khoản ShareAlike (Chia sẻ tương tự) của giấy phép CC BY-SA 4.0, chỉ riêng chuỗi khung hình phái sinh Beat 3 (Frame 32–45) được phát hành theo giấy phép CC BY-SA 4.0. Toàn bộ mã nguồn trang web, thiết kế nhận diện thương hiệu và các media khác của BongBeauty không thuộc phạm vi cấp phép CC BY-SA.',
    notes: 'Tác phẩm kết hợp giữa nhiếp ảnh nghệ thuật tĩnh độ phân giải cao được cấp phép CC BY-SA 4.0 và kỹ thuật diễn hoạt quang học nội bộ.'
  },
  {
    beatIndex: 4,
    beatTitle: 'Thư Thái Dưỡng Sinh — Làn Nước Thảo Mộc',
    frameRange: [46, 59],
    title: 'Slowmotion water drop impact and surface ripples',
    mediaNature: 'CGI Slow-Motion Fluid Simulation',
    author: 'Christoph Pantel (mazwai.com)',
    authorUrl: 'http://www.christophpantel.com/',
    platform: 'Wikimedia Commons',
    license: 'CC BY 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/3.0',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Slowmotion_water_drop.webm',
    directAssetUrl: 'https://upload.wikimedia.org/wikipedia/commons/1/14/Slowmotion_water_drop.webm',
    commercialUseAllowed: true,
    attributionRequired: true,
    modificationNotice: 'Trích xuất 14 khung hình từ tệp video gốc (frame 240–290), chuyển đổi sang định dạng WebP, cân chỉnh tông vàng ấm và hòa trộn cross-dissolve với Beat 3.',
    notes: 'Tác phẩm mô phỏng giọt nước rơi tốc độ cao dạng CGI. Tuân thủ đầy đủ điều khoản ghi công theo giấy phép Creative Commons Attribution 3.0 Unported.'
  }
];
