"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";

type Option = { kind: "industry" | "stock"; label: string; subtitle: string; href: string; terms: string[] };

export function HomeSearch({ options, initialQuery, selectedDate }: {
  options: Option[]; initialQuery: string; selectedDate: string | null;
}) {
  const router = useRouter();
  const [value, setValue] = useState(initialQuery);
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(-1);
  const term = value.trim().toLocaleLowerCase("ko");
  const suggestions = useMemo(() => term ? options.filter((option) =>
    option.terms.some((part) => part.toLocaleLowerCase("ko").includes(term)))
    .sort((left, right) => {
      const score = (option: Option) => option.terms.some((part) => part.toLocaleLowerCase("ko") === term) ? 0
        : option.terms.some((part) => part.toLocaleLowerCase("ko").startsWith(term)) ? 1 : 2;
      return score(left) - score(right) || left.kind.localeCompare(right.kind) || left.label.localeCompare(right.label, "ko");
    }).slice(0, 8) : [], [options, term]);
  const showSuggestions = focused && term.length > 0;

  function submit() {
    const query = value.trim();
    if (!query) return;
    const params = new URLSearchParams({ q: query });
    if (selectedDate) params.set("date", selectedDate);
    setFocused(false);
    router.push(`/?${params.toString()}`);
  }

  return <form className="home-search" role="search" onSubmit={(event) => { event.preventDefault(); submit(); }}>
    <label className="sr-only" htmlFor="home-search-input">업종 또는 종목 검색</label>
    <span className="home-search-icon" aria-hidden="true">⌕</span>
    <input id="home-search-input" type="search" value={value} maxLength={80} autoComplete="off"
      placeholder="업종명, 종목명 또는 종목코드를 검색하세요"
      role="combobox" aria-autocomplete="list" aria-expanded={showSuggestions}
      aria-controls={showSuggestions ? "home-search-suggestions" : undefined}
      aria-activedescendant={showSuggestions && active >= 0 ? `home-result-${active}` : undefined}
      onFocus={() => setFocused(true)} onBlur={() => setTimeout(() => setFocused(false), 120)}
      onChange={(event) => { setValue(event.target.value); setActive(-1); }}
      onKeyDown={(event) => {
        if (event.key === "Escape") { setFocused(false); setActive(-1); }
        if (event.key === "ArrowDown" && suggestions.length) { event.preventDefault(); setActive((current) => Math.min(current + 1, suggestions.length - 1)); }
        if (event.key === "ArrowUp" && suggestions.length) { event.preventDefault(); setActive((current) => Math.max(current - 1, 0)); }
        if (event.key === "Enter" && showSuggestions && active >= 0) { event.preventDefault(); router.push(suggestions[active].href); }
      }} />
    <button type="submit">검색</button>
    {showSuggestions ? <div id="home-search-suggestions" className="home-search-suggestions" role="listbox" aria-label="검색 추천">
      {suggestions.map((option, index) => <a id={`home-result-${index}`} role="option" aria-selected={active === index}
        className={active === index ? "home-search-option active" : "home-search-option"}
        href={option.href} key={`${option.kind}-${option.href}`}>
        <span className="home-search-kind">{option.kind === "industry" ? "업종" : "종목"}</span>
        <strong>{option.label}</strong><small>{option.subtitle}</small>
      </a>)}
      {!suggestions.length ? <p className="home-search-no-result">일치하는 업종이나 종목이 없습니다.</p> : null}
    </div> : null}
  </form>;
}
