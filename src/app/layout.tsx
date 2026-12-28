import type { Metadata } from "next";
import "./globals.css";
import { LearnOpsProvider } from "@/context/LearnOpsContext";

export const metadata: Metadata = {
  title: "LearnOps AI — 기업 교육 운영 및 학습 경험 개선 플랫폼",
  description:
    "AI 에이전트와 데이터 분석, 업무 자동화를 활용한 기업 교육 운영(HRD) 포트폴리오 데모 플랫폼 (가상 데이터 기반 개인 프로젝트)",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ko">
      <head>
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        />
      </head>
      <body className="font-sans antialiased bg-surface-subtle text-ink-900">
        <LearnOpsProvider>{children}</LearnOpsProvider>
      </body>
    </html>
  );
}
