import { useMemo, useState, type CSSProperties } from 'react';
import { flushSync } from 'react-dom';
import { FilterBar, type FilterOption } from '../components/FilterBar';
import { MediaCard } from '../components/MediaCard';
import { Cta } from '../components/Cta';
import { lookbookCategoryLabels, lookbookContent } from '../content';
import { useReducedMotion } from '../../hooks/useReducedMotion';

const { items, pageSize } = lookbookContent;

/** Bỏ dấu tiếng Việt để tìm "nail dưỡng sinh" ≈ "nail duong sinh". */
const normalize = (value: string) =>
  value.normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();

const countBy = (key: 'category' | 'provider', label: (value: string) => string): FilterOption[] => {
  const counts = new Map<string, number>();
  for (const item of items) {
    const value = item[key];
    if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([value, count]) => ({ value, label: label(value), count }));
};

const categoryOptions = countBy('category', (value) => lookbookCategoryLabels[value] ?? value);
const providerOptions = countBy('provider', (value) => value);

const toggleIn = (list: string[], value: string) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);

/**
 * Grid Lookbook theo /showcase của Lenis:
 * - Lưới 12 cột: 2 card đầu span-6, 3 card kế span-4, còn lại span-3 (mobile: full).
 * - Mỗi lần lọc / tải thêm chạy qua View Transitions API: card cũ mờ đi 0.15s, card mới hiện 0.5s (keyframe card-fade).
 *   Trình duyệt không hỗ trợ hoặc người dùng giảm chuyển động → đổi ngay.
 */
export function LookbookGrid() {
  // input cập nhật ngay cho ô gõ; query (dùng để lọc) đi qua view transition — callback của
  // startViewTransition chạy bất đồng bộ, nếu điều khiển ô gõ bằng nó thì chữ sẽ hiện trễ.
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');
  const [categories, setCategories] = useState<string[]>([]);
  const [providers, setProviders] = useState<string[]>([]);
  const [limit, setLimit] = useState(pageSize);
  const reducedMotion = useReducedMotion();

  const transition = (update: () => void) => {
    if (reducedMotion || typeof document.startViewTransition !== 'function') {
      update();
      return;
    }
    document.startViewTransition(() => flushSync(update));
  };

  const filtered = useMemo(() => {
    const q = normalize(query.trim());
    return items.filter((item) => {
      if (categories.length && !categories.includes(item.category ?? '')) return false;
      if (providers.length && !providers.includes(item.provider ?? '')) return false;
      if (!q) return true;
      const haystack = normalize(`${item.title} ${item.meta} ${lookbookCategoryLabels[item.category ?? ''] ?? ''}`);
      return haystack.includes(q);
    });
  }, [query, categories, providers]);

  const visible = filtered.slice(0, limit);
  const allActive = !categories.length && !providers.length && !input;

  const clearAll = () => {
    setInput('');
    transition(() => {
      setQuery('');
      setCategories([]);
      setProviders([]);
      setLimit(pageSize);
    });
  };

  return (
    <section id="lookbook-grid" className="relative">
      <FilterBar
        query={input}
        onQuery={(value) => {
          setInput(value);
          transition(() => {
            setQuery(value);
            setLimit(pageSize);
          });
        }}
        searchPlaceholder={lookbookContent.searchPlaceholder}
        allLabel={lookbookContent.allLabel}
        total={items.length}
        allActive={allActive}
        onClearAll={clearAll}
        groups={[
          {
            label: lookbookContent.categoryLabel,
            options: categoryOptions,
            selected: categories,
            onToggle: (value) =>
              transition(() => {
                setCategories((list) => toggleIn(list, value));
                setLimit(pageSize);
              })
          },
          {
            label: lookbookContent.providerLabel,
            options: providerOptions,
            selected: providers,
            onToggle: (value) =>
              transition(() => {
                setProviders((list) => toggleIn(list, value));
                setLimit(pageSize);
              })
          }
        ]}
      />

      {visible.length > 0 ? (
        <div className="layout-grid min-h-svh content-start items-start gap-y-(--gap) [&>*]:col-span-full dt:[&>*]:col-span-3 dt:[&>*:nth-child(-n+2)]:col-span-6 dt:[&>*:nth-child(n+3):nth-child(-n+5)]:col-span-4">
          {visible.map((card) => (
            <MediaCard
              key={card.id}
              card={card}
              className="[view-transition-class:card-enter_card-exit]"
              style={{ viewTransitionName: `lb-${card.id}` } as CSSProperties}
            />
          ))}
        </div>
      ) : (
        <div className="layout-grid min-h-[50svh] content-center">
          <div className="col-span-full flex flex-col items-center gap-(--gap) text-center">
            <p className="type-h4">{lookbookContent.empty}</p>
            <button type="button" onClick={clearAll} className="type-p-s link-underline text-contrast">
              {lookbookContent.clear}
            </button>
          </div>
        </div>
      )}

      {visible.length < filtered.length && (
        <div className="layout-grid mt-(--gap) mb-[calc(80*var(--px))] dt:mb-[calc(160*var(--px))]">
          <Cta
            label={lookbookContent.loadMore}
            onClick={() => transition(() => setLimit((value) => value + pageSize))}
            className="col-span-full dt:col-span-2 dt:col-start-6"
          />
        </div>
      )}
    </section>
  );
}
