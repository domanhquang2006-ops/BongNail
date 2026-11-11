/**
 * BONGBEAUTY LANDING — 12 CHAPTERS REGISTRY
 * Kiến trúc Single-Page Storytelling: Quản lý danh mục 12 chương,
 * ánh xạ điểm cuộn (Scroll Anchor), bảng điều hướng và đồng bộ Camera R3F 3D.
 */

export interface ChapterDefinition {
  id: string;
  number: string;
  title: string;
  subtitle: string;
  tagline: string;
  theme: 'hero' | 'signature' | 'craft' | 'texture' | 'sensory' | 'botanical' | 'sanctuary' | 'wellness' | 'editorial' | 'curation' | 'rituals' | 'invitation';
  type: 'vertical' | 'horizontal-panel';
  panelIndex?: number;
  pinnedTrackId?: string;
  targetAnchor: string;
  mediaAssetId?: string;
  r3fTarget: {
    cameraPos: [number, number, number];
    bottlePos: [number, number, number];
    bottleRot: [number, number, number];
    lightIntensity: number;
  };
}

export const CHAPTERS_REGISTRY: ChapterDefinition[] = [
  {
    id: 'chapter-01',
    number: '01',
    title: 'Khởi Nguyên Tinh Hoa',
    subtitle: 'The Genesis of Beauty',
    tagline: 'Nơi nghệ thuật làm đẹp chạm tới bản nguyên thuần khiết',
    theme: 'hero',
    type: 'vertical',
    targetAnchor: '#chapter-01',
    mediaAssetId: 'salon-atmosphere',
    r3fTarget: {
      cameraPos: [0, 0, 5],
      bottlePos: [0, -0.2, 0],
      bottleRot: [0, 0, 0],
      lightIntensity: 2.2
    }
  },
  {
    id: 'chapter-02',
    number: '02',
    title: 'Điêu Khắc Móng Nghệ Thuật',
    subtitle: 'Haute Nail Artistry',
    tagline: 'Mỗi ngón tay là một tác phẩm điêu khắc vi mô độc bản',
    theme: 'signature',
    type: 'horizontal-panel',
    pinnedTrackId: 'scene01-horizontal-track',
    panelIndex: 0,
    targetAnchor: '#panel-01',
    mediaAssetId: 'nail-art-luxury',
    r3fTarget: {
      cameraPos: [1.2, 0.4, 4.2],
      bottlePos: [-1.2, 0, 0],
      bottleRot: [0.15, -0.6, 0.05],
      lightIntensity: 2.6
    }
  },
  {
    id: 'chapter-03',
    number: '03',
    title: 'Hòa Sắc Tinh Giản',
    subtitle: 'Chromatic Symphony',
    tagline: 'Sắc thái màu sắc tinh tế, phối hòa cùng cá tính riêng biệt',
    theme: 'craft',
    type: 'horizontal-panel',
    pinnedTrackId: 'scene01-horizontal-track',
    panelIndex: 1,
    targetAnchor: '#panel-02',
    mediaAssetId: 'skincare-botanical',
    r3fTarget: {
      cameraPos: [0, 0.2, 3.8],
      bottlePos: [0, 0.1, 0.2],
      bottleRot: [-0.1, 0.4, -0.1],
      lightIntensity: 3.0
    }
  },
  {
    id: 'chapter-04',
    number: '04',
    title: 'Thảo Mộc Dưỡng Sinh',
    subtitle: 'Herbal Head Spa Sanctuary',
    tagline: 'Liệu trình gội đầu thảo mộc cổ truyền đánh thức giác quan',
    theme: 'sensory',
    type: 'horizontal-panel',
    pinnedTrackId: 'scene01-horizontal-track',
    panelIndex: 2,
    targetAnchor: '#panel-03',
    mediaAssetId: 'spa-wellness',
    r3fTarget: {
      cameraPos: [-1.4, 0.3, 4.4],
      bottlePos: [1.3, -0.1, 0],
      bottleRot: [0.2, 0.8, -0.15],
      lightIntensity: 2.4
    }
  },
  {
    id: 'chapter-05',
    number: '05',
    title: 'Nghi Thức Chăm Sóc Móng',
    subtitle: 'Manicure & Pedicure Ritual',
    tagline: 'Chăm sóc móng chuyên sâu chuẩn nghệ nhân Nhật Bản 6 bước',
    theme: 'texture',
    type: 'vertical',
    targetAnchor: '#chapter-05',
    mediaAssetId: 'manicure-pedicure-ritual',
    r3fTarget: {
      cameraPos: [0, -0.2, 4.6],
      bottlePos: [1.1, -0.38, -0.4],
      bottleRot: [0.08, Math.PI * 0.5, 0],
      lightIntensity: 2.2
    }
  },
  {
    id: 'chapter-06',
    number: '06',
    title: 'Bộ Sưu Tập Signature',
    subtitle: 'Haute Nail Artistry Gallery',
    tagline: 'Tuyệt tác điêu khắc móng vi mô độc bản phối vàng và khoáng thạch',
    theme: 'signature',
    type: 'vertical',
    targetAnchor: '#chapter-06',
    mediaAssetId: 'nail-design-gallery',
    r3fTarget: {
      cameraPos: [0, 0, 4.8],
      bottlePos: [-1.15, -0.36, -0.5],
      bottleRot: [0.08, Math.PI * 0.8, 0],
      lightIntensity: 2.2
    }
  },
  {
    id: 'chapter-07',
    number: '07',
    title: 'Chất Liệu & Ánh Sáng',
    subtitle: 'Optics of Beauty & Textures',
    tagline: 'Bản giao hưởng quang học và độ bóng gương pha lê bền bỉ 4+ tuần',
    theme: 'editorial',
    type: 'vertical',
    targetAnchor: '#chapter-07',
    mediaAssetId: 'beauty-editorial-lighting',
    r3fTarget: {
      cameraPos: [0, 0, 4.6],
      bottlePos: [0.05, -0.32, 0.1],
      bottleRot: [0.08, Math.PI, 0],
      lightIntensity: 2.6
    }
  },
  {
    id: 'chapter-08',
    number: '08',
    title: 'Dưỡng Sinh Thân Tâm',
    subtitle: 'Herbal Head Spa Sanctuary',
    tagline: '14 vị thảo mộc thiên nhiên và bấm huyệt đả thông kinh lạc',
    theme: 'wellness',
    type: 'vertical',
    targetAnchor: '#chapter-08',
    mediaAssetId: 'wellness-head-spa',
    r3fTarget: {
      cameraPos: [0, 0, 4.8],
      bottlePos: [1.1, -0.40, -0.7],
      bottleRot: [0.08, Math.PI * 1.2, 0.1],
      lightIntensity: 2.0
    }
  },
  {
    id: 'chapter-09',
    number: '09',
    title: 'Thị Giác Thời Thượng',
    subtitle: 'Haute Editorial Aesthetic',
    tagline: 'Đón đầu xu hướng làm đẹp tối giản chuẩn phong cách châu Á',
    theme: 'editorial',
    type: 'vertical',
    targetAnchor: '#chapter-09',
    mediaAssetId: 'nail-art-luxury',
    r3fTarget: {
      cameraPos: [1.0, -0.2, 4.5],
      bottlePos: [-1.0, 0.2, 0],
      bottleRot: [-0.15, Math.PI * 1.5, -0.05],
      lightIntensity: 2.8
    }
  },
  {
    id: 'chapter-10',
    number: '10',
    title: 'Thực Đơn Tinh Tuyển',
    subtitle: 'Bespoke Beauty Curation',
    tagline: 'Tùy chỉnh dịch vụ theo thể trạng và chất tóc từng khách hàng',
    theme: 'curation',
    type: 'vertical',
    targetAnchor: '#chapter-10',
    mediaAssetId: 'nail-art-luxury',
    r3fTarget: {
      cameraPos: [0, 0, 4.2],
      bottlePos: [0, -0.1, 0.1],
      bottleRot: [0, Math.PI * 1.7, 0],
      lightIntensity: 2.6
    }
  },
  {
    id: 'chapter-11',
    number: '11',
    title: 'Nghi Thức Đón Tiếp',
    subtitle: 'The Art of Hospitality',
    tagline: 'Trà thảo mộc chào mừng, khăn ấm tinh dầu và sự tận tâm tuyệt đối',
    theme: 'rituals',
    type: 'vertical',
    targetAnchor: '#chapter-11',
    mediaAssetId: 'salon-atmosphere',
    r3fTarget: {
      cameraPos: [-0.5, 0.2, 4.4],
      bottlePos: [0.5, 0, 0],
      bottleRot: [0.1, Math.PI * 1.9, 0],
      lightIntensity: 2.5
    }
  },
  {
    id: 'chapter-12',
    number: '12',
    title: 'Lời Mời Trải Nghiệm',
    subtitle: 'The Radiant Invitation',
    tagline: 'Khoảnh khắc rạng rỡ và an yên nhất đang chờ đón bạn',
    theme: 'invitation',
    type: 'vertical',
    targetAnchor: '#chapter-12',
    mediaAssetId: 'salon-atmosphere',
    r3fTarget: {
      cameraPos: [0, 0, 4.8],
      bottlePos: [0, 0, 0],
      bottleRot: [0, Math.PI * 2, 0],
      lightIntensity: 3.2
    }
  }
];
