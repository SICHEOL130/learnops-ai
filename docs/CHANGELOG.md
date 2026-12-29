# Changelog — LearnOps AI 2.0

## [2.0.2-release] — 2026-12-29

### Fixed & Stabilized (최종 릴리즈 검증 수정 2건 + 저장 용량 초과 알림)
- **투자비 회수 기간 계산 개선 (`learning-impact.ts`, `LearningImpactView.tsx`, `hrd-agent.ts`, `report-generator.ts`, `generate_learning_impact_pdf.py`):**
  - 효과 지속 기간 내 누적 절감액이 투자비보다 작은 경우(예: 보수적 시나리오 12주, 절감 523만원 < 교육비 1,200만원) `'효과 지속 기간 내 회수 불가'`로 판정(`paybackMonths: null`)하고, 효과가 지속된다는 추가 가정에 따른 이론적 회수 기간(`6.4개월`)은 별도 참고 지표(`theoreticalExtendedPaybackMonths`)로 분리 표기.
  - 경계값 처리 통일: 투자비 0원(`0개월 (투자비 0원)`), 절감액 0원(`효과 지속 기간 내 회수 불가 (절감액 0원)`), 누적 절감액 === 투자비(`효과 종료 시점 일치`), `durationMonths` 소수점 1자리 통일. 대시보드·AI Agent·보고서·PDF 100% 일치.
- **모의 평가 데이터 구분 오류 수정 및 일괄 이수 분리 (`types.ts`, `LearnOpsContext.tsx`, `CoursesView.tsx`, `LearningImpactView.tsx`, `data-validation.ts`):**
  - 교육과정 일괄 출석·이수·종료 처리(`batchCompleteCourseEnrollments`)에서 가상 사전·사후 평가 및 만족도 설문 자동 생성 로직을 완전 제거.
  - 별도 명시적 선택 액션(`generateSimulatedCourseEvaluations`)을 분리해 체크박스 선택 시에만 `isSimulated: true`, `dataSource: "자동모의생성"`으로 생성하며 기존 직접 입력(`직접입력`)·업로드(`업로드`)·시드(`시드(가상)`) 평가를 절대 덮어쓰지 않음.
  - Learning Impact Analytics에 자동 모의 평가 포함 경고 배너 및 `모의 평가 포함 여부` 3단 필터(`전체 포함` / `자동 생성 모의 평가 제외` / `직접 입력·업로드만 분석`) 추가.
- **브라우저 저장 용량 초과 감지 및 사용자 알림 (`LearnOpsContext.tsx`, `AppShell.tsx`):**
  - 대량 데이터 추가·업로드로 `localStorage` 저장 실패(`QuotaExceededError`) 발생 시 앱 크래시 없이 상단 경고 배너(`role="alert"`, 직렬화 용량 MB 표시, 닫기 가능) 및 하단 토스트로 즉시 안내.
- **최종 릴리즈 검증:** Vitest **95 / 95 PASS**(기존 85개 유지 + 신규 회귀 10개), `tsc --noEmit` 0오류, `next build` PASS, `LearnOps_Learning_Impact_Report.pdf`(6페이지 전 페이지 육안 검수), 실제 브라우저 데스크톱(`1440×900`)·모바일(`390×844`) 및 대용량 CSV(3,907행·58.11MB) `QuotaExceededError` 알림 실증 완료.

## [2.0.1-verified] — 2026-12-29

### Fixed & Verified (독립 검증 기반 분석·통계·연동 정밀 개선)
- **사전·사후 참여자 집계 분리:** 대응 평가 기록 `896건`을 `896명`으로 표기하던 오류를 수정해 전체 임직원 `520명`, 전체 평가 기록 `1,108건`, 대응 기록 `896건`, **고유 참여 직원 `434명`**, 분석 과정 `25개`, 사전만 `146건`, 사후만 `66건`으로 대시보드·AI Agent·보고서·PDF 전역 분리.
- **통계 분석 3단 분리 및 예외 처리:** A. 대응 기록 기술통계(`+15.97점`) + 직원 단위 군집 부트스트랩(1,000회) 95% CI, B. 고유 직원 기준 주 대응표본 t-test(`n=434명`, `+15.61점`, `p < 0.001`, `Cohen's d_z = 2.29`), C. 개별 과정별 동일 참여자 검정으로 분리. 분산 0(`zeroVariance`), 중복 기록 정리, `p < 0.001` 공백 표기, 정확한 신뢰구간 해석 적용.
- **실무 적용률 vs 실제 유지율 완전 분리:** 90일 전체 적용률(`48.9%`, `115/235`)과 실제 30→90일 유지율(`54.3%`, `44/81`)을 분리하고, 3시점 동일 표본(`78건`: `76.9% → 64.1% → 43.6%`) 전환 토글 및 미응답 이탈(`85건`)·과정별 유지율 표 추가.
- **신규 과정 ↔ AI Practice Lab 실제 다대다 연동:** `Course.linkedPracticeTaskIds` 및 `PracticeSubmission.enrollmentStatusAtSubmit` 도입. 과정 기획/등록 시 실습 과제 복수 선택, 제출 시 실제 참여 과정 ID 저장, `(employeeId, courseId, taskId)` 이력 분리 및 미배정 `'자율실습(미배정)'` 구분 구현.
- **15개 추가 오류 전수 점검 수정:** Overview 2.0 필터 연동(`summarizePracticeLabAnalytics` 필터 지원), 결측치 0점 치환 제거, 기존 DB 중복/미래 후속 설문 업로드 차단, 후속 설문 대상자 미참석 신청자 제외, Skill Gap 부서 가중평균 통일, ROI 고유 인원 기준 통일, 자동 배정 토스트 건수 및 일괄 전후평가 분산 보정.
- **검증판 PDF & 테스트 확장:** `LearnOps_Learning_Impact_Report_Verified.pdf`(6페이지, 브라우저 바닥글 제거, 6열 실무 후속 제안 표, 전 페이지 육안 검수) 생성 및 Vitest **85/85 통과** + 실제 브라우저 12단계 통합 E2E·Excel 업로드 재계산 완료.

## [2.0.0] — 2026-12-29

### Added (신규 기능 3종 및 통합 데이터 흐름)
- **Skill Gap Intelligence (`src/lib/skill-gap.ts`, `SkillGapView.tsx`)**
  - 12대 표준 역량, 9개 부서 × 5개 직급 × 12대 역량(540개) 차등 목표 역량, 3개 분기(`2026-Q2~Q4`) 진단 이력 구축.
  - 미평가 직원(38명) 자동 역량 부족 분류 차단 및 목표 충족자 음수 부족 점수 방지(`max(0, target - current)`).
  - 5개 요소 정규화 기반 교육 우선순위 산출 엔진, 관리자 가중치·목표 역량 실시간 수정, 부서×역량 Heatmap, Radar/Bar/Line 차트, 개인별 역량 프로필 및 3단계 학습 로드맵 구현.
  - 역량 분석 결과 → AI Course Builder 기획안 자동 전달, 대상자 Excel 다운로드, 담당자 승인 후 모의 배정(중복 차단) 연결.
- **AI Practice Lab (`src/lib/practice-lab.ts`, `PracticeLabView.tsx`)**
  - 12개 실무 카테고리 · 22개 실습 과제(`PRC-01`~`PRC-22`) 및 과제 유형별 100점 Rubric(프롬프트·에이전트·보안) 구현.
  - 로컬 규칙 기반 평가 엔진: 구조·필수요소·과제 무관(10점 상한)·무의미 반복(15점 상한)·상충 지시사항·개인정보 노출(보안 0점)·검증 기준 누락 감지 + 의미·사실 항목 `담당자 검토 필요` 표기.
  - 교육생 모드(RBAC 개인 격리, 최초 제출본 vs 재실습 비교, 참고 답안, 연계 과정 신청)와 관리자 모드(부서·과정·과제별 성과, 취약 Rubric, 반복 실수 Top 6, Excel 내보내기, 검토·승인 후 역량 근거 반영) 분리.
- **Learning Impact Analytics (`src/lib/learning-impact.ts`, `LearningImpactView.tsx`)**
  - Kirkpatrick 4단계 평가 체계(측정 가능 데이터 vs 추가 필요 데이터 명확 구분).
  - 순수 TypeScript 통계 엔진: 평균·중앙값·SD·증감률·95% CI·대응표본 t-test(정규화 불완전 베타 함수 양측 p-value)·Wilcoxon 부호순위 검정·Cohen's $d_z$·HRD 담당자용 쉬운 해석·비동일 참여자 제외·소규모 표본($n<5$) 검정 및 소집단 식별 제한.
  - 시간 정합성 통제: 종료 전 후속 조사 차단, 미도래(+7/+30/+90일) 미래 평가 차단, 데모 기준일 변경 검증 컨트롤.
  - 교육 효과 2×2 매트릭스(기준값 실시간 변경, 데이터 부족/미도래 별도 분류, 포인트 클릭 상세), 미적용 원인 6종 및 후속 교육 추천, 선택형 ROI 시뮬레이터(보수적/기준/낙관적 3시나리오 및 예외값 처리), 후속 설문 대상자 생성 및 직접 등록.
- **AI HRD Agent 2.0 & Reports 2.0 & Data Center 2.0**
  - 분석 도구 12종 → **18종** 확장(역량·실습·효과·복합 교차 분석), 에이전트 질의 시나리오 32건 → **64건** 검증.
  - 보고서 5종 → **8종** 확장(`조직 역량 진단`, `AI 실습 성과`, `교육 효과·실무 적용`) 및 대표 포트폴리오 PDF(`reports/LearnOps_Learning_Impact_Report.pdf`, 6페이지) 생성 스크립트 추가.
  - Data Center 업로드·검증 테이블 7종 → **11종** 확장 및 신규 Excel 템플릿·오류 검증 샘플(`learnops_v2_upload_template.xlsx`, `13_dirty_v2_impact_test.xlsx`) 제공.
  - Overview 통합 대시보드에 2.0 핵심 지표 6종 스트립 추가.

### Preserved (기존 1.0 기능 및 회귀 무결성)
- 기존 가상 임직원 520명, 교육과정 32개, 신청·이수 3,106건, 설문 1,231건, 워크플로우 6종 및 자동 테스트 35건 100% 보존(신규 35건 추가 → **총 70/70 테스트 통과**).

## [1.0.0] — 2026-12-28
- 초기 LearnOps AI 플랫폼 출시: 10개 운영·학습 모듈, 12종 도구 에이전트, 승인 기반 6종 자동화 워크플로우, 7종 Excel 업로드 검증, 35개 자동 테스트 통과.
