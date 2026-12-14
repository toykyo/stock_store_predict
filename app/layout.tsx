import "./globals.css";
import type { Metadata } from "next";
import { ReactNode } from "react";
import { Navigation } from "./navigation";

export const metadata: Metadata = {
  title: "Stock Agent Draft",
  description: "Stock screener and detail view draft UI",
};

type RootLayoutProps = {
  children: ReactNode;
};

export default function RootLayout({ children }: RootLayoutProps) {
  return (
    <html lang="ko">
      <body>
        <Navigation />
        {children}
      </body>
    </html>
  );
}
