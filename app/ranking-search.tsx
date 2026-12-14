"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";

export type RankingSearchOption = {
  id: string;
  label: string;
  value: string;
  meta: string;
  terms: string[];
  rank: number;
};

type Props = {
  kind: "industry" | "stock";
  basePath: string;
  initialQuery: string;
  options: RankingSearchOption[];
  resultCount: number;
};

function searchUrl(basePath: string, value: string) {
  const query = value.trim();
  return query ? `${basePath}?q=${encodeURIComponent(query)}` : basePath;
}

export function RankingSearch({ kind, basePath, initialQuery, options, resultCount }: Props) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(initialQuery);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const term = value.trim().toLocaleLowerCase("ko");
  const matches = useMemo(() => {
    if (!term) return [];
    return options.filter((option) => option.terms.some((candidate) => candidate.toLocaleLowerCase("ko").includes(term)))
      .sort((a, b) => {
        const aPrefix = a.terms.some((candidate) => candidate.toLocaleLowerCase("ko").startsWith(term));
        const bPrefix = b.terms.some((candidate) => candidate.toLocaleLowerCase("ko").startsWith(term));
        return Number(bPrefix) - Number(aPrefix) || a.rank - b.rank;
      }).slice(0, 8);
  }, [options, term]);
  const showSuggestions = open && term.length > 0;
  const title = kind === "industry" ? "산업군 검색" : "선정 종목 검색";
  const inputId = `ranking-search-${kind}`;
  const listId = `${inputId}-suggestions`;

  function navigate(query: string) {
    setValue(query);
    setOpen(false);
    setActiveIndex(-1);
    router.push(searchUrl(basePath, query));
  }

  return <section className="panel ranking-search-panel" aria-label={title}>
    <div className="ranking-search-heading">
      <div><p className="eyebrow">SEARCH</p><h2>{title}</h2></div>
      <span>{initialQuery ? `검색 결과 ${resultCount}개 / 전체 ${options.length}개` : `전체 ${options.length}개 · 이름을 입력하면 추천 항목 표시`}</span>
    </div>
    <form className="ranking-search-form" action={basePath} method="get" onSubmit={(event) => {
      event.preventDefault();
      navigate(value);
    }}>
      <div className="ranking-search-field" onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}>
        <label className="sr-only" htmlFor={inputId}>{title}</label>
        <input id={inputId} ref={inputRef} name="q" type="search" autoComplete="off" role="combobox" maxLength={80}
          aria-autocomplete="list" aria-expanded={showSuggestions} aria-controls={showSuggestions ? listId : undefined}
          aria-activedescendant={showSuggestions && activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined}
          placeholder={kind === "industry" ? "산업군 이름 검색 (예: 반도체)" : "종목명·종목코드·산업군 검색"}
          value={value} onFocus={() => setOpen(true)} onChange={(event) => {
            setValue(event.target.value);
            setOpen(true);
            setActiveIndex(-1);
          }} onKeyDown={(event) => {
            if (event.key === "Escape") { setOpen(false); setActiveIndex(-1); }
            if (event.key === "ArrowDown" && matches.length) {
              event.preventDefault(); setOpen(true); setActiveIndex((index) => Math.min(index + 1, matches.length - 1));
            }
            if (event.key === "ArrowUp" && matches.length) {
              event.preventDefault(); setOpen(true); setActiveIndex((index) => Math.max(index - 1, 0));
            }
            if (event.key === "Enter" && showSuggestions && activeIndex >= 0 && matches[activeIndex]) {
              event.preventDefault(); navigate(matches[activeIndex].value);
            }
          }} />
        {showSuggestions ? <div className="ranking-search-suggestions" id={listId} role="listbox" aria-label={`${title} 추천`}>
          <div className="ranking-search-suggestion-title">입력한 단어와 일치하는 항목</div>
          {matches.map((option, index) => <button id={`${listId}-${index}`} role="option" aria-selected={index === activeIndex}
            className={index === activeIndex ? "ranking-search-suggestion active" : "ranking-search-suggestion"}
            type="button" key={option.id} onClick={() => navigate(option.value)}>
            <span className="industry-rank-badge">#{option.rank}</span><strong>{option.label}</strong><small>{option.meta}</small>
          </button>)}
          {!matches.length ? <div className="ranking-search-no-suggestions">일치하는 항목이 없습니다.</div> : null}
        </div> : null}
      </div>
      <button className="ranking-search-submit" type="submit">검색</button>
      {initialQuery ? <button className="ranking-search-clear" type="button" onClick={() => {
        setValue(""); navigate(""); inputRef.current?.focus();
      }}>초기화</button> : null}
    </form>
  </section>;
}
