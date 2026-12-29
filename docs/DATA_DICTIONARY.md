# Data Dictionary — LearnOps AI 2.0 데이터 스키마 및 관계 명세

> 모든 데이터는 `scripts/generate_synthetic_data.py` 및 `scripts/generate_v2_extension.py`로 재현 가능하게 생성된 **가상 데이터(시드 `20261228` / `20261229`)**입니다.

---

## 1. 엔터티 관계 및 참조 무결성

```text
employees (520명, PK: id)
 ├── enrollments (3,106건, FK: employeeId, courseId)
 ├── surveys (1,231건, FK: employeeId, courseId)
 ├── competencyAssessments (1,432건, FK: employeeId, period: Q2/Q3/Q4)
 ├── practiceSubmissions (1,350건, FK: employeeId, courseId, taskId)
 ├── prePostAssessments (1,108건, FK: employeeId, courseId)
 └── followupSurveys (1,311건, FK: employeeId, courseId, checkpointDays: 7|30|90)

courses (32개, PK: id, linkedCompetencies: CompetencyName[])
 ├── practiceTasks (22개, PK: id, FK: relatedCourseId, relatedCompetency)
 └── competencyTargets (540개, Key: department × rank × competency)
```

---

## 2. 11종 데이터 테이블 명세 (Data Center 업로드·다운로드 지원)

| # | 테이블 키 | 초기 규모 | 주요 컬럼 | 핵심 검증 규칙 |
|---|---|---:|---|---|
| 1 | `employees` | 520행 | `id`, `name`, `department`, `rank`, `jobRole`, `joinDate`, `isNewHire`, `isActive` | 사번 중복, 9개 부서명, 유효 날짜 |
| 2 | `courses` | 32행 | `id`, `title`, `category`, `startDate`, `endDate`, `deadlineDate`, `capacity`, `linkedCompetencies` | 시작일 <= 종료일, 정원 > 0 |
| 3 | `enrollments` | 3,106행 | `id`, `employeeId`, `courseId`, `enrolledDate`, `status`, `attendanceRate`, `score`, `completionStatus` | 미등록 사번/과정, 중복 신청, 부서 매칭, 0~100 범위 |
| 4 | `attendance` | 3,106행 | `employeeId`, `courseId`, `status`, `attendanceRate`, `score` | 출석률·점수 0~100 범위 |
| 5 | `completions` | 2,754행 | `employeeId`, `courseId`, `completionStatus`, `completedDate` | 허용 상태값(이수/미이수/진행중/취소) |
| 6 | `surveys` | 1,231행 | `id`, `courseId`, `employeeId`, `overallScore`, `usefulnessScore`, `instructorScore`, `recommendScore`, `comment` | 1~5점 범위, 유효 제출일 |
| 7 | `budgets` | 32행 | `courseId`, `budgetAllocated`, `budgetActual` | 금액 >= 0 |
| 8 | `competencyTargets` *(2.0)* | 540행 | `department`, `rank`, `competency`, `targetScore`, `importance`, `strategicPriority` | 12개 표준 역량명, 0~100점, 중요도 1~5 |
| 9 | `competencyAssessments` *(2.0)* | 1,432행 | `id`, `employeeId`, `period`, `assessedDate`, `scores`, `source` | 미등록 사번, 0~100점, 미응답 항목은 누락 유지 |
| 10 | `practiceSubmissions` *(2.0)* | 1,350행 | `id`, `taskId`, `employeeId`, `courseId`, `attemptNumber`, `submittedAt`, `submissionText`, `totalScore` | 미등록 사번/과제, 업로드 시 자동 Rubric 평가 |
| 11 | `followupSurveys` *(2.0)* | 1,311행 | `id`, `courseId`, `employeeId`, `checkpointDays`, `submittedDate`, `appliedToWork`, `applicationScore`, `weeklySavedMinutes`, `unappliedReasons` | 시점 7/30/90만 허용, **종료일 이전 제출 차단**, 1~5점, 음수 시간 차단 |

---

## 3. 의도적 분석 시나리오 내장 목록 (검증용)

- **인사팀 업무 자동화 역량 격차:** 목표 대비 20점 내외 부족, 미도달률 60%+
- **역량 평가 미참여 인원:** Q4 미평가 38명 + 항목별 부분 결측 (부족자 자동 분류 금지 검증)
- **목표 충족·초과 인원:** 115명+ 우수 역량 그룹 (음수 부족 점수 방지 검증)
- **고만족·저적용 과정:** `CRS-005`, `CRS-007`, `CRS-020`
- **시간 경과 효과 감쇠 과정:** `CRS-008` (7일 고적용 → 30일 중적용 → 90일 저유지)
- **사전·사후 비동일 참여자:** `CRS-007`, `CRS-009`, `CRS-012`
- **소표본·미도래 과정:** `CRS-025` (30일 응답 3건), `CRS-011`·`CRS-014` (12/28 기준 30일 미도래)
- **재실습 미개선 사례:** 18건 내외의 재시도 점수 비향상 기록
