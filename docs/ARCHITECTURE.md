# LearnOps AI 2.0 시스템 아키텍처 (`ARCHITECTURE.md`)

> **프로젝트 성격:** 기업 교육(HRD) 운영 자동화, 조직 역량 진단, AI 실무 실습 및 교육 효과 분석을 위해 가상 데이터로 구축한 독립 개인 포트폴리오 프로젝트입니다. 특정 기업의 공식 내부 시스템이 아닙니다.

## 1. 계층 구조
```text
[Synthetic Data Layer]
  scripts/generate_synthetic_data.py (Seed: 20261228)
  scripts/extend_v2_data.py          (Seed: 20261229)
    ├── src/data/seed-dataset.json
    │     ├── 1.0 운영 데이터: 임직원 520명, 과정 32개, 신청·이수 3,106건, 설문 1,231건, 워크플로우 6종
    │     └── 2.0 확장 데이터: 목표 역량 540건, 역량 진단 1,432건, 실습 과제 22개, 실습 제출 1,350건,
    │                          사전·사후 평가 1,108건(대응 896건·고유 직원 434명), 후속 설문 1,311건
    └── sample_data/ (11종 CSV/Excel 샘플, 업로드 양식 및 오류 검증 테스트 파일)

[Deterministic Core Engine Layer — src/lib/]
  ├── types.ts                     도메인 타입, 데이터 출처 구분(isSimulated/dataSource) 및 RBAC 역할 정의
  ├── analytics.ts                 10대 KPI, 7종 차트 시리즈, 9종 이상 탐지 규칙
  ├── automation-engine.ts         공통 필수교육 대상 판정 및 6종 워크플로우·중복 방지 엔진
  ├── recommendation-and-survey.ts 설명 가능 교육 추천(100점 모델) + 7카테고리 설문 분석
  ├── course-builder.ts            커리큘럼 초안 생성 + 시간/난이도/평가 정합성 검증 + 실습 과제 다대다 연결
  ├── skill-gap.ts                 12대 역량 격차, 정규화 우선순위 산출, 부서·직급·개인 로드맵 분석
  ├── practice-lab.ts              22개 실무 과제 로컬 규칙 기반 Rubric 평가, 재실습 비교, 배정/자율 분리
  ├── learning-impact.ts           Kirkpatrick 4단계, 3단 통계(고유 직원 t-test·기록 군집 부트스트랩),
  │                                적용률 vs 동일 표본(78건) vs 실제 30→90 유지율, 2×2 매트릭스, ROI 시뮬레이션
  ├── report-generator.ts          8종 동적 운영·역량·실습·교육효과 보고서 (Markdown -> HTML/Excel/PDF)
  ├── data-validation.ts           SheetJS(xlsx@0.20.3) 11종 테이블 파싱·오류 검출·부분 반영
  └── hrd-agent.ts                 18종 결정론적 도구 호출 에이전트 + RBAC 격리 학습 도우미

[State & Persistence Layer]
  src/context/LearnOpsContext.tsx  React Context + localStorage 영속화 + QuotaExceededError 감지·사용자 경고

[UI Presentation Layer — Next.js 15 App Router + Tailwind + Recharts]
  ├── Admin 모드 (11개 메뉴): Overview / Skill Gap Intelligence / Training Management / AI Practice Lab /
  │                         AI Course Builder / Learning Impact Analytics / Survey Intelligence /
  │                         AI HRD Agent / Automation Center / Reports / Data Center
  └── Learner 모드 (4개 메뉴): Personalized Learning / My Courses / AI Practice Lab / Learning Assistant
```

## 2. 핵심 설계 원칙
- **무과금·로컬 실행:** 외부 DB·유료 API 없이 브라우저와 Node.js만으로 100% 동작 (`ENABLE_LIVE_LLM=false`).
- **RBAC 격리:** `role === "learner"` 상태에서는 `currentLearner.id`로 데이터 접근 범위를 제한하고, 타 직원 명단·실습·역량 점수 조회 시도를 차단합니다.
- **단일 진실 공급원 (Single Source of Truth):** Overview, Skill Gap, Practice Lab, Learning Impact, Reports, Agent, Automation, Survey가 모두 동일한 `dataset` 상태를 참조해 데이터 변경·업로드 시 즉시 재계산됩니다.
- **저장 용량 초과 안전 처리:** 대량 데이터 업로드 시 브라우저 `localStorage` 용량(약 5MB) 초과를 감지해 앱 크래시 없이 상단 경고 배너 및 토스트로 안내하고 현재 세션 분석을 유지합니다.
