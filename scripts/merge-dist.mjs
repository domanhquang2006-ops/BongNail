/**
 * BONG BEAUTY & LANDING — MONOREPO DIST MERGER & SEO GENERATOR
 * Tự động hợp nhất bản build của Booking App và Landing Page vào thư mục dist duy nhất,
 * đồng thời sinh sitemap.xml và robots.txt tối ưu SEO cho domain bongnail.pages.dev.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "..");
const distDir = path.join(rootDir, "dist");
const landingDistDir = path.join(rootDir, "apps", "landing", "dist");

function copyDirRecursive(src, dest) {
  if (!fs.existsSync(src)) return;
  if (!fs.existsSync(dest)) fs.mkdirSync(dest, { recursive: true });

  const entries = fs.readdirSync(src, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

async function merge() {
  console.log("==> [Monorepo Merger] Bắt đầu hợp nhất bản build Landing và Booking...");

  if (!fs.existsSync(landingDistDir)) {
    console.warn("⚠️  Không tìm thấy apps/landing/dist. Bỏ qua hợp nhất Landing.");
    return;
  }

  // 1. Sao chép toàn bộ landing dist (index.html, assets, lookbook, media) đè vào dist chung
  copyDirRecursive(landingDistDir, distDir);
  console.log("✓ Đã đưa Landing Page vào vị trí trang chủ (root / index.html).");

  // 2. Đảm bảo _redirects và _headers của Cloudflare Pages tồn tại
  const publicRedirects = path.join(rootDir, "public", "_redirects");
  const distRedirects = path.join(distDir, "_redirects");
  if (fs.existsSync(publicRedirects) && !fs.existsSync(distRedirects)) {
    fs.copyFileSync(publicRedirects, distRedirects);
  }

  const publicHeaders = path.join(rootDir, "public", "_headers");
  const distHeaders = path.join(distDir, "_headers");
  if (fs.existsSync(publicHeaders) && !fs.existsSync(distHeaders)) {
    fs.copyFileSync(publicHeaders, distHeaders);
  }

  // 3. Tối ưu SEO: Sinh sitemap.xml tự động
  const siteUrl = "https://bongnail.pages.dev";
  const now = new Date().toISOString().split("T")[0];
  const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${siteUrl}/</loc>
    <lastmod>${now}</lastmod>
    <changefreq>daily</changefreq>
    <priority>1.0</priority>
  </url>
  <url>
    <loc>${siteUrl}/booking</loc>
    <lastmod>${now}</lastmod>
    <changefreq>daily</changefreq>
    <priority>0.9</priority>
  </url>
  <url>
    <loc>${siteUrl}/team</loc>
    <lastmod>${now}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.8</priority>
  </url>
  <url>
    <loc>${siteUrl}/explore</loc>
    <lastmod>${now}</lastmod>
    <changefreq>daily</changefreq>
    <priority>0.8</priority>
  </url>
  <url>
    <loc>${siteUrl}/lookbook/</loc>
    <lastmod>${now}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.85</priority>
  </url>
</urlset>
`;
  fs.writeFileSync(path.join(distDir, "sitemap.xml"), sitemapXml, "utf-8");
  console.log("✓ Đã sinh sitemap.xml tối ưu SEO.");

  // 4. Sinh robots.txt chuẩn
  const robotsTxt = `User-agent: *
Allow: /
Allow: /booking
Allow: /team
Allow: /explore
Allow: /lookbook/
Disallow: /admin/
Disallow: /staff/
Disallow: /me
Disallow: /chat

Sitemap: ${siteUrl}/sitemap.xml
`;
  fs.writeFileSync(path.join(distDir, "robots.txt"), robotsTxt, "utf-8");
  console.log("✓ Đã sinh robots.txt chuẩn.");

  console.log("🎉 Hợp nhất hoàn tất! Thư mục dist sẵn sàng deploy lên Cloudflare Pages.");
}

merge().catch((err) => {
  console.error("Lỗi khi hợp nhất dist:", err);
  process.exit(1);
});
