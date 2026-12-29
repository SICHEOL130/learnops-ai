import type { Metadata } from "next";
import "./globals.css";
import { LearnOpsProvider } from "@/context/LearnOpsContext";

export const metadata: Metadata = {
  title: "LearnOps AI 2.0 — AI 기반 기업 교육 운영 및 학습 성과 분석 플랫폼",
  description:
    "조직 역량 진단, AI 실무 실습, Kirkpatrick 4단계 교육 효과 분석, AI 에이전트 및 업무 자동화를 통합한 HRD 개인 포트폴리오 플랫폼 (가상 데이터 기반)",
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
