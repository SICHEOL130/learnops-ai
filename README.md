# LearnOps AI 2.0

**AI 기반 기업 교육 운영 자동화 및 학습 성과 분석 플랫폼**

기업 교육의 필요성을 진단하고 교육과정 운영과 실무 실습을 지원하며, 교육 이후 구성원의 역량 변화와 실제 업무 적용 여부를 분석하는 개인 프로젝트입니다.

[교육 효과 분석 보고서 PDF](./reports/LearnOps_Learning_Impact_Report.pdf) · [교육 운영 보고서 PDF](./reports/LearnOps_Monthly_Report_Sample.pdf) · [주요 실행 화면](#2-20-핵심-기능-및-실제-실행-화면) · [프로젝트 검증 결과](#5-문제-발견-및-개선-과정) · [로컬 실행 방법](#8-로컬-실행-방법)

---

<p align="center">
  <img src="./docs/screenshots/01_overview.png" alt="LearnOps AI 2.0 교육 운영 및 학습 성과 통합 대시보드 실행 화면" width="100%" />
</p>

> 모든 화면과 수치는 재현 가능한 시드로 생성한 가상 기업 합성 데이터(임직원 520명, 교육과정 32개)에서 실시간 집계된 분석 사례이며, 실제 기업의 운영 실적이나 공식 내부 시스템이 아닙니다.

---

## 1. 프로젝트 배경 및 차별성

기존 기업용 학습관리시스템(SAP SuccessFactors Learning, Cornerstone, Docebo, Degreed, 360Learning 등)의 기능을 조사하고 HRD 운영 담당자의 반복 업무를 분석한 결과, 교육 신청·출결·이수·미이수자 안내 같은 운영 관리 기능과 역량 진단·실습·교육 효과 측정이 분절되어 운영되는 경우가 많았습니다.

LearnOps AI 1.0에서 교육 운영 자동화와 승인 기반 안내 워크플로우를 구축한 데 이어, **LearnOps AI 2.0**은 교육 전·중·후의 데이터를 하나의 업무 흐름으로 연결해 다음 세 가지 질문에 데이터 기반으로 답하는 데 중점을 두었습니다.

1. **어떤 교육이 필요한가? (교육 전 · 진단)**  
   조직과 개인의 현재 역량을 진단하고 부서·직급별 요구 역량과 비교하여 교육 우선순위와 대상자를 도출합니다.
2. **교육을 통해 실제로 무엇을 배웠는가? (교육 중 · 실습)**  
   실무형 AI 활용 과제와 평가 기준(Rubric)을 통해 학습 결과를 확인하고 구체적인 피드백과 재실습을 지원합니다.
3. **교육 이후 업무 방식이 어떻게 달라졌는가? (교육 후 · 성과)**  
   교육 전후 역량 변화, 7일·30일·90일 실무 적용률, 실제 적용 유지율 및 가정 기반 투자 효과를 분석해 후속 교육 방향을 제안합니다.

```text
[교육 전] Skill Gap Intelligence (부서·직급·개인 역량 격차 진단 및 우선순위 산출)
   ↓
[기획·배정] AI Course Builder (맞춤 과정 설계·실습 과제 연결) → Training Management (승인 기반 배정·출결·이수)
   ↓
[교육 중] AI Practice Lab (22개 실무 과제 수행 → 규칙 기반 Rubric 피드백 → 재실습 비교 → 관리자 검토)
   ↓
[교육 후] Learning Impact Analytics (전후 통계 검정 → 7·30·90일 적용률·유지율 분석 → 2×2 매트릭스·ROI → 후속 교육 제안)
```

---

## 2. 2.0 핵심 기능 및 실제 실행 화면

### 2-1. Skill Gap Intelligence — 조직 및 개인 역량 격차 분석

교육 담당자가 부서·직급·개인 단위의 역량 현황을 직무 목표와 비교해 우선적으로 개설해야 할 교육과정을 도출하는 모듈입니다.

- **12대 표준 역량 진단:** 생성형 AI 활용 능력, 프롬프트 설계, AI 에이전트 활용, 업무 자동화, 데이터 분석, Excel 활용, 데이터 시각화, 보고서 작성, 커뮤니케이션, 리더십, 문제 해결, 디지털 도구 활용(0~100점)
- **정합성 원칙:** 목표 역량 충족 시 부족 점수가 음수가 되지 않도록 `max(0, target - current)`로 계산하며, 미평가 직원(38명)을 역량 부족자로 자동 분류하지 않습니다.
- **교육 우선순위 산출:** 목표 대비 부족 점수, 미도달 인원 비율, 직무 중요도, 조직 전략 우선순위, 연계 교육 미이수율을 0~100으로 정규화한 뒤 관리자 설정 가중치로 합산합니다.
- **실행 연계:** Heatmap 셀 클릭 시 우선순위 산출 근거와 미도달 대상자를 확인하고, 곧바로 AI Course Builder 기획안 생성·Excel 다운로드·담당자 승인 기반 모의 배정으로 연결합니다.

<p align="center">
  <img src="./docs/screenshots/11_skill_gap_dashboard.png" alt="Skill Gap Intelligence 조직 역량 진단 대시보드 및 부서별 12대 역량 격차 Heatmap" width="100%" />
</p>

<details>
<summary>역량 격차 우선순위 근거·배정 패널 및 개인별 역량 프로필·학습 로드맵 화면 보기</summary>

<br/>

**우선순위 산출 근거 · 과정 기획 연계 · 승인 기반 배정 패널**
<p align="center">
  <img src="./docs/screenshots/12_skill_gap_heatmap.png" alt="부서별 역량 격차 우선순위 산출 근거 및 배정 패널" width="100%" />
</p>

**개인별 역량 분석 (직무 목표 대비 Radar Chart · 강약점 · 3단계 학습 로드맵)**
<p align="center">
  <img src="./docs/screenshots/13_skill_gap_individual.png" alt="개인별 역량 프로필 레이더 차트 및 3단계 학습 로드맵" width="100%" />
</p>

</details>

---

### 2-2. AI Practice Lab — AI 실무 실습 및 피드백

단순 이론 수강에 그치지 않고, 실제 직무 시나리오 기반의 프롬프트 설계와 업무 자동화 기획을 직접 수행·개선하는 실습 모듈입니다.

- **22개 실무형 과제 (12개 카테고리):** 온보딩 안내 메일 작성, 만족도 데이터 분석, 월간 보고서 에이전트 설계, 개인정보 보호 기준, 회의록 의사결정 추출 등
- **로컬 규칙 및 Rubric 기반 평가:** 외부 유료 LLM을 호출하지 않는 결정론적 규칙·Rubric 엔진(과제 유형별 100점 체계)으로 필수 요소, 구조화 수준, 과제 무관 답변(10점 상한), 무의미 반복 입력(15점 상한), 상충 지시사항, 개인정보 노출 패턴(보안 0점)을 판정합니다. 의미적 타당성과 사실 정확성은 **담당자 검토 필요** 항목으로 분리합니다.
- **재실습 비교 및 과정 연계:** 최초 제출본과 재실습 결과를 항목별로 비교하며, 신규 교육과정과 기존 실습 과제를 다대다 연결해 정규 배정 수강생과 `자율실습(미배정)` 기록을 분리 집계합니다.

<p align="center">
  <img src="./docs/screenshots/14_practice_lab_task.png" alt="AI Practice Lab 실무 과제 안내 및 100점 평가 기준 Rubric 화면" width="100%" />
</p>

<p align="center">
  <img src="./docs/screenshots/15_practice_lab_feedback.png" alt="AI Practice Lab 로컬 규칙 기반 Rubric 평가 및 항목별 개선 피드백 화면" width="100%" />
</p>

<p align="center">
  <img src="./docs/screenshots/16_practice_lab_retry.png" alt="AI Practice Lab 최초 제출 대비 재실습 점수 및 항목별 변화 비교 화면" width="100%" />
</p>

---

### 2-3. Learning Impact Analytics — 교육 효과 및 실무 적용 분석

교육 종료 직후의 만족도 조사만으로는 파악하기 어려운 학습 변화, 현업 적용 지속성, 미적용 원인 및 투자 효과 시뮬레이션을 Kirkpatrick 4단계 프레임워크로 분석하는 본 프로젝트의 핵심 차별화 모듈입니다.

- **집계 단위 및 통계 분석 3단 분리:** 동일 직원의 복수 과정 참여가 포함된 대응 평가 기록(`896건`, 평균 `+15.97점`, 직원 단위 군집 부트스트랩 95% CI)과 중복을 제거한 **고유 참여 직원(`434명`, 평균 `+15.61점`, `df = 433`, `p < 0.001`, `Cohen's d_z = 2.29`)**, 개별 교육과정별 동일 참여자 검정을 명확히 구분합니다.
- **적용률과 실제 유지율 분리:** 7일(`71.3%`)·30일(`62.7%`)·90일(`48.9%`) 전체 응답 적용률, 세 시점에 모두 응답한 **동일 표본 78건 추적(`76.9% → 64.1% → 43.6%`)**, 30일 적용자 중 90일 재응답자 기준 **실제 30→90일 유지율(`54.3%`, `44/81건`)**을 분리 산출하며 미응답 이탈(`85건`)을 미적용으로 임의 치환하지 않습니다.
- **교육 효과 2×2 매트릭스 및 미적용 원인 분석:** 만족도와 30일 실무 적용률을 기준으로 우수 과정·실습 강화 필요·전달 개선 필요·전반 재검토 4사분면과 `데이터 부족 / 30일 미도래` 과정을 분리 분류하고, 6대 미적용 원인별 후속 교육과정을 제안합니다.
- **선택형 ROI 시뮬레이션:** 효과 지속 기간 내 누적 절감액이 투자비보다 작으면 **`효과 지속 기간 내 회수 불가`**로 판정하고, 효과가 지속된다는 추가 가정에 따른 이론적 회수 기간은 별도 참고 지표로만 표기합니다.
- **모의 평가 출처 관리:** 프로그램에서 명시적으로 생성한 모의 평가(`isSimulated: true`)는 직접 입력·업로드 데이터와 구분되며, 상단 필터(`전체 포함` / `자동 생성 모의 평가 제외` / `직접 입력·업로드만 분석`)로 실시간 재계산할 수 있습니다.

**교육 효과 분석 대시보드 (표본 분리 · Kirkpatrick 4단계 · 모의 평가 필터)**
<p align="center">
  <img src="./docs/screenshots/17_learning_impact_dashboard.png" alt="Learning Impact Analytics 교육 효과 분석 대시보드" width="100%" />
</p>

**교육 전후 통계 검정 (고유 참여 직원 434명 vs 대응 평가 기록 896건 분리)**
<p align="center">
  <img src="./docs/screenshots/25_learning_impact_prepost_chart.png" alt="교육 전후 통계 검정 고유 직원 대 대응 기록 분리 화면" width="100%" />
</p>

**시점별 실무 적용률 비교 그래프 (종료 7·30·90일 전체 응답 vs 3시점 동일 표본 78건)**
<p align="center">
  <img src="./docs/screenshots/26_learning_impact_timeline_chart.png" alt="7일·30일·90일 실무 적용률 비교 그래프 및 동일 표본 토글 화면" width="100%" />
</p>

**교육 만족도 × 30일 실무 적용률 2×2 매트릭스**
<p align="center">
  <img src="./docs/screenshots/18_learning_impact_matrix.png" alt="교육 효과 2x2 매트릭스 및 데이터 부족 과정 별도 분류" width="100%" />
</p>

**선택형 교육 투자 효과(ROI) 시뮬레이터 (기간 내 회수 가능 여부 판정 및 참고치 분리)**
<p align="center">
  <img src="./docs/screenshots/19_learning_impact_roi.png" alt="선택형 교육 투자 효과 ROI 시뮬레이션 및 회수 불가 판정 화면" width="100%" />
</p>

---

## 3. 대표 분석 보고서 (PDF)

| 보고서 | 파일 경로 | 구성 및 주요 내용 |
|---|---|---|
| **교육 운영 및 학습 효과 분석 보고서 (최신 · 6p)** | [`reports/LearnOps_Learning_Impact_Report.pdf`](./reports/LearnOps_Learning_Impact_Report.pdf) | 가상 임직원 520명, 교육과정 32개, 교육 기록 3,106건을 기반으로 교육 운영 현황, 부서별 역량 격차, AI 실무 실습 평가, 교육 전후 역량 변화, 현업 적용 유지율, ROI 시뮬레이션 및 차기 교육 운영안을 정리한 6페이지 보고서 |
| **월간 교육 운영 성과 보고서 (기존 · 2p)** | [`reports/LearnOps_Monthly_Report_Sample.pdf`](./reports/LearnOps_Monthly_Report_Sample.pdf) | 전체 이수율·만족도·예산 집행률 요약, 부서별 이수 현황, 운영 경보 및 우선순위 개선 과제 |

**교육 운영 및 학습 효과 분석 보고서 — 주요 분석 내용**
- 교육 운영 현황 및 주요 성과 분석
- 부서별 역량 격차 및 교육 수요 진단
- 미이수자 관리 및 AI 실무 과제 평가
- 교육 전후 통계 분석 및 교육 효과 매트릭스
- 교육 종료 7일·30일·90일 후 현업 적용 추적
- 교육 투자수익률 시뮬레이션
- HRD 에이전트 분석 결과 기반 후속 운영 제안

**보고서 1페이지 미리보기 (클릭 시 전체 6페이지 PDF 열기)**

<p align="center">
  <a href="./reports/LearnOps_Learning_Impact_Report.pdf">
    <img src="./docs/screenshots/report_preview_page1.png" alt="LearnOps AI 2.0 교육 운영 및 학습 효과 분석 보고서 1페이지 미리보기" width="88%" />
  </a>
</p>

---

## 4. 데이터 규모 및 대표 분석 결과

아래 수치는 최종 소스코드와 원본 시드 데이터(`src/data/seed-dataset.json`, 기준일 `2026-12-28`)에서 동적으로 산출된 **가상 기업 합성 데이터 분석 사례**입니다. 실제 기업에서 달성한 성과가 아닙니다.

### 프로젝트 데이터 및 검증 규모

| 구분 | 항목 | 규모 | 비고 |
|---|---|---:|---|
| **운영 데이터 (1.0)** | 가상 임직원 | 520명 | 9개 부서 · 5개 직급 · 신입사원 포함 |
| | 교육과정 | 32개 | 필수·선택 · 오프라인·블렌디드·실시간·이러닝 |
| | 교육 신청 및 이수 기록 | 3,106건 | 유효 신청 2,997건 · 취소 109건 |
| | 만족도 설문 | 1,231건 | 정량 4개 척도 + 주관식 7개 영역 분류 |
| **성과·역량 데이터 (2.0)** | 직무별 역량 목표 데이터 | 540건 | 9개 부서 × 5개 직급 × 12대 역량 |
| | 개인별 역량 평가 기록 | 1,432건 | 3개 분기(Q2~Q4) · 최신 참여 482명 / 미참여 38명 |
| | AI 실무 실습 과제 | 22개 | 12개 실무 카테고리 · 유형별 100점 Rubric |
| | 실습 제출 기록 | 1,350건 | 참여 407명 · 재실습 비교 로그 포함 |
| | 사전·사후 평가 기록 | 1,108건 | 대응 896건 · 사전만 146건 · 사후만 66건 |
| | 교육 후속 설문 | 1,311건 | 종료 후 7일·30일·90일 시점 통제 적용 |
| **자동화·보고서·검증** | 업무 자동화 워크플로우 | 6종 | 승인 게이트 · 중복 방지 키 · 실패 단계 재시도 |
| | 교육 및 분석 보고서 | 8종 | 운영 5종 + 역량·실습·교육효과 3종 |
| | 자동 테스트 (`npm test`) | 95개 통과 | 1.0 35개 + 2.0 35개 + 검증 회귀 15개 + 릴리즈 회귀 10개 |
| | AI Agent 질의 시나리오 | 64개 검증 | 기존 32개 + 2.0 신규 32개 (+ROI 회귀 검증) |

### 대표 분석 결과 (합성 데이터 기준)

| 분석 영역 | 지표 | 결과값 | 집계 기준 및 해석 주의 |
|---|---|---:|---|
| **사전·사후 평가 (L2)** | 고유 평가 참여 직원 | **434명** | 전체 임직원 520명 중 사전·사후 모두 응시한 중복 제거 실인원 |
| | 사전·사후 대응 평가 기록 | **896건** | 25개 분석 과정의 과정×참여자 대응 기록 (반복 관측 포함) |
| | 고유 직원 기준 평균 점수 변화 | **+15.61점** | 직원별 평균 변화량 기준 대응표본 t-test (`p < 0.001`, 95% CI `[14.97, 16.26]`, 대응 기록 기준 `+15.97점`) |
| **실무 적용률 (L3)** | 교육 종료 7일 후 실무 적용률 | **71.3%** | 전체 유효 응답 `419 / 588건` 기준 (시점별 응답 집단 상이) |
| | 교육 종료 30일 후 실무 적용률 | **62.7%** | 전체 유효 응답 `306 / 488건` 기준 (30일 응답률 `26.8%`) |
| | 교육 종료 90일 후 실무 적용률 | **48.9%** | 전체 유효 응답 `115 / 235건` 기준 (**적용률 지표**, 유지율과 구분) |
| **추적·유지율 (L3)** | 3시점 동일 표본 추적 분석 | **78건** | 7·30·90일 모두 응답한 동일 표본(고유 직원 71명): `76.9% → 64.1% → 43.6%` |
| | 실제 30→90일 실무 적용 유지율 | **54.3%** | 30일 적용자 중 90일 재응답자 기준 `44 / 81건` (90일 미도래 140건 · 도래 미응답 이탈 85건 별도 분리) |

---

## 5. 문제 발견 및 개선 과정

개발 및 독립 검증 단계에서 확인된 데이터 집계 오류와 운영 예외 상황을 실제로 수정하고 회귀 테스트로 고정했습니다.

| 사례 | 발견된 문제 | 개선 조치 | 검증 결과 |
|---|---|---|---|
| **사례 1. 교육 안내 대상 선정 오류** | 필수교육 미이수자 리마인드 추출 시 이미 종료된 과정 310건이 포함되어 총 555건이 잘못 조회됨 | 진행 상태·마감일·취소·이수·비활성·기발송 중복을 제외하는 공통 판정 엔진으로 통합 | 진행 중 마감 전 유효 미이수 기록 **245건**과 고유 대상 직원 **203명** 정확 구분 |
| **사례 2. 승인 대상 누락** | 에이전트 승인 처리 시 미리보기 목록(8건)만 처리되어 나머지 대상자가 누락되는 문제 | 화면 미리보기(`previewTargets`)와 실제 전체 대상(`allTargets`)을 완전 분리하고 승인 직전 최신 이수 상태 재검증 추가 | 전체 유효 대상 일괄 승인 처리, 전체 중복 방지 키 저장 및 0건 승인 차단 검증 |
| **사례 3. 평가 참여 인원 중복 집계** | 동일 직원의 복수 과정 참여가 포함된 대응 평가 기록 896건을 참여 인원 896명으로 표기함 | 고유 참여 직원 수(`434명`), 대응 평가 기록 수(`896건`), 비동일 제외(`사전만 146건·사후만 66건`)를 전역 분리하고 직원 단위 통계 검정 적용 | 대시보드·AI Agent·보고서·PDF 전 구간에서 인원수와 기록 건수 일관 분리 |
| **사례 4. 교육 효과 분석 개선** | 시점별 응답자 구성이 다른 90일 적용률(`48.9%`)을 90일 유지율로 혼용해 단순 비교함 | 3시점 동일 표본 추적(`78건`)과 실제 30→90일 유지율(`44/81 = 54.3%`)을 신설하고 90일 미응답 이탈(`85건`)을 미적용으로 치환하지 않도록 분리 | 적용률·동일 표본·실제 유지율 3종 지표를 화면 토글과 PDF 이중선 차트로 검증 |
| **사례 5. 투자 효과 분석 오류** | 보수적 시나리오(12주, 누적 절감 523만원 < 교육비 1,200만원, ROI -56.4%)에서 회수 기간이 `6.4개월`로 표시됨 | 누적 절감액이 투자비 이상일 때만 기간 내 회수 가능으로 판정하고, 미만 시 **`효과 지속 기간 내 회수 불가`** 표시 및 이론적 연장 회수 기간을 별도 참고치로 분리 | 투자비 0원·절감액 0원·종료 시점 일치 경계값 포함 대시보드·에이전트·보고서·PDF 기준 통일 |
| **사례 6. 모의 평가 데이터 구분** | 교육과정 일괄 종료 처리 시 생성된 가상 평가가 `isSimulated: false`로 저장되어 사용자 입력 데이터와 혼용됨 | 일괄 출석·이수 처리와 모의 평가 생성을 분리해 명시적 선택 시에만 `isSimulated: true`(출처: `자동모의생성`)로 생성하고 분석 포함·제외 필터 구현 | 기존 직접 입력·업로드 데이터 보존, 모의 평가 포함 시 경고 배너 및 3단 필터 재계산 검증 |

---

## 6. LearnOps AI 1.0과 2.0 비교

| 비교 항목 | LearnOps AI 1.0 | LearnOps AI 2.0 |
|---|---|---|
| **교육 운영 관리** | 과정·신청·출결·이수·예산·일정 충돌 관리 | 1.0 기능 유지 + 일괄 이수와 모의 평가 생성 분리 + 실습 과제 다대다 연결 |
| **안내 및 승인 자동화** | 6종 워크플로우, 과정별·개인별 초안, 재검증 승인 | 1.0 기능 유지 + 역량 격차 미도달 대상자 승인 기반 모의 배정 연계 |
| **AI HRD Agent** | 12종 분석 도구 (운영·안내·보고서·기획) | **18종 분석 도구** (역량·실습·교육효과·ROI·복합 교차 분석 확장) |
| **조직 역량 분석** | 부서별 필수 미이수 분포 수준 | **Skill Gap Intelligence** (12대 역량, 540개 목표, 정규화 우선순위, Heatmap·Radar·로드맵) |
| **실무형 AI 실습** | 미지원 | **AI Practice Lab** (12개 분야 22개 실무 과제, 배정/자율실습 분리) |
| **개인별 피드백** | 미지원 | 로컬 규칙 기반 100점 Rubric 항목별 피드백, 재실습 비교, 담당자 검토 분리 |
| **교육 사전·사후 분석** | 미지원 | 고유 직원(`434명`) t-test + 대응 기록(`896건`) 군집 부트스트랩 3단 분리 통계 |
| **교육 실무 적용률 분석** | 직후 만족도 설문 분석 중심 | 종료 후 7일·30일·90일 실무 적용률, 3시점 동일 표본(`78건`), 2×2 매트릭스, 미적용 원인 분석 |
| **교육 효과 유지율 분석** | 미지원 | 30일 적용자 중 90일 재응답자 기준 실제 유지율(`54.3%`) 및 미응답 이탈 분리 |
| **ROI 시뮬레이션** | 미지원 | 선택형 3시나리오 시뮬레이터, 기간 내 회수 불가 판정 및 참고치 분리 |
| **보고서 종류** | 5종 (운영 중심) + 월간 PDF 1종 | **8종** (운영 5종 + 역량·실습·교육효과 3종) + 대표 PDF 2종 |
| **자동 테스트 수** | 35개 통과 | **95개 통과** |
| **에이전트 질의 검증 수** | 32개 시나리오 | **64개 시나리오** (+ROI 회귀 검증) |

---

## 7. 전체 실행 화면 갤러리 (운영 · 자동화 · 교육생 · 데이터 관리)

<details>
<summary>나머지 전체 실행 화면 13장 펼쳐보기 (AI HRD Agent · Training Management · Course Builder · 교육생 모드 · Automation · Survey · Reports · Data Center)</summary>

<br/>

### AI HRD Agent 2.0 (복합 교차 질의 및 필수교육 리마인드 승인 흐름)
<p align="center"><img src="./docs/screenshots/21_ai_agent_v2_qa.png" alt="AI HRD Agent 2.0 복합 교차 분석 실행 화면" width="100%" /></p>
<p align="center"><img src="./docs/screenshots/03_hrd_agent.png" alt="AI HRD Agent 18종 도구 및 필수교육 리마인드 초안 생성 화면" width="100%" /></p>

### Training Management (과정 관리 및 일괄 이수·모의 평가 생성 분리)
<p align="center"><img src="./docs/screenshots/02_training_management.png" alt="Training Management 교육과정 목록 및 실습 연계 배지" width="100%" /></p>
<p align="center"><img src="./docs/screenshots/22_courses_sim_separation.png" alt="출결 드로어 일괄 이수 처리와 명시적 모의 평가 생성 분리 화면" width="100%" /></p>

### AI Course Builder (역량 격차 연계 과정 설계 및 실습 과제 연결)
<p align="center"><img src="./docs/screenshots/04_course_builder.png" alt="AI Course Builder 커리큘럼 설계 및 실습 과제 다대다 연결" width="100%" /></p>

### 교육생 모드 (Personalized Learning · Learning Assistant — RBAC 본인 데이터 격리)
<p align="center"><img src="./docs/screenshots/05_personalized_learning.png" alt="Personalized Learning 개인별 맞춤 교육 추천 화면" width="100%" /></p>
<p align="center"><img src="./docs/screenshots/06_learning_assistant.png" alt="Learning Assistant 본인 데이터 격리 학습 도우미 화면" width="100%" /></p>

### Automation Center · Survey Intelligence · Reports
<p align="center"><img src="./docs/screenshots/07_automation_center.png" alt="Automation Center 6종 반복 업무 자동화 워크플로우" width="100%" /></p>
<p align="center"><img src="./docs/screenshots/08_survey_intelligence.png" alt="Survey Intelligence 만족도 및 주관식 7개 영역 분석" width="100%" /></p>
<p align="center"><img src="./docs/screenshots/09_reports.png" alt="Reports 8종 운영 및 교육 효과 보고서 자동 생성 화면" width="100%" /></p>

### Data Center · 모의 데이터 경고 · 저장 용량 초과 알림
<p align="center"><img src="./docs/screenshots/10_data_center.png" alt="Data Center 11종 데이터 CSV/Excel 업로드 및 오류 검증" width="100%" /></p>
<p align="center"><img src="./docs/screenshots/20_learning_impact_followup.png" alt="부서별 30일 적용률 및 실무 미적용 원인·후속 교육 추천 화면" width="100%" /></p>
<p align="center"><img src="./docs/screenshots/23_impact_sim_warning.png" alt="Learning Impact Analytics 자동 모의 평가 포함 경고 배너 및 필터" width="100%" /></p>
<p align="center"><img src="./docs/screenshots/24_storage_quota_alert.png" alt="대량 데이터 추가 시 브라우저 localStorage 저장 용량 초과 경고 배너" width="100%" /></p>

</details>

---

## 8. 로컬 실행 방법

Node.js 20 이상 환경에서 외부 유료 API 키나 별도 데이터베이스 없이 로컬에서 바로 실행할 수 있습니다.

```bash
git clone https://github.com/SICHEOL130/learnops-ai.git
cd learnops-ai
npm ci
npm run dev
# 브라우저에서 http://localhost:3300 접속
```

검증 명령어:

```bash
npm run typecheck  # TypeScript 엄격 타입 검사
npm test           # Vitest 자동 테스트 95개 실행 (AI Agent 64개 시나리오 포함)
npm run build      # Next.js 프로덕션 빌드
```

---

## 9. 상세 기술 문서 및 저장소 구조

### 기술 문서

| 문서 | 경로 | 설명 |
|---|---|---|
| 시스템 아키텍처 | [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) | 2.0 계층 구조, 데이터 흐름 및 설계 원칙 |
| AI HRD Agent 가이드 | [`docs/AGENT_GUIDE.md`](./docs/AGENT_GUIDE.md) | 18종 결정론적 도구 명세, 64개 시나리오 및 승인 게이트 |
| 업무 자동화 가이드 | [`docs/AUTOMATION_GUIDE.md`](./docs/AUTOMATION_GUIDE.md) | 6종 워크플로우 대상 판정, 중복 방지 키 및 실패 재시도 |
| 역량 격차 분석 가이드 | [`docs/SKILL_GAP_GUIDE.md`](./docs/SKILL_GAP_GUIDE.md) | 12대 역량, 540개 목표, 정규화 우선순위 공식 및 미평가자 처리 |
| AI 실무 실습 가이드 | [`docs/PRACTICE_LAB_GUIDE.md`](./docs/PRACTICE_LAB_GUIDE.md) | 22개 과제, 유형별 100점 Rubric, 재실습 비교 및 담당자 검토 기준 |
| 교육 효과 분석 가이드 | [`docs/LEARNING_IMPACT_GUIDE.md`](./docs/LEARNING_IMPACT_GUIDE.md) | Kirkpatrick 4단계, 3단 통계, 적용률 vs 유지율, ROI 회수 판정 및 모의 평가 필터 |
| 데이터 사전 | [`docs/DATA_DICTIONARY.md`](./docs/DATA_DICTIONARY.md) | 11종 테이블 스키마, FK 관계 및 업로드 검증 규칙 |
| 테스트 검증 보고서 | [`docs/TEST_REPORT.md`](./docs/TEST_REPORT.md) | 95개 자동 테스트, 빌드, PDF 검수 및 실제 브라우저 검증 기록 |
| 변경 이력 | [`docs/CHANGELOG.md`](./docs/CHANGELOG.md) | 1.0 → 2.0 → 2.0.2-release 주요 변경 내역 |
| 상세 수정·전수 점검 기록 | [`docs/VERIFICATION_AND_FIXES.md`](./docs/VERIFICATION_AND_FIXES.md) | 15개 항목 전수 점검 및 최종 릴리즈 수정 상세 내역 |

### 저장소 구조

```text
learnops-ai/
├── src/
│   ├── app/                  # Next.js 15 App Router 엔트리 및 스타일
│   ├── components/           # AppShell 및 13개 운영·학습·분석 뷰 컴포넌트
│   ├── context/              # LearnOpsContext (전역 상태, localStorage 저장·용량 초과 감지)
│   ├── data/                 # seed-dataset.json (재현 가능한 가상 데이터셋)
│   └── lib/                  # 분석·자동화·역량·실습·교육효과·에이전트·보고서·검증 엔진
├── docs/
│   ├── screenshots/          # 실제 프로덕션 실행 화면 및 보고서 1페이지 미리보기
│   └── *.md                  # 아키텍처, 분석 방법론, 데이터 사전, 테스트 보고서
├── reports/
│   ├── LearnOps_Learning_Impact_Report.pdf   # 신규 교육 효과 분석 보고서 (6p)
│   └── LearnOps_Monthly_Report_Sample.pdf    # 기존 월간 교육 운영 보고서 (2p)
├── sample_data/              # 11종 CSV/Excel 샘플, 업로드 템플릿 및 오류 검증 파일
├── scripts/                  # 가상 데이터 생성, Excel 샘플 생성 및 PDF 렌더링 스크립트
├── tests/                    # Vitest 자동 테스트 (learnops.test.ts 35 + learnops_v2.test.ts 60)
├── package.json
├── package-lock.json
└── .gitignore
```

---

## 10. 프로젝트의 한계 및 실행 환경 고지

- **개인 포트폴리오 프로젝트:** 특정 기업의 공식 시스템이나 실제 협업 프로젝트가 아닌 개인 연구·개발 프로젝트입니다.
- **가상 기업 및 합성 데이터 기반:** 모든 임직원, 교육과정, 평가, 설문 데이터는 재현 가능한 시드로 생성된 가상 데이터이며 실제 개인정보나 기업 내부 데이터를 포함하지 않습니다.
- **로컬 무료 실행 및 규칙 기반 엔진:** 외부 유료 LLM API 없이 로컬에서 실행되며, AI HRD Agent(18종 도구)와 AI Practice Lab 평가는 결정론적 규칙·Rubric 엔진으로 동작합니다. 의미적 타당성과 사실 정확성은 담당자 검토 단계로 분리했습니다.
- **모의 발송 및 브라우저 로컬 저장:** 이메일·알림 발송은 실제 외부 전송이 아닌 시뮬레이션 기록 저장 방식입니다. 사용자 변경사항은 브라우저 `localStorage`에 저장되며, 저장 용량(약 5MB) 초과 시 상단 경고 배너와 토스트로 안내하고 현재 세션 분석을 유지합니다.
- **데모 역할 전환:** 상단의 운영 담당자 ↔ 교육생 전환은 체험용 클라이언트 상태 전환이며 실제 서버 기반 SSO·권한 인증 시스템이 아닙니다.
- **통계 및 ROI 해석 한계:** 무작위 대조군(RCT)이 없는 단일집단 전후 비교 및 자기보고 데이터이므로 교육 전후 변화를 교육만의 순수 인과 효과로 단정하지 않습니다. ROI 시뮬레이션 결과 역시 입력된 가정값에 따른 참고 추정치이며 실제 재무 성과를 보장하지 않습니다.
