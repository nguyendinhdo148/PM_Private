import { cn } from "@/lib/utils";
import { Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import type { NavGroup } from "./nav-items";

interface Props {
  searchRef: RefObject<HTMLDivElement | null>;
  groups: NavGroup[];
  onGo: (href: string) => void;
}

// Bỏ dấu tiếng Việt để gõ "quy" vẫn ra "Quỹ"
const normalize = (text: string) =>
  text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase();

// Ô tìm trang nhanh (Ctrl K) trên đầu khung chính.
export const QuickSearch = ({ searchRef, groups, onGo }: Props) => {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const results = useMemo(() => {
    const needle = normalize(query.trim());
    return groups
      .flatMap((group) => group.items.map((item) => ({ ...item, hint: group.label })))
      .filter((item) => normalize(`${item.title} ${item.hint}`).includes(needle));
  }, [query, groups]);

  const close = () => {
    setOpen(false);
    setIndex(0);
  };

  const go = (href: string) => {
    onGo(href);
    setQuery("");
    close();
    inputRef.current?.blur();
  };

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setIndex((i) => Math.max(0, Math.min(results.length - 1, i + step)));
    } else if (event.key === "Enter" && results[index]) go(results[index].href);
    else if (event.key === "Escape") {
      close();
      event.currentTarget.blur();
    }
  };

  return (
    <div
      ref={searchRef}
      className={cn("sx-search", open && "is-open")}
      onBlur={(event) => !event.currentTarget.contains(event.relatedTarget) && close()}
    >
      <label className="sx-search-field text-sm">
        <Search className="size-4 shrink-0" />
        <input
          ref={inputRef}
          value={query}
          placeholder="Tìm trang"
          aria-label="Tìm trang"
          role="combobox"
          aria-expanded={open}
          aria-controls="sx-search-results"
          autoComplete="off"
          onFocus={() => setOpen(true)}
          onChange={(event) => {
            setQuery(event.target.value);
            setIndex(0);
            setOpen(true);
          }}
          onKeyDown={onKeyDown}
        />
        <kbd aria-hidden="true">Ctrl K</kbd>
      </label>
      {open && (
        <div id="sx-search-results" className="sx-search-results" role="listbox">
          {results.length === 0 && <p className="sx-search-empty">Không tìm thấy</p>}
          {results.map((item, i) => (
            <button
              key={item.href}
              type="button"
              role="option"
              aria-selected={i === index}
              className="sx-search-option"
              onMouseEnter={() => setIndex(i)}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => go(item.href)}
            >
              <item.icon />
              <span>{item.title}</span>
              <small>{item.hint}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
