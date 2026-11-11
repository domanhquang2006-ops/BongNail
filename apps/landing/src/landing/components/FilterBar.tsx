import { useEffect, useId, useRef, useState } from 'react';
import clsx from 'clsx';
import { MagnifyingGlass } from '@phosphor-icons/react';

export interface FilterOption {
  value: string;
  label: string;
  count: number;
}

interface FilterGroup {
  label: string;
  options: FilterOption[];
  selected: string[];
  onToggle: (value: string) => void;
}

interface FilterBarProps {
  query: string;
  onQuery: (value: string) => void;
  searchPlaceholder: string;
  allLabel: string;
  total: number;
  allActive: boolean;
  onClearAll: () => void;
  groups: FilterGroup[];
}

/** Pill bo tròn 32px, viền #8c8c8c, nền đen 50% + blur — đo từ thanh lọc /showcase của Lenis. */
const pill =
  'flex h-[calc(32*var(--px))] items-center justify-center gap-[calc(8*var(--px))] rounded-[calc(32*var(--px))] border border-[#8c8c8c] bg-black/50 px-[calc(14*var(--px))] font-roboto font-normal text-nowrap backdrop-blur-[10px] transition-[background-color,color,border-color] duration-300 ease-out-expo hover:border-secondary';
const pillActive = 'border-contrast! bg-contrast! text-primary';
const badge =
  'flex aspect-square size-[calc(18*var(--px))] shrink-0 items-center justify-center rounded-full text-[length:calc(8*var(--px))] max-dt:size-[18px] max-dt:text-[8px]';

/**
 * Thanh lọc dính dưới header (desktop): ô tìm kiếm cột 1–2, các pill canh phải từ cột 4.
 */
export function FilterBar({ query, onQuery, searchPlaceholder, allLabel, total, allActive, onClearAll, groups }: FilterBarProps) {
  return (
    <div
      id="filters"
      className="layout-grid relative mb-(--gap) gap-y-(--gap) pt-[calc(8*var(--px))] dt:sticky dt:top-(--header-height) dt:z-10"
    >
      <label className="relative col-[1/-1] w-full font-roboto text-[length:16px] text-secondary dt:col-[1/3] dt:text-[length:calc(14*var(--px))]">
        <span className="sr-only">{searchPlaceholder}</span>
        <input
          type="search"
          value={query}
          onChange={(event) => onQuery(event.target.value)}
          placeholder={searchPlaceholder}
          className="h-[calc(32*var(--px))] w-full rounded-[calc(32*var(--px))] border border-[#8c8c8c] bg-black/50 px-[calc(16*var(--px))] pr-[calc(36*var(--px))] text-inherit outline-none backdrop-blur-[10px] transition-colors duration-300 ease-out-expo placeholder:text-inherit placeholder:opacity-50 focus:border-secondary max-dt:h-[40px] max-dt:rounded-[40px]"
        />
        <MagnifyingGlass aria-hidden="true" className="pointer-events-none absolute top-1/2 right-[calc(14*var(--px))] size-[calc(14*var(--px))] -translate-y-1/2 opacity-70 max-dt:size-4" />
      </label>

      <div className="col-[1/-1] flex flex-wrap justify-start gap-[calc(8*var(--px))] text-[length:14px] text-secondary dt:col-[4/-1] dt:justify-end dt:text-[length:calc(12*var(--px))] max-dt:gap-2">
        <button type="button" onClick={onClearAll} aria-pressed={allActive} className={clsx(pill, allActive && pillActive, 'max-dt:h-9')}>
          <span>{allLabel}</span>
          <span className={clsx(badge, allActive ? 'bg-primary text-secondary' : 'bg-contrast text-primary')}>{total}</span>
        </button>
        {groups.map((group) => (
          <FilterDropdown key={group.label} {...group} />
        ))}
      </div>
    </div>
  );
}

/** Popover lọc nhiều lựa chọn: ô tìm trong danh sách + checkbox + số lượng. Đóng bằng Esc hoặc bấm ra ngoài. */
function FilterDropdown({ label, options, selected, onToggle }: FilterGroup) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const shown = options.filter((option) => option.label.toLowerCase().includes(search.trim().toLowerCase()));
  const active = selected.length > 0;

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className={clsx(pill, active && pillActive, 'max-dt:h-9')}
      >
        <span>{label}</span>
        {active ? (
          <span className={clsx(badge, 'bg-primary text-secondary')}>{selected.length}</span>
        ) : (
          <span aria-hidden="true" className="text-[length:calc(10*var(--px))] max-dt:text-[10px]">
            ▾
          </span>
        )}
      </button>

      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-label={label}
          data-lenis-prevent
          className="absolute top-full right-0 z-50 mt-[calc(8*var(--px))] flex max-h-[calc(320*var(--px))] min-w-[14rem] flex-col overflow-hidden rounded-[calc(16*var(--px))] border border-contrast bg-white font-roboto text-black max-dt:right-auto max-dt:left-0 max-dt:max-h-[320px]"
        >
          <div className="shrink-0 border-b border-contrast p-[calc(8*var(--px))] max-dt:p-2">
            <input
              type="text"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={`Tìm ${label.toLowerCase()}`}
              className="h-[calc(32*var(--px))] w-full rounded-[calc(8*var(--px))] border border-[#8c8c8c] bg-transparent px-[calc(12*var(--px))] text-[length:calc(12*var(--px))] text-black outline-none placeholder:opacity-50 focus:border-contrast max-dt:h-9 max-dt:text-sm"
            />
          </div>
          <div className="flex-1 overflow-y-auto p-[calc(8*var(--px))] max-dt:p-2">
            {shown.map((option) => {
              const checked = selected.includes(option.value);
              return (
                <button
                  key={option.value}
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  onClick={() => onToggle(option.value)}
                  className="flex w-full cursor-pointer items-center gap-[calc(10*var(--px))] rounded-[calc(8*var(--px))] p-[calc(8*var(--px))] text-left text-[length:calc(12*var(--px))] outline-none transition-colors duration-200 hover:bg-black/5 max-dt:gap-2.5 max-dt:p-2 max-dt:text-sm"
                >
                  <span
                    aria-hidden="true"
                    className={clsx(
                      'flex size-[calc(16*var(--px))] shrink-0 items-center justify-center border border-contrast text-[length:calc(10*var(--px))] max-dt:size-4 max-dt:text-[10px]',
                      checked && 'bg-contrast'
                    )}
                  >
                    {checked ? '✓' : ''}
                  </span>
                  <span className="flex-1">{option.label}</span>
                  <span className="ml-auto text-[length:calc(10*var(--px))] opacity-50 max-dt:text-xs">{option.count}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
