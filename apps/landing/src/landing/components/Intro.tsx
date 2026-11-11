import { useEffect, useState } from 'react';
import clsx from 'clsx';
import { Wordmark } from './Wordmark';
import { brand } from '../content';

interface IntroProps {
  /** Gọi khi màn che bắt đầu nhấc (hero bắt đầu chạy chữ) */
  onReveal: () => void;
  /** Gọi khi màn che đã đi hết (mở khóa cuộn) */
  onDone: () => void;
}

type Phase = 'idle' | 'letters' | 'lift' | 'done';

const MIN_HOLD_MS = 1400; // Lenis đổi sang trạng thái "loaded" sau ~1.4s
const LIFT_MS = 3000; // delay 1500ms + duration 1500ms

/**
 * Màn intro kiểu Lenis (chỉ desktop): nền hồng, chữ đen trượt lên lệch 75ms từng ký tự,
 * rồi cả màn trượt lên -100% trong khi nội dung bên trong trượt ngược xuống (parallax).
 */
export function Intro({ onReveal, onDone }: IntroProps) {
  const [phase, setPhase] = useState<Phase>('idle');

  useEffect(() => {
    const skip =
      window.matchMedia('(max-width: 799px)').matches ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (skip) {
      // Đợi sang macrotask kế tiếp: effect của component con chạy TRƯỚC effect của App,
      // nên phải chờ useLenis tạo xong instance thì onDone() mới start() được.
      // Dùng setTimeout thay vì rAF vì rAF bị dừng khi tab đang ẩn.
      const timer = window.setTimeout(() => {
        onReveal();
        onDone();
        setPhase('done');
      }, 0);
      return () => clearTimeout(timer);
    }

    let doneTimer = 0;
    let cancelled = false;
    // 1 frame để trình duyệt vẽ trạng thái ẩn trước, transition chữ mới chạy
    const frame = requestAnimationFrame(() => setPhase('letters'));

    const minHold = new Promise((resolve) => setTimeout(resolve, MIN_HOLD_MS));
    Promise.all([document.fonts.ready, minHold]).then(() => {
      if (cancelled) return;
      setPhase('lift');
      onReveal();
      doneTimer = window.setTimeout(() => {
        setPhase('done');
        onDone();
      }, LIFT_MS);
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      clearTimeout(doneTimer);
    };
  }, [onReveal, onDone]);

  if (phase === 'done') return null;

  const lifted = phase === 'lift';

  return (
    <div
      aria-hidden="true"
      className={clsx(
        'fixed inset-0 z-[1000] overflow-hidden bg-pink text-black transition-transform delay-[1500ms] duration-[1500ms] ease-out-expo max-dt:hidden',
        lifted && '-translate-y-full'
      )}
    >
      <div
        className={clsx(
          'flex h-full flex-col justify-between px-[calc(32*var(--px))] py-[calc(30*var(--px))] transition-transform delay-[1500ms] duration-[1500ms] ease-out-expo',
          lifted && 'translate-y-[calc(850*100/var(--device-height)*1vh)]'
        )}
      >
        <Wordmark text={brand.wordmark} visible={phase !== 'idle'} />
        <div className="type-p-s flex justify-between">
          {brand.introFooter.map((line) => (
            <span key={line}>{line}</span>
          ))}
        </div>
      </div>
    </div>
  );
}
