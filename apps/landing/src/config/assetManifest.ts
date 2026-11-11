/**
 * BONG BEAUTY LANDING — ASSET MANIFEST (DANH MỤC TÀI NGUYÊN TẬP TRUNG)
 * Quản lý toàn bộ hình ảnh, texture, mô hình 3D và trạng thái placeholder.
 */
export interface AssetEntry {
  id: string;
  name: string;
  path: string;
  type: "image" | "texture" | "model" | "video";
  status: "placeholder" | "ready" | "official";
  source: string;
  license: string;
  notes?: string;
}

export const assetManifest: Record<string, AssetEntry> = {
  heroBottleModel: {
    id: "heroBottleModel",
    name: "Luxury Polish Bottle / Organic Glass 3D",
    path: "/models/luxury_bottle.glb",
    type: "model",
    status: "placeholder",
    source: "Procedural geometry / Three.js native mesh",
    license: "CC0 / Royalty Free",
    notes: "Tạm thời dựng hình học hữu cơ với vật liệu thủy tinh PBR sang trọng"
  },
  goldFoilTexture: {
    id: "goldFoilTexture",
    name: "Brushed Gold Foil Texture",
    path: "/textures/gold_foil.webp",
    type: "texture",
    status: "placeholder",
    source: "Procedural Shader",
    license: "Open Source",
    notes: "Tạo ánh kim loại sang trọng phản chiếu ánh sáng môi trường"
  },
  salonAtmosphereThumb: {
    id: "salonAtmosphereThumb",
    name: "BongBeauty Luxury Salon Interior",
    path: "/images/salon_atmosphere.webp",
    type: "image",
    status: "placeholder",
    source: "Unsplash / CC0",
    license: "Unsplash License",
    notes: "Hình ảnh minh họa không gian salon cao cấp phong cách tối giản"
  }
};
