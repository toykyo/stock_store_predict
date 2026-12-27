"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const items = [
  { href: "/", label: "홈" },
  { href: "/industries", label: "추천 산업" },
  { href: "/recommended-stocks", label: "추천 종목" },
  { href: "/market-factors", label: "시장 변수" },
  { href: "/briefing", label: "시장 브리핑" },
  { href: "/operations/models", label: "모델 운영" },
  { href: "/operations/data", label: "데이터 상태" },
];

export function Navigation() {
  const pathname = usePathname();

  return (
    <header className="site-nav-wrap">
      <nav className="site-nav" aria-label="주요 메뉴">
        <Link className="site-brand" href="/">
          <span>STOCK</span>
          <strong>Signal Desk</strong>
        </Link>
        <div className="site-nav-links">
          {items.map((item) => {
            const isActive = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link className={isActive ? "active" : ""} href={item.href} key={item.href}>
                {item.label}
              </Link>
            );
          })}
        </div>
      </nav>
    </header>
  );
}
