# LearnOps AI 2.0 Release — 수정사항, 15개 항목 전수 점검 및 최종 테스트 검증 보고서

> 본 문서는 `LearnOps-AI-2.0-Final.zip` 및 `LearnOps-AI-2.0-Verified.zip`의 독립 검증에서 도출된 핵심 분석 오류·연동 문제·ROI 회수 기간·모의 평가 출처 분리·브라우저 저장 용량 초과 처리에 대해 **실제로 수정하고 실행·검증한 결과**만을 기록합니다.

---

## 0. 최종 릴리즈(2.0.2-release) 추가 수정 3건

### ① 투자비 회수 기간 계산 개선 (효과 지속 기간 내 회수 가능 여부 판정)
- **문제 원인:** 보수적 시나리오(교육비 1,200만원, 지속 12주≈2.8개월, 누적 절감 523만원, 순편익 -677만원, ROI -56.4%)에서 누적 절감액이 투자비보다 작음에도 월평균 절감액 나눗셈만으로 회수 기간이 `6.4개월`로 표시되었습니다.
- **수정 내용 (`src/lib/learning-impact.ts`, `LearningImpactView.tsx`, `hrd-agent.ts`, `report-generator.ts`, `scripts/generate_learning_impact_pdf.py`):**
  - `savingsKrw >= trainingCostKrw`인 경우에만 효과 지속 기간 내 회수 가능(`recoverableWithinDuration = true`)으로 판정하고 예상 회수 개월 수를 표시합니다.
  - 누적 절감액 < 투자비이면 `paybackMonths = null`, `paybackLabel = "효과 지속 기간 내 회수 불가"`를 표시하며, 효과가 종료 시점 이후에도 동일 속도로 지속된다고 추가 가정한 이론적 회수 기간(`6.4개월`)은 `theoreticalExtendedPaybackMonths` 별도 참고 지표로만 구분합니다.
  - 경계값 처리: 투자비 0원(`0개월 (투자비 0원)`), 절감액 0원(`효과 지속 기간 내 회수 불가 (절감액 0원)`), 누적 절감액 === 투자비(`${durationMonths}개월 (효과 종료 시점 일치)`). 대시보드·에이전트·보고서·PDF 4곳 모두 동일 기준을 사용합니다.

### ② 모의 평가 데이터 구분 오류 수정 및 일괄 이수 분리
- **문제 원인:** `batchCompleteCourseEnrollments`에서 교육과정 일괄 종료 시 사전 54점·사후 76점 모의 평가 및 만족도 설문을 `isSimulated: false`로 자동 생성하고 있었습니다.
- **수정 내용 (`types.ts`, `LearnOpsContext.tsx`, `CoursesView.tsx`, `LearningImpactView.tsx`, `data-validation.ts`, `report-generator.ts`, `hrd-agent.ts`):**
  - 일괄 출석·이수·종료(`batchCompleteCourseEnrollments`)에서 가상 평가·만족도 자동 생성을 완전히 제거했습니다.
  - 명시적 선택 전용 액션 `generateSimulatedCourseEvaluations`를 분리해, 사용자가 `CoursesView` 출결 드로어에서 체크박스를 직접 선택한 경우에만 `isSimulated: true`, `dataSource: "자동모의생성"`으로 생성하며 기존 직접 입력(`직접입력`)·업로드(`업로드`)·시드(`시드(가상)`) 기록은 덮어쓰지 않고 보존합니다.
  - 만족도 설문(`SurveyResponse`), 사전·사후 평가(`PrePostAssessment`), 후속 설문(`FollowupSurvey`), 실습 제출(`PracticeSubmission`) 전체에 `isSimulated` 및 `dataSource` 필드를 적용하고, `LearningImpactView` 상단에 `모의 평가 포함 여부` 3단 필터(`전체 포함` / `자동 생성 모의 평가 제외` / `직접 입력·업로드만 분석`)와 자동 모의 평가 포함 시 경고 배너를 구현했습니다.

### ③ 브라우저 저장 용량(`localStorage`) 초과 감지 및 사용자 알림
- **수정 내용 (`LearnOpsContext.tsx`, `AppShell.tsx`):**
  - 대량 데이터 추가·업로드 시 `localStorage.setItem`의 `QuotaExceededError`를 감지해 `storageStatus` 상태를 갱신하고, 상단 경고 배너(`role="alert"`, 직렬화 크기 MB 표시) 및 하단 토스트로 즉시 안내하며 현재 세션 분석을 안전하게 유지합니다.
  - 실제 브라우저 검증에서 만족도 3,907행(직렬화 약 58.11MB) 반영으로 용량 초과를 실증하고 경고 배너·토스트 표시 및 초기 복원을 확인했습니다.

---

## 1. 기존 Verified 핵심 수정 내역 요약 (5대 영역)

### ① 사전·사후 평가 참여자 집계 오류 수정 (`896명` → `고유 참여 직원 434명` / `대응 기록 896건` 분리)
- **문제 원인:** 전체 임직원은 `520명`이나, 동일 직원의 복수 과정 참여가 포함된 대응 평가 기록 `896건`을 `896명`으로 표기했습니다.
- **수정 내용 (`src/lib/learning-impact.ts`, `LearningImpactView.tsx`, `OverviewView.tsx`, `hrd-agent.ts`, `report-generator.ts`, `scripts/generate_learning_impact_pdf.py`):**
  - `seed-dataset.json` 기준 동적 집계 항목을 6개로 명확히 분리했습니다(하드코딩 0건):
    - 전체 임직원: **520명**
    - 전체 사전·사후 평가 기록: **1,108건**
    - 사전·사후 대응 평가 기록: **896건**
    - 중복 제거 고유 참여 직원: **434명** (1과정 177명, 2과정 140명, 3과정 58명, 4과정 35명, 5과정 20명, 6과정 3명, 7과정 1명)
    - 분석 대상 교육과정 수: **25개**
    - 비동일 제외 기록: **사전만 146건 · 사후만 66건**
  - 부서별(`byDepartment`) 및 직급별(`byRank`) 집계에서도 `uniqueEmployees(명)`와 `matchedRecords(건)`를 분리했습니다(부서별 고유 직원 합계 = 434명, 대응 기록 합계 = 896건).

### ② 통계 분석의 타당성 개선 (반복 관측 분리 · 군집 부트스트랩 · 예외 처리)
- **문제 원인:** 동일 직원의 반복 관측이 포함된 896건 대응 기록을 독립된 896명의 표본으로 간주해 대응표본 t-test를 수행했습니다.
- **수정 내용 (`src/lib/learning-impact.ts`):**
  - 분석 기준을 A/B/C 3가지로 분리했습니다:
    - **A. 교육과정별 대응 평가 기록 기준 기술통계 (`recordLevelStats`):** `n = 896건` (`25개 과정`), 사전 `58.43` → 사후 `74.40`, 평균 변화 **`+15.97점`** (`SD 8.50`). 독립 표본 t-test를 사용하지 않고, **직원 단위 군집 부트스트랩(1,000회, 결정론적 시드)**으로 95% 신뢰구간(TypeScript `[15.42, 16.55]`, Python `[15.39, 16.56]`)을 산출했습니다.
    - **B. 고유 직원 기준 주 통계 검정 (`employeeLevelStats`):** 직원별 평균 변화량을 먼저 집계해 `n = 434명` (`df = 433`) 기준 대응표본 t-test 실시 — 사전 `58.42` → 사후 `74.03`, 평균 변화 **`+15.61점`** (`SD 6.83`, `95% CI [14.97, 16.26]`, `t = 47.64`, **`p < 0.001`**, `Cohen's d_z = 2.29`).
    - **C. 개별 교육과정별 동일 참여자 분석 (`courseImpacts[].statTest`):** 과정 내 `(employeeId, courseId)` 중복 기록을 최신 유효 1건으로 자동 정리(`deduplicatePrePostRecords`)한 뒤 검정합니다.
  - **예외 처리 및 표기 교정:**
    - 표본 수 부족(`n < 5`), **분산 0(`diffSd === 0`, `zeroVariance = true`)**, 결측치, 중복 기록을 모두 안전 처리했습니다.
    - `p=<0.001` 표기를 **`p < 0.001`**로 전면 교정하고, 95% 신뢰구간 해석을 *"동일 조건에서 표본을 반복 추출해 추정할 때 모평균 변화를 포함하는 구간 추정치이며 개별 참여자의 변화 범위를 뜻하지 않음"*으로 정확화했습니다.

### ③ 교육 실무 적용률과 실제 유지율 완전 분리
- **문제 원인:** 90일 전체 응답 기준 실무 적용률(`115/235 = 48.9%`)을 90일 유지율로 표기했고, 시점별 응답 집단 구성을 구분하지 않았습니다.
- **수정 내용 (`src/lib/learning-impact.ts`, `LearningImpactView.tsx`, `hrd-agent.ts`, `report-generator.ts`, PDF):**
  - **① 전체 응답 기록 기준 실무 적용률 (`timelineSeries`):**
    - 종료 +7일: **71.3%** (`419/588건`, 고유 직원 348명)
    - 종료 +30일: **62.7%** (`306/488건`, 고유 직원 320명)
    - 종료 +90일: **48.9%** (`115/235건`, 고유 직원 195명) — *적용률로 명확히 표기*
  - **② 3시점 동일 표본 추적 분석 (`matchedCohortSummary`):** `employeeId::courseId`가 7·30·90일 모두 응답한 **78건(고유 직원 71명)** — 7일 **76.9% (`60/78`)** → 30일 **64.1% (`50/78`)** → 90일 **43.6% (`34/78`)**.
  - **③ 실제 실무 적용 유지율 (`retentionAnalysis`):** 30일 적용 응답(`306건`) 중 90일에도 응답한 **81건**을 분모로, 90일에도 계속 적용 중인 **44건**을 분자로 계산 → **실제 유지율 54.3% (`44/81건`)**. 90일 미도래(`140건`) 및 90일 도래 후 미응답 이탈(`85건`)은 절대 미적용자로 치환하지 않고 별도 표시하며, 교육과정별 유지율 테이블을 추가했습니다.
  - 화면(`LearningImpactView.tsx`)에 **전체 응답 ↔ 동일 표본(78) 전환 토글**, 90일 적용률 vs 실제 유지율 별도 KPI 카드, 분자/분모 표시, 표본 구성 변화 주의 안내를 구현했습니다.

### ④ 신규 교육과정 ↔ AI Practice Lab 실제 연동 수정
- **문제 원인:** `LearnOpsContext.submitPracticeAttempt`가 항상 `task.relatedCourseId`를 고정 저장하고 있었으며, 기존 통합 테스트가 신규 과정 ID를 수동 삽입하는 방식이었습니다.
- **수정 내용 (`types.ts`, `practice-lab.ts`, `LearnOpsContext.tsx`, `CourseBuilderView.tsx`, `CoursesView.tsx`, `PracticeLabView.tsx`):**
  - `Course.linkedPracticeTaskIds?: string[]` 및 `PracticeSubmission.enrollmentStatusAtSubmit?: "배정·수강중" | "자율실습(미배정)"` 추가.
  - **다대다 연결 UI:** `CourseBuilderView`와 `CoursesView`(신규 등록·수정 모달)에서 기존 실습 과제를 복수 선택·연결 가능(역량 기반 추천 과제 자동 선택).
  - **실제 참여 과정 ID 저장 (`buildPracticeSubmissionRecord` / `resolvePracticeSubmissionContext`):** 교육생 제출 시 실제 배정·참여 중인 과정(예: `CRS-033`)이 자동 선택되며, 복수 연계 시 드롭다운 선택 가능. 시도 차수(`attemptNumber`)를 `(employeeId, courseId, taskId)` 단위로 격리해 기존 과정과 신규 과정 이력 혼용을 차단했습니다.
  - **미배정 교육생 기준 명확화:** 미배정 과제 제출 시 `'자율실습(미배정)'`으로 분리 기록하며, 과정별 참여율 분자(`enrolledParticipants / enrolled`)에 혼입하지 않고 `selfDirectedParticipants`로 별도 집계합니다.
  - **브라우저 12단계 통합 검증:** `CoursesView` 출결 드로어에서 일괄 출석·이수·전후평가 반영 및 과정 종료, `LearningImpactView`에서 신규 과정의 참석자 우선 선택 및 후속 설문 등록·재계산·보고서 생성까지 **실제 브라우저 클릭으로 완주**했습니다.

### ⑤ 검증판 교육 효과 분석 PDF 보고서 개선 (`LearnOps_Learning_Impact_Report_Verified.pdf`)
- `896명` 오류 및 `p=<0.001`, `"100% 일치"` 단정 문구 완전 제거.
- 고유 직원(`434명`, `+15.61점`) vs 대응 기록(`896건`, `+15.97점`, 군집 부트스트랩 95% CI) 분리, **전체 응답 vs 3시점 동일 표본(78건) 이중선 SVG 비교 차트** 추가, 90일 적용률(`48.9%`) vs 실제 유지율(`54.3%`, `44/81건`) 및 미응답 이탈(`85건`) 분리.
- Page 5(실제 유지율 과정별 표 + 미적용 원인 + ROI 3시나리오) 및 Page 6(응답률/선택 편향/인과 한계 + **HRD 실무용 6열 후속 교육 제안 표: 발견된 문제 / 데이터 근거 / 개선 대상 / 구체 실행 방법 / 권장 시점 / 개선 후 확인 KPI**) 밀도를 균형화해 하단 과도한 여백을 제거했습니다.
- Chrome `--no-pdf-header-footer` 플래그를 적용해 브라우저 기본 날짜/로컬 경로 바닥글을 완전 제거하고 **6페이지 전 페이지 이미지 렌더링 육안 검증**을 완료했습니다.

---

## 2. 추가 오류 15개 항목 전수 점검 결과

| # | 점검 항목 | 점검 결과 및 발견된 문제 | 원인 및 해결 조치 |
|---|---|---|---|
| 1 | **건수와 인원수 혼용** | 사전·사후 `896건`을 `896명`으로 표기; Overview 미이수 `건수` 카드에 실인원 미표기 | 고유 직원 `434명` vs 대응 기록 `896건` 전면 분리; Overview에 `미이수 건수(건)` + `실인원 N명` 병기 (`analytics.ts`, `OverviewView.tsx`) |
| 2 | **연인원과 실인원 혼용** | Overview `1인당 교육 비용`이 실제로는 참석 건수(연인원) 기준 | `참석 1건당 교육비 (집행액 ÷ 참석 건수(연인원))`으로 라벨·산식 명확화 (`OverviewView.tsx`) |
| 3 | **퍼센트(%)와 퍼센트포인트(%p) 혼용** | Overview Q3→Q4 이수율 변화 및 PDF 자동화 경험률 변화 검증 | 이수율·자동화 경험률·감쇠 기준 모두 `%p`로 통일 확인 |
| 4 | **결측치의 0점 처리** | `learning-impact.ts`의 `avgWeeklySavedMinutes`가 결측 `null`/`undefined`를 `?? 0`으로 평균에 포함 | 유효 숫자(`typeof v === "number"`)만 평균 계산하도록 수정; Skill Gap 미평가자(38명)는 0점/부족 분류 차단 유지 |
| 5 | **미래 시점 데이터 포함** | `data-validation.ts` 업로드 검증에서 `submittedDate > referenceDate` 미래 후속 설문 검증 누락; `LearnOpsContext.recordFollowupSurvey`에도 미래일 가드 보강 필요 | 업로드 검증 및 직접 등록 양쪽에서 `submittedDate > referenceDate` 명시 차단 추가 (Test #72 검증) |
| 6 | **중복 응답 및 중복 등록** | `data-validation.ts`가 업로드 파일 내부 중복만 검사하고 기존 DB와의 중복 후속 설문/만족도 설문을 미차단; `prePostAssessments` 중복 `(emp, course)` 정리 부재 | `existingFollowupKeys`/`existingSurveyKeys` 대조 차단 추가, `deduplicatePrePostRecords` 및 `filterValidFollowupsByDate` 중복 정리 추가 (Test #63, #72) |
| 7 | **교육 취소자와 미참여자 포함 여부** | `LearnOpsContext.createFollowupTargetsForCourse`가 미참석 `status === "신청"` 인원까지 후속 설문 대상에 포함 | `status === "참석"` 또는 `completionStatus === "이수"` 실제 참여자만 대상 추출하도록 수정 (`LearnOpsContext.tsx`) |
| 8 | **교육과정 필터 변경 시 KPI 불일치** | `OverviewView.tsx`에서 `practiceSummary`가 `filters`를 전혀 받지 않았고, `impactSummary`도 `courseId`를 전달하지 않음 | `summarizePracticeLabAnalytics(ds, { department, rank, courseId })` 확장 및 `OverviewView` 양쪽 필터 연동 (Test #70 + 브라우저 검증) |
| 9 | **부서 및 직급 필터 적용 오류** | Overview 2.0 스트립의 실습 지표가 부서·직급 필터 변경에 반응하지 않던 문제 | `OverviewView`에서 부서=`IT` 변경 시 1.0·2.0 KPI 동시 갱신 확인(브라우저 검증 PASS) |
| 10 | **사전·사후 분석 표본 불일치** | `aiSpecificMetrics`가 사전/사후 평균을 각각 독립된 비결측 집합에서 계산; `LearningImpactView` 직접 등록 직원 목록이 `slice(0, 40)`으로 잘려 신규 과정 수강생 누락 | `pairedMetricMean`으로 사전·사후 모두 존재하는 대응 기록 기준 일치; 후속 설문 등록 드롭다운에 선택 과정 참석자 우선 표시 |
| 11 | **가중평균과 단순평균 혼용** | `skill-gap.ts`의 `departmentSummary` 평균이 12개 역량 셀의 단순평균이었음(`orgSummary`는 `assessedCount` 가중평균) | `departmentSummary`도 `assessedCount` 가중평균으로 통일 (`skill-gap.ts`, Test #74) |
| 12 | **ROI 계산 단위 및 산식 오류** | `report-generator.ts`가 `learning-impact` 보고서 ROI 시뮬레이션의 `participants`에 `896`(대응 기록 건수)을 넣어 중복 절감 위험 발생; `learning-impact.ts` 추정 비용편익도 30일 응답 건수 기준 | 보고서 ROI를 단일 대표 과정 고유 인원(60명) 기준으로 통일하고, 비용편익 추정치도 30일 고유 응답 직원(`uniqueFu30Emps`) 기준으로 수정 |
| 13 | **교육생 권한별 데이터 노출** | `PracticeLabView` 교육생 모드, `CoursesView` 교육생 모드, `runLearnerAssistant` 점검 | 본인 제출·수강 기록만 표시되고 타인 실습·역량·설문 조회 차단 유지 확인 (Test #50 + 브라우저 교육생 모드 검증) |
| 14 | **AI Agent 답변과 대시보드 수치 불일치** | 기존 에이전트가 `896명`, `p=<0.001`, 90일 적용률을 유지율로 답변하던 문제 | `hrd-agent.ts`를 `employeeLevelStats(434명, +15.61점, p < 0.001)` + `recordLevelStats(896건, +15.97점)` + `retentionAnalysis(54.3%)`로 완전 동기화 (Test #73) |
| 15 | **PDF와 프로그램 수치 불일치** | 기존 PDF에 `896명`, `p=<0.001`, `CRS-005` 사분면 예시 오기재, 브라우저 바닥글 노출 | `generate_learning_impact_pdf.py`를 웹 엔진과 동일한 수식으로 전면 재구현, 사분면 예시 동적 추출, `--no-pdf-header-footer` 적용 및 6페이지 육안 검증 완료 |

### 실제 브라우저 E2E 중 추가 포착·해결한 2건
1. **일괄 전후평가 분산 0 문제:** `batchCompleteCourseEnrollments`에서 사전·사후에 동일 지터를 더해 분산 0(`zeroVariance = true`)이 발생하고 UI가 이를 `"표본 부족"`으로 표기하던 문제를, 서로 다른 개인차 분산 적용 + UI에 `"분산 0 · 검정 불가"` 별도 라벨 분기로 수정했습니다.
2. **자동 배정 토스트 건수 표시 오류:** `autoAssignTargets`의 React 상태 업데이터 내부 변수 참조로 배정 성공 후 토스트에 `"0명"`이 표시되던 문제를 업데이터 외부 사전 계산으로 수정했습니다.

---

## 3. 실제 실행 검증 요약 (2.0.2-release 최종)

| 검증 항목 | 실행 명령 / 환경 | 결과 |
|---|---|---|
| **TypeScript 엄격 타입 검사** | `npx tsc --noEmit` | **PASS (오류 0건)** |
| **자동 테스트 (Vitest)** | `npm test` (`tests/learnops.test.ts` 35 + `tests/learnops_v2.test.ts` 60) | **95 / 95 PASS** (기존 85건 유지 + 신규 회귀 10건) |
| **에이전트 질의 시나리오** | 1.0 32건 + 2.0 32건 + ROI 회귀 | **64 / 64 PASS (+ROI 회귀 PASS)** |
| **프로덕션 빌드** | `npm run build` (`next build`) | **PASS** (Next.js 15.5.31) |
| **교육 효과 분석 PDF 생성 및 육안 검수** | `scripts/generate_learning_impact_pdf.py` (`reports/LearnOps_Learning_Impact_Report.pdf`) | **PASS (6페이지 전 페이지 이미지 확인, 보수적 ROI 회수 불가 + 참고 6.4개월 반영)** |
| **브라우저 사용자 조작 E2E** | `http://127.0.0.1:3308` (`1440×900` & `390×844`) | **PASS (콘솔 에러 0건, ROI·모의평가 분리·필터 3종·대용량 CSV 58.11MB 저장 초과 알림·기존 회귀 완료)** |

---

## 4. 남아 있는 한계 (투명 고지)
- **로컬 규칙 기반 엔진:** AI HRD Agent와 AI Practice Lab 평가는 유료 외부 LLM 없이 실행되는 결정론적 규칙 엔진이며, 의미적 타당성과 사실 정확성은 담당자 검토 단계로 분리되어 있습니다.
- **가상 데이터 및 관찰 연구 한계:** 무작위 대조군(RCT)이 없는 단일집단 전후 비교 및 자기보고 합성 데이터이므로 교육만의 순수 인과 효과를 증명하지 못합니다.
- **표본 크기 및 응답 이탈:** 3시점 동일 표본(`78건`)과 실제 유지율 분모(`81건`)는 상대적으로 소규모이며, 30일 응답률(`26.8%`) 및 90일 도래 미응답 이탈(`85건`)에 따른 선택 편향 가능성이 존재합니다.
- **클라이언트 데모 상태:** 데이터 변경은 브라우저 `localStorage`에 저장되며 실제 외부 이메일 발송이나 서버 인증은 수행하지 않습니다.
