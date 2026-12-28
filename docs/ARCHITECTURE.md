# LearnOps AI 시스템 아키텍처 (`ARCHITECTURE.md`)

> **프로젝트 성격:** 기업 교육(HRD) 운영 자동화 및 학습 데이터 분석을 위해 가상 데이터로 구축한 독립 개인 포트폴리오 프로젝트입니다. 특정 기업의 공식 내부 시스템이 아닙니다.

## 1. 계층 구조
```
[Synthetic Data Layer]
  scripts/generate_synthetic_data.py (Seed: 20261228)
    ├── src/data/seed-dataset.json (520명, 32과정, 3,106신청, 1,231설문, 6워크플로우)
    └── sample_data/*.csv (7종 테이블 + 08_dirty_upload_test.csv)

[Deterministic Core Engine Layer — src/lib/]
  ├── types.ts                     도메인 타입 및 RBAC 역할 정의
  ├── analytics.ts                 10대 KPI, 7종 차트 시리즈, 9종 이상 탐지 규칙
  ├── recommendation-and-survey.ts 설명 가능 교육 추천(100점 모델) + 7카테고리 설문 분석
  ├── course-builder.ts            커리큘럼 초안 생성 + 시간/난이도/평가 정합성 검증
  ├── report-generator.ts          5종 동적 운영 보고서 (Markdown -> HTML/Excel/PDF)
  ├── data-validation.ts           SheetJS(xlsx@0.20.3) 7테이블 파싱·오류 검출·부분 반영
  └── hrd-agent.ts                 12종 결정론적 도구 호출 에이전트 + RBAC 격리 학습 도우미

[State & Persistence Layer]
  src/context/LearnOpsContext.tsx  React Context + localStorage 영속화 (새로고침 유지)

[UI Presentation Layer — Next.js 15 App Router + Tailwind + Recharts]
  ├── Admin 모드 (8개 메뉴): Overview / Training Management / AI HRD Agent / AI Course Builder /
  │                        Automation Center / Survey Intelligence / Reports / Data Center
  └── Learner 모드 (3개 메뉴): Personalized Learning / My Courses / Learning Assistant
```

## 2. 핵심 설계 원칙
- **무과금·무설치 로컬 실행:** 외부 DB·유료 API 없이 브라우저와 Node.js만으로 100% 동작 (`ENABLE_LIVE_LLM=false`).
- **RBAC 격리:** `role === "learner"` 상태에서는 `currentLearner.id`로 데이터 접근 범위를 제한하고, 타 직원 명단·점수 조회 시도를 차단합니다.
- **단일 진실 공급원 (Single Source of Truth):** Overview, Reports, Agent, Automation, Survey가 모두 동일한 `dataset` 상태를 참조해 데이터 변경 시 즉시 재계산됩니다.
