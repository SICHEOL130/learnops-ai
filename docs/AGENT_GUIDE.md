# AI HRD Agent 2.0 및 업무 흐름 설명서 (`AGENT_GUIDE.md`)

> **투명성 고지:** 본 플랫폼의 기본 에이전트는 외부 유료 LLM API를 사용하지 않는 **로컬 결정론적 규칙 기반 분석 엔진**(`executionMode: "local_deterministic_rules"`, `externalLlmConnected: false`)입니다. 라이브 생성형 AI 추론과 혼동되지 않도록 UI와 응답 JSON에 실행 모드를 명시합니다.

## 1. 내장 18종 분석 도구 (1.0 12종 + 2.0 확장 6종)

| # | 도구 식별자 (`tool`) | 한글명 | 수행 역할 |
|---|---|---|---|
| 1 | `query_training_data` | 교육 데이터 조회 도구 | 임직원·과정·신청·경보 요약 조회 및 범위 외 질의 방어 |
| 2 | `analyze_completion_rate` | 교육 이수율 분석 도구 | 전체·부서별 이수율 비교, Q3→Q4 변화량 계산 |
| 3 | `find_incomplete_learners` | 미이수자 탐색 도구 | 공통 엔진(`selectMandatoryReminderTargets` / `selectHistoricalIncompleteSummary`)으로 진행중 리마인드 대상과 과거 종료 기록 분리 조회 |
| 4 | `detect_participation_anomalies` | 참여율 이상 탐지 도구 | 9종 운영 경보(D-3 마감, 만족도 하락, 노쇼, 정원 초과 등) 탐지 |
| 5 | `recommend_courses` | 개인별 교육 추천 도구 | 역량 갭·필수·관심사·일정 충돌 반영 100점 추천 |
| 6 | `analyze_surveys` | 만족도 및 주관식 설문 분석 도구 | 과정·강사·부서별 평점 및 7개 영역 키워드 분류 |
| 7 | `detect_schedule_conflicts` | 교육 일정 충돌 탐색 도구 | 비이러닝 활성 과정 간 시간 중첩 및 중복 신청자 탐지 |
| 8 | `draft_reminder_email` | 교육 안내 메일 작성 도구 | 과정별 개별 초안(`per_course`) 및 개인별 통합 초안(`per_employee`) 생성, 전체 대상 목록(`allTargets`)과 미리보기(`previewTargets`) 분리 |
| 9 | `generate_report` | 운영·성과 보고서 생성 도구 | 8종 보고서(운영 5종 + 역량·실습·교육효과 3종) 초안 생성 (승인 필수) |
| 10 | `design_course_blueprint` | 교육과정 기획 도구 | 커리큘럼·실습·평가·공지문 생성 및 시간 합계 검증 |
| 11 | `analyze_dept_competency` | 부서별 교육 역량 현황 분석 도구 | 진행중 필수교육 부서별 미이수 분포 및 취약 영역 집계 |
| 12 | `analyze_training_budget` | 교육 예산 분석 도구 | 전체 집행률 및 배정 초과 과정 탐지 |
| 13 | `analyze_skill_gap` | 조직·부서·직급 역량 격차 분석 도구 (2.0) | 12대 역량 현재 vs 목표 격차, 미평가자 제외 및 우선순위 점수 산출 |
| 14 | `plan_quarterly_curriculum` | 역량 기반 분기 교육계획 도구 (2.0) | 역량 격차 최우선 영역 기반 AI Course Builder 설계안 프리셋 자동 생성 |
| 15 | `analyze_practice_lab` | AI 실습 성과·취약점 분석 도구 (2.0) | 22개 과제 제출 현황, 취약 Rubric, 반복 실수 Top 및 재실습 점수 향상 분석 |
| 16 | `analyze_learning_impact` | 교육 효과·실무 적용·ROI 분석 도구 (2.0) | 고유 직원 vs 대응 기록 분리 통계, 7·30·90일 적용률·동일 표본·실제 유지율, ROI 회수 가능 여부 판정 |
| 17 | `recommend_followup_courses` | 확대·후속 교육 추천 도구 (2.0) | 2×2 매트릭스 우수 과정 추출 및 미적용 원인별 후속 교육과정 제안 |
| 18 | `run_cross_domain_analysis` | 역량×실습×효과 교차 복합 분석 도구 (2.0) | 역량 저조 & 교육 효과 저조 부서, 고만족·저실습 괴리 과정 교차 탐지 |

## 2. 검증된 질의 시나리오 및 승인 게이트
- **검증 시나리오 64건 (+ROI 회귀):** 기존 운영 질의 32건 + 2.0 신규 질의 32건(역량 8 · 실습 7 · 교육 효과 9 · 복합 교차 5 · 범위 외 방어 3) 및 ROI 회수 기간 일관성 검증을 자동 테스트로 유지합니다.
- **미이수자 리마인드 Human-in-the-Loop 흐름:**
  1. **공통 대상자 판정 (`selectMandatoryReminderTargets`):** 기준일(`referenceDate`)과 리마인드 창(`D-N`)을 기준으로 종료 과정·마감 경과·취소·이수 완료·비활성 직원·부적격 대상·기발송 중복을 제외하고 진행 중인 마감 전 대상만 추출합니다(`245건 / 직원 203명`).
  2. **과정별/개인통합 초안 분리 (`draft_reminder_email`):** 각 과정의 실제 제목·마감일·미이수 사유·남은 수료 조건·참여 방법·상세 페이지 링크(`#courses/<courseId>`)를 분리 생성하며, 복수 과정 미이수자(40명)를 위한 개인별 통합 안내도 선택할 수 있습니다.
  3. **전체 대상 확인 및 실시간 재검증 승인 (`reverifyAndApproveMandatoryBatch`):** 화면 미리보기(8건)와 별개로 **[전체 대상자 목록]**을 제공하며, 승인 시 **전체 유효 대상(`allTargets`)**을 최신 이수 상태 기준으로 재검증해 0건이면 차단하고, 유효 전체 대상의 중복 방지 키를 일괄 저장합니다.
- **데이터 출처 경고:** 분석 대상에 자동 생성 모의 평가(`isSimulated: true`)가 포함된 경우 에이전트 응답의 `확인된 사실(Facts)` 영역에 해당 출처 주의 안내를 함께 출력합니다.
