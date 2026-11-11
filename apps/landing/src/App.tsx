import React, { useCallback, useState } from "react";
import { useLenis } from "./landing/hooks/useLenis";
import { Intro } from "./landing/components/Intro";
import { Cursor } from "./landing/components/Cursor";
import { ScrollProgress } from "./landing/components/ScrollProgress";
import { Header } from "./landing/components/Header";
import { Hero } from "./landing/sections/Hero";
import { Why } from "./landing/sections/Why";
import { RunsTheWeb } from "./landing/sections/RunsTheWeb";
import { SoWeBuilt } from "./landing/sections/SoWeBuilt";
import { Features } from "./landing/sections/Features";
import { Footer } from "./landing/sections/Footer";
import { Background } from "./landing/components/Background";

export const App: React.FC = () => {
  const [revealed, setRevealed] = useState<boolean>(false);
  const lenisRef = useLenis();

  const handleReveal = useCallback(() => setRevealed(true), []);
  const handleIntroDone = useCallback(() => lenisRef.current?.start(), [lenisRef]);
  const handleMenuToggle = useCallback(
    (open: boolean) => (open ? lenisRef.current?.stop() : lenisRef.current?.start()),
    [lenisRef]
  );

  return (
    <div className="relative min-h-screen bg-black text-[#efefef] selection:bg-[#ff98a2] selection:text-black overflow-x-clip font-sans">
      {/* INTRO CURTAIN + CURSOR + SCROLL PROGRESS (Lenis-style) */}
      <Intro onReveal={handleReveal} onDone={handleIntroDone} />
      <Cursor />
      <ScrollProgress />

      {/* BACKGROUND — quầng hồng + three.js (sao + dải lụa gió) */}
      <Background />

      {/* HEADER — lưới 12 cột, logo giữa, nền blur mask */}
      <Header onMenuToggle={handleMenuToggle} />

      {/* MAIN BODY */}
      <main className="relative z-10">
        {/* HERO — bố cục & chuyển động theo trang chủ Lenis */}
        <Hero revealed={revealed} />

        {/* WHY — tiêu đề sticky + luận điểm (Lenis "Why smooth scroll?") */}
        <Why />

        {/* SERVICES — card cuộn ngang pin bằng GSAP (Lenis "Runs the web") */}
        <RunsTheWeb />

        {/* SO WE BUILT — zoom xuyên chữ + wipe sang nền sáng (Lenis) */}
        <SoWeBuilt />

        {/* HIGHLIGHTS — 7 glass card xếp chéo trên nền sáng (Lenis) */}
        <Features />
      </main>

      {/* FOOTER — full màn hình kiểu Lenis */}
      <Footer />
    </div>
  );
};

export default App;
