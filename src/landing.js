/**
 * BONG BEAUTY — AUTHENTIC LENIS.DEV CONTROLLER
 * Precision Mechanics:
 * - Native Lenis Smooth Scroll Engine v1.3
 * - Ambient Interactive WebGL/Canvas Layer
 * - Sticky Narrative Word-by-Word Scrubbing (500vh)
 * - Seamless i18n Language Integration
 */

import Lenis from "lenis";
import { initI18n, setLocale, getLocale, translatePage } from "./locales/i18n.js";

let lenis = null;

document.addEventListener("DOMContentLoaded", () => {
  initI18n();
  initLenis();
  initCanvas();
  initStickyNarrative();
  initLanguageSwitcher();

  // Kích hoạt animation Reveal cho Hero Title sau khi DOM mount
  requestAnimationFrame(() => {
    document.body.classList.add("loaded");
  });
});

/**
 * 1. MASTER LENIS SMOOTH SCROLL INSTANCE
 */
function initLenis() {
  lenis = new Lenis({
    lerp: 0.08,           // Tỷ lệ quán tính chuẩn xác của Studio Freight
    duration: 1.2,
    smoothWheel: true,
    touchMultiplier: 1.5
  });

  function raf(time) {
    lenis.raf(time);
    requestAnimationFrame(raf);
  }
  requestAnimationFrame(raf);

  // Điều hướng mượt khi nhấp các nút data-scroll-to
  document.querySelectorAll("[data-scroll-to]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      const targetId = btn.getAttribute("data-scroll-to");
      const targetEl = document.getElementById(targetId);
      if (targetEl && lenis) {
        lenis.scrollTo(targetEl, { offset: -60, duration: 1.4 });
      }
    });
  });
}

/**
 * 2. AMBIENT PARTICLES CANVAS (TƯƠNG TÁC CHUỘT & TRÔI THEO CUỘN)
 */
function initCanvas() {
  const canvas = document.getElementById("ambient-canvas");
  if (!canvas) return;

  const ctx = canvas.getContext("2d");
  let width = (canvas.width = window.innerWidth);
  let height = (canvas.height = window.innerHeight);

  window.addEventListener("resize", () => {
    width = canvas.width = window.innerWidth;
    height = canvas.height = window.innerHeight;
  });

  const particles = [];
  const count = Math.min(50, Math.floor(width / 28));

  for (let i = 0; i < count; i++) {
    particles.push({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.3,
      vy: (Math.random() - 0.5) * 0.3,
      size: Math.random() * 2 + 0.8,
      alpha: Math.random() * 0.4 + 0.15
    });
  }

  let mouseX = width / 2;
  let mouseY = height / 2;
  let scrollOffset = 0;

  window.addEventListener("pointermove", (e) => {
    mouseX = e.clientX;
    mouseY = e.clientY;
  });

  if (lenis) {
    lenis.on("scroll", ({ scroll }) => {
      scrollOffset = scroll * 0.12;
    });
  }

  function render() {
    ctx.clearRect(0, 0, width, height);

    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      p.x += p.vx;
      p.y += p.vy;

      if (p.x < 0) p.x = width;
      if (p.x > width) p.x = 0;
      if (p.y < 0) p.y = height;
      if (p.y > height) p.y = 0;

      const dx = mouseX - p.x;
      const dy = mouseY - ((p.y + scrollOffset) % height);
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < 140) {
        p.x += (dx / dist) * 0.25;
        p.y += (dy / dist) * 0.25;
      }

      ctx.beginPath();
      ctx.arc(p.x, (p.y + scrollOffset) % height, p.size, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, 152, 162, ${p.alpha})`;
      ctx.fill();
    }

    for (let i = 0; i < particles.length; i++) {
      for (let j = i + 1; j < particles.length; j++) {
        const p1 = particles[i];
        const p2 = particles[j];
        const dx = p1.x - p2.x;
        const dy = p1.y - p2.y;
        const dist = Math.sqrt(dx * dx + dy * dy);

        if (dist < 100) {
          ctx.beginPath();
          ctx.moveTo(p1.x, (p1.y + scrollOffset) % height);
          ctx.lineTo(p2.x, (p2.y + scrollOffset) % height);
          ctx.strokeStyle = `rgba(255, 152, 162, ${(1 - dist / 100) * 0.1})`;
          ctx.lineWidth = 0.7;
          ctx.stroke();
        }
      }
    }

    requestAnimationFrame(render);
  }
  render();
}

/**
 * 3. STICKY NARRATIVE WORD-BY-WORD SCRUB (500VH)
 * Tái hiện chính xác cơ chế cuộn từng chữ của lenis.dev
 */
function initStickyNarrative() {
  const runway = document.getElementById("sticky-runway");
  if (!runway) return;

  const lines = [
    document.getElementById("word-1"),
    document.getElementById("word-2"),
    document.getElementById("word-3"),
    document.getElementById("word-4")
  ].filter(Boolean);

  const subSpec = document.getElementById("narrative-sub");

  const onScroll = () => {
    const rect = runway.getBoundingClientRect();
    const totalDist = rect.height - window.innerHeight;
    if (totalDist <= 0) return;

    // Tiến trình từ 0.0 đến 1.0
    const progress = Math.max(0, Math.min(1, -rect.top / totalDist));

    // Phân bổ 4 mốc sáng theo tiến trình cuộn
    lines.forEach((line, index) => {
      const stepStart = index * 0.23;
      const stepEnd = stepStart + 0.25;

      if (progress >= stepStart && progress <= stepEnd) {
        line.classList.remove("faded");
        const scaleVal = 1.0 + (progress - stepStart) * 0.3;
        line.style.transform = `scale(${scaleVal.toFixed(3)})`;
      } else if (progress > stepEnd) {
        line.classList.remove("faded");
        line.style.transform = "scale(1.0)";
      } else {
        line.classList.add("faded");
        line.style.transform = "scale(0.96)";
      }
    });

    if (subSpec) {
      if (progress > 0.6) {
        subSpec.style.opacity = "1";
      } else {
        subSpec.style.opacity = "0.3";
      }
    }
  };

  if (lenis) {
    lenis.on("scroll", onScroll);
  } else {
    window.addEventListener("scroll", onScroll, { passive: true });
  }
}

/**
 * 4. LANGUAGE SWITCHER INTEGRATION
 */
function initLanguageSwitcher() {
  const langButtons = document.querySelectorAll("[data-action='change-lang']");
  const currentLang = getLocale();

  updateActiveLangButton(currentLang);
  translatePage(document.body);

  langButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const newLang = btn.getAttribute("data-lang");
      if (newLang) {
        setLocale(newLang);
        updateActiveLangButton(newLang);
        translatePage(document.body);
      }
    });
  });

  window.addEventListener("languageChanged", (e) => {
    updateActiveLangButton(e.detail.language);
    translatePage(document.body);
  });
}

function updateActiveLangButton(lang) {
  document.querySelectorAll("[data-action='change-lang']").forEach((btn) => {
    if (btn.getAttribute("data-lang") === lang) {
      btn.classList.add("active");
    } else {
      btn.classList.remove("active");
    }
  });
}
