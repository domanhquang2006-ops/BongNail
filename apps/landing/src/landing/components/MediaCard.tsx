import { useEffect, useRef, useState, type CSSProperties } from 'react';
import clsx from 'clsx';
import { ArrowUpRight } from '@phosphor-icons/react';
import type { ShowcaseCard } from '../content';
import { useReducedMotion } from '../../hooks/useReducedMotion';

/**
 * Video lazy-play: chưa gán src (không tải byte nào) cho tới khi card cách viewport < 200px;
 * vào màn hình thì play(), ra khỏi màn hình thì pause() để không tốn CPU/băng thông.
 * Người dùng bật "giảm chuyển động" → chỉ hiện poster, không tự phát.
 */
function LazyVideo({ src, poster, label }: { src: string; poster: string; label: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const loadedRef = useRef(false);
  const [loaded, setLoaded] = useState(false);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    const video = videoRef.current;
    if (!video || reducedMotion) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) {
          video.pause();
        } else if (!loadedRef.current) {
          // Lần đầu: gắn src ở render kế tiếp, autoPlay sẽ tự phát khi đủ dữ liệu
          loadedRef.current = true;
          setLoaded(true);
        } else {
          video.play().catch(() => {
            /* trình duyệt chặn autoplay → giữ poster */
          });
        }
      },
      { rootMargin: '200px 0px' }
    );
    observer.observe(video);
    return () => observer.disconnect();
  }, [reducedMotion]);

  return (
    <video
      ref={videoRef}
      src={loaded ? src : undefined}
      poster={poster}
      autoPlay={loaded}
      muted
      loop
      playsInline
      preload="none"
      aria-label={label}
      className="absolute inset-0 block size-full object-cover"
    />
  );
}

interface MediaCardProps {
  card: ShowcaseCard;
  className?: string;
  style?: CSSProperties;
}

/**
 * Card media dùng chung (track dịch vụ ở trang chủ + grid Lookbook), theo card showcase của Lenis:
 * khung 4:3 bo 8px, hover phủ hồng 33% + hiện nút mũi tên tròn, tiêu đề chuyển hồng,
 * badge tùy chọn ở góc dưới trái (giống "FEATURED"), có thể dùng video thay ảnh.
 */
export function MediaCard({ card, className, style }: MediaCardProps) {
  const external = card.href.startsWith('http') ? { target: '_blank', rel: 'noopener noreferrer' } : {};

  return (
    <article className={clsx('group flex w-full flex-col', className)} style={style}>
      <a
        href={card.href}
        aria-label={card.title}
        {...external}
        className="relative overflow-hidden rounded-[calc(8*var(--px))] after:absolute after:inset-0 after:bg-contrast after:opacity-0 after:transition-opacity after:duration-[600ms] after:ease-out-expo group-hover:after:opacity-33"
      >
        <div className="relative aspect-[4/3] overflow-hidden">
          {card.video ? (
            <LazyVideo src={card.video} poster={card.image} label={card.alt} />
          ) : (
            <img src={card.image} alt={card.alt} loading="lazy" decoding="async" className="absolute inset-0 block size-full object-cover" />
          )}
        </div>
        {card.badge && (
          <span className="type-p-xs absolute bottom-[calc(16*var(--px))] left-[calc(16*var(--px))] z-1 rounded-[calc(4*var(--px))] bg-contrast px-[calc(8*var(--px))] py-[calc(4*var(--px))] font-normal text-primary">
            {card.badge}
          </span>
        )}
        <span className="absolute right-[calc(16*var(--px))] bottom-[calc(16*var(--px))] z-1 flex aspect-square w-[calc(32*var(--px))] items-center justify-center rounded-full bg-contrast text-primary opacity-0 transition-opacity duration-[600ms] ease-out-expo group-hover:opacity-100">
          <ArrowUpRight weight="bold" className="size-1/2" />
        </span>
      </a>
      <div className="flex flex-col items-start py-[calc(16*var(--px))]">
        <a
          href={card.href}
          {...external}
          className="type-p inline-block max-w-full overflow-hidden text-ellipsis whitespace-nowrap text-secondary transition-colors duration-[600ms] ease-out-expo group-hover:text-contrast"
        >
          {card.title}
        </a>
        {card.metaHref ? (
          <a
            href={card.metaHref}
            target="_blank"
            rel="noopener noreferrer"
            className="type-p text-[#8c8c8c] transition-colors duration-[600ms] ease-out-expo hover:text-contrast"
          >
            {card.meta}
          </a>
        ) : (
          <span className="type-p text-[#8c8c8c]">{card.meta}</span>
        )}
      </div>
    </article>
  );
}
