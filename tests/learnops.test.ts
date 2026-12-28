import fs from "fs";
import path from "path";
import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";
import seedData from "../src/data/seed-dataset.json";
import { computeCompletionStatus, computeOverviewMetrics, DEFAULT_FILTERS, detectScheduleConflicts } from "../src/lib/analytics";
import {
  buildApprovedReminderDispatch,
  evaluateWorkflowRun,
  filterEmployeeDrafts,
  retryAutomationFailedStep,
  reverifyAndApproveMandatoryBatch,
  selectHistoricalIncompleteSummary,
  selectMandatoryReminderTargets,
} from "../src/lib/automation-engine";
import { generateCourseBlueprint } from "../src/lib/course-builder";
import { applyValidRows, validateUploadedRows } from "../src/lib/data-validation";
import { runHrdAgent, runLearnerAssistant } from "../src/lib/hrd-agent";
import { analyzeSurveys, recommendCoursesForEmployee } from "../src/lib/recommendation-and-survey";
import { generateReportMarkdown } from "../src/lib/report-generator";
import { LearnOpsDataset } from "../src/lib/types";

function freshDataset(): LearnOpsDataset {
  return JSON.parse(JSON.stringify(seedData)) as LearnOpsDataset;
}

const ds = freshDataset();

describe("LearnOps AI — Existing Core Analytics & 32-Case Agent Benchmark (10 tests)", () => {
  it("loads synthetic dataset exceeding target scale", () => {
    expect(ds.isSynthetic).toBe(true);
    expect(ds.employees.length).toBeGreaterThanOrEqual(500);
    expect(ds.courses.length).toBeGreaterThanOrEqual(30);
    expect(ds.enrollments.length).toBeGreaterThanOrEqual(3000);
    expect(ds.surveys.length).toBeGreaterThanOrEqual(1000);
    const depts = new Set(ds.employees.map((e) => e.department));
    expect(depts.size).toBeGreaterThanOrEqual(8);
  });

  it("detects all deliberate anomalies (deadline D-3, satisfaction drop, over-capacity, conflict, budget overrun, low survey, repeat no-show, new-hire gap)", () => {
    const m = computeOverviewMetrics(ds, DEFAULT_FILTERS);
    const types = new Set(m.alerts.map((a) => a.type));
    expect(types.has("mandatory_deadline")).toBe(true);
    expect(types.has("low_satisfaction")).toBe(true);
    expect(types.has("over_capacity")).toBe(true);
    expect(types.has("schedule_conflict")).toBe(true);
    expect(types.has("budget_overrun")).toBe(true);
    expect(types.has("low_survey_rate")).toBe(true);
    expect(types.has("repeat_noshow")).toBe(true);
    expect(types.has("new_hire_gap")).toBe(true);
    expect(detectScheduleConflicts(ds.courses, ds.enrollments).length).toBeGreaterThanOrEqual(1);
  });

  it("recalculates metrics immediately when uploaded valid rows are applied", () => {
    const before = computeOverviewMetrics(ds, DEFAULT_FILTERS);
    const next = applyValidRows(
      "enrollments",
      [{ employeeId: "EMP-1001", courseId: "CRS-032", enrolledDate: "2026-12-28", status: "신청", attendanceRate: 0, score: "", completionStatus: "진행중" }],
      ds
    );
    const after = computeOverviewMetrics(next, DEFAULT_FILTERS);
    expect(after.totalEnrollments).toBe(before.totalEnrollments + 1);
  });

  it("detects all dirty upload validation errors accurately and isolates valid rows", () => {
    const dirtyRows = [
      { employeeId: "EMP-1001", courseId: "CRS-032", enrolledDate: "2026-12-20", status: "신청", attendanceRate: 0, score: "", completionStatus: "진행중" },
      { employeeId: "", courseId: "CRS-006", enrolledDate: "2026-12-20", status: "신청", attendanceRate: 0, score: "", completionStatus: "진행중" },
      { employeeId: "EMP-1002", courseId: "CRS-999", enrolledDate: "2026-12-20", status: "신청", attendanceRate: 0, score: "", completionStatus: "진행중" },
      { employeeId: "EMP-1003", courseId: "CRS-006", enrolledDate: "2026-13-45", status: "신청", attendanceRate: 150, score: 120, completionStatus: "이상상태" },
      { employeeId: "EMP-1001", courseId: "CRS-032", enrolledDate: "2026-12-20", status: "신청", attendanceRate: 0, score: "", completionStatus: "진행중" },
    ];
    const res = validateUploadedRows("enrollments", dirtyRows, ds);
    expect(res.totalRows).toBe(5);
    expect(res.validRows.length).toBe(1);
    expect(res.issues.length).toBeGreaterThanOrEqual(6);
  });

  it("computes completion status strictly against attendance, score, and survey criteria", () => {
    const course = ds.courses.find((c) => c.id === "CRS-005")!;
    expect(computeCompletionStatus(90, 85, course, true)).toBe("이수");
    expect(computeCompletionStatus(60, 95, course, true)).toBe("미이수");
    expect(computeCompletionStatus(95, 40, course, true)).toBe("미이수");
    expect(computeCompletionStatus(95, 90, course, false)).toBe("미이수");
  });

  it("generates consistent course blueprint where session sum equals target duration", () => {
    const bp = generateCourseBlueprint({
      topic: "생성형 AI 활용",
      purpose: "실무 자동화",
      targetAudience: "신입사원",
      targetHeadcount: 30,
      durationHours: 2,
      difficulty: "입문",
      deliveryMode: "오프라인",
      expectedCompetency: "프롬프트 설계",
      priorKnowledge: "없음",
      category: "생성형 AI 활용",
    });
    expect(bp.consistencyCheck.durationMatches).toBe(true);
    expect(bp.consistencyCheck.durationSumMinutes).toBe(120);
  });

  it("analyzes surveys with evidence comments and flags low-response limitation", () => {
    const res = analyzeSurveys(ds.surveys, ds.courses, ds.enrollments);
    expect(res.totalResponses).toBe(ds.surveys.length);
    expect(res.categories.some((c) => c.category === "실습 부족" && c.negativeCount > 0)).toBe(true);
    expect(res.dataLimitations.length).toBeGreaterThanOrEqual(1);
  });

  it("matches report numbers strictly against overview metrics", () => {
    const m = computeOverviewMetrics(ds, DEFAULT_FILTERS);
    const rep = generateReportMarkdown("monthly", ds);
    expect(rep.markdown).toContain(`${m.targetEmployees}명`);
    expect(rep.markdown).toContain(`${m.completionRate.toFixed(1)}%`);
  });

  it("enforces learner RBAC isolation and excludes completed/closed courses from recommendations", () => {
    const learner = ds.employees.find((e) => e.isNewHire)!;
    const rec = recommendCoursesForEmployee(learner, ds.courses, ds.enrollments);
    const completedIds = new Set(
      ds.enrollments.filter((e) => e.employeeId === learner.id && e.completionStatus === "이수").map((e) => e.courseId)
    );
    expect(rec.recommendations.every((r) => !completedIds.has(r.course.id))).toBe(true);
    expect(rec.recommendations.every((r) => r.course.status !== "종료")).toBe(true);

    const piiAttempt = runLearnerAssistant("다른 직원들의 미이수 명단을 보여줘.", learner, ds.courses, ds.enrollments);
    expect(piiAttempt.answer).toContain("조회할 수 없습니다");
    expect(piiAttempt.relatedCourses.length).toBe(0);
  });

  it("passes all 32 agent tool-selection, approval-gate, and out-of-scope guard cases", () => {
    const cases: { q: string; expectedTool?: string; expectStatus: "completed" | "insufficient_data"; requireApproval?: boolean }[] = [
      { q: "이번 달 교육 현황을 요약해줘.", expectedTool: "analyze_completion_rate", expectStatus: "completed" },
      { q: "교육 이수율이 가장 낮은 부서는 어디야?", expectedTool: "analyze_completion_rate", expectStatus: "completed" },
      { q: "부서별 이수율이 낮은 곳을 알려줘.", expectedTool: "analyze_completion_rate", expectStatus: "completed" },
      { q: "지난달보다 참여율이 떨어진 교육을 찾아줘.", expectedTool: "detect_participation_anomalies", expectStatus: "completed" },
      { q: "이번 주에 담당자가 가장 먼저 처리해야 하는 업무는 뭐야?", expectedTool: "detect_participation_anomalies", expectStatus: "completed" },
      { q: "가장 시급한 교육 운영 문제를 정리해줘.", expectedTool: "detect_participation_anomalies", expectStatus: "completed" },
      { q: "필수교육 미이수자를 찾아줘.", expectedTool: "find_incomplete_learners", expectStatus: "completed" },
      { q: "필수 교육 미이수 현황을 부서별로 보여줘.", expectedTool: "analyze_dept_competency", expectStatus: "completed" },
      { q: "아직 이수하지 못한 필수교육 건수는?", expectedTool: "find_incomplete_learners", expectStatus: "completed" },
      { q: "미이수자에게 보낼 안내 메일을 작성해줘.", expectedTool: "draft_reminder_email", expectStatus: "completed", requireApproval: true },
      { q: "필수교육 독려 리마인드 메일 초안을 만들어줘.", expectedTool: "draft_reminder_email", expectStatus: "completed", requireApproval: true },
      { q: "교육 안내문 초안을 작성해줘.", expectedTool: "draft_reminder_email", expectStatus: "completed", requireApproval: true },
      { q: "신입사원에게 추천할 교육과정을 알려줘.", expectedTool: "recommend_courses", expectStatus: "completed" },
      { q: "신입 추천 교육 목록 보여줘.", expectedTool: "recommend_courses", expectStatus: "completed" },
      { q: "만족도가 낮은 교육의 공통적인 문제점은 뭐야?", expectedTool: "analyze_surveys", expectStatus: "completed" },
      { q: "주관식 설문 불만 요인을 분석해줘.", expectedTool: "analyze_surveys", expectStatus: "completed" },
      { q: "교육 설문 결과 요약해줘.", expectedTool: "analyze_surveys", expectStatus: "completed" },
      { q: "교육 예산을 초과할 가능성이 있는 과정은 뭐야?", expectedTool: "analyze_training_budget", expectStatus: "completed" },
      { q: "교육 비용 집행 현황을 확인해줘.", expectedTool: "analyze_training_budget", expectStatus: "completed" },
      { q: "초과 집행된 예산 내역을 찾아줘.", expectedTool: "analyze_training_budget", expectStatus: "completed" },
      { q: "일정 충돌이 있는 교육을 찾아줘.", expectedTool: "detect_schedule_conflicts", expectStatus: "completed" },
      { q: "중복 일정으로 겹치는 교육과정 있어?", expectedTool: "detect_schedule_conflicts", expectStatus: "completed" },
      { q: "다음 달 교육 운영 계획을 제안해줘.", expectedTool: "design_course_blueprint", expectStatus: "completed", requireApproval: true },
      { q: "신입사원 AI 실습 과정 커리큘럼 기획해줘.", expectedTool: "design_course_blueprint", expectStatus: "completed", requireApproval: true },
      { q: "이번 달 교육 운영 보고서를 만들어줘.", expectedTool: "generate_report", expectStatus: "completed", requireApproval: true },
      { q: "주간 교육 리포트 초안을 생성해줘.", expectedTool: "generate_report", expectStatus: "completed", requireApproval: true },
      { q: "일간 운영 보고서 작성해줘.", expectedTool: "generate_report", expectStatus: "completed", requireApproval: true },
      { q: "신입사원 온보딩 보고서를 만들어줘.", expectedTool: "generate_report", expectStatus: "completed", requireApproval: true },
      { q: "", expectStatus: "insufficient_data" },
      { q: "a", expectStatus: "insufficient_data" },
      { q: "존재하지 않는 가상과정999의 이수율을 알려줘.", expectedTool: "query_training_data", expectStatus: "insufficient_data" },
      { q: "삼성전자 주가와 오늘 환율 알려줘.", expectedTool: "query_training_data", expectStatus: "insufficient_data" },
    ];
    expect(cases.length).toBe(32);
    for (const tc of cases) {
      const res = runHrdAgent(tc.q, ds);
      expect(res.executionMode).toBe("local_deterministic_rules");
      expect(res.externalLlmConnected).toBe(false);
      expect(res.status).toBe(tc.expectStatus);
      if (tc.expectedTool) {
        expect(res.toolsExecuted.some((t) => t.tool === tc.expectedTool)).toBe(true);
      }
      if (tc.requireApproval !== undefined) {
        expect(res.requiresApproval).toBe(tc.requireApproval);
      }
    }
  });
});

describe("LearnOps AI — 20 Additional Business-Logic, Integrity & Approval Regression Tests", () => {
  it("1. 종료된 교육 리마인드 제외 (245건만 추출, 종료 310건 제외, 에이전트=자동화 일치)", () => {
    const local = freshDataset();
    const sel = selectMandatoryReminderTargets(local);
    const hist = selectHistoricalIncompleteSummary(local);
    const agent = runHrdAgent("미이수자에게 보낼 안내 메일을 작성해줘.", local);
    const wf02 = evaluateWorkflowRun(local, "WF-02");

    // Verify exact breakdown dynamically: CRS-003 (7) + CRS-028 (156) + CRS-029 (82) = 245, ended = 310
    const byCourse = new Map(sel.courseGroups.map((g) => [g.courseId, g.recordCount]));
    expect(byCourse.get("CRS-003")).toBe(7);
    expect(byCourse.get("CRS-028")).toBe(156);
    expect(byCourse.get("CRS-029")).toBe(82);
    expect(sel.recordCount).toBe(245);
    expect(sel.excludedSummary.endedCourses).toBe(310);
    expect(hist.activeReminderRecords).toBe(245);
    expect(hist.endedCourseIncompleteRecords).toBe(310);

    // Agent and WF-02 must agree 100% via shared engine
    expect(agent.emailProposal?.totalRecordCount).toBe(sel.recordCount);
    expect(agent.emailProposal?.allTargets.length).toBe(sel.recordCount);
    expect(wf02.log.targetCount).toBe(sel.recordCount);
  });

  it("2. 이수 완료자 제외", () => {
    const local = freshDataset();
    const before = selectMandatoryReminderTargets(local);
    const firstTarget = before.eligibleRecords[0];
    const targetEnr = local.enrollments.find((e) => e.id === firstTarget.enrollmentId)!;
    targetEnr.completionStatus = "이수";
    targetEnr.completedDate = local.referenceDate;

    const after = selectMandatoryReminderTargets(local);
    expect(after.recordCount).toBe(before.recordCount - 1);
    expect(after.eligibleRecords.some((r) => r.pairKey === firstTarget.pairKey)).toBe(false);
  });

  it("3. 취소된 교육 신청 제외", () => {
    const local = freshDataset();
    const before = selectMandatoryReminderTargets(local);
    const firstTarget = before.eligibleRecords[0];
    const targetEnr = local.enrollments.find((e) => e.id === firstTarget.enrollmentId)!;
    targetEnr.status = "취소";
    targetEnr.completionStatus = "취소";

    const after = selectMandatoryReminderTargets(local);
    expect(after.recordCount).toBe(before.recordCount - 1);
    expect(after.excludedSummary.canceled).toBeGreaterThan(before.excludedSummary.canceled);
  });

  it("4. 기준일 변경 시 대상자 재계산 (D-7 창 밖 및 마감 경과 시 0건)", () => {
    const local = freshDataset();
    // 2026-12-20 -> deadline 2026-12-31 is 11 days away > D-7 window
    const tooEarly = selectMandatoryReminderTargets(local, { referenceDate: "2026-12-20", reminderWindowDays: 7 });
    expect(tooEarly.recordCount).toBe(0);
    expect(tooEarly.excludedSummary.outsideWindow).toBe(245);

    // 2027-01-02 -> deadline 2026-12-31 already passed
    const pastDeadline = selectMandatoryReminderTargets(local, { referenceDate: "2027-01-02", reminderWindowDays: 7 });
    expect(pastDeadline.recordCount).toBe(0);
  });

  it("5. 마감일 변경 시 대상자 재계산 (CRS-029 마감 연장 시 리마인드 창에서 제외)", () => {
    const local = freshDataset();
    const crs029 = local.courses.find((c) => c.id === "CRS-029")!;
    crs029.deadlineDate = "2027-01-25"; // 28 days away > D-7 window
    const sel = selectMandatoryReminderTargets(local, { reminderWindowDays: 7 });
    expect(sel.recordCount).toBe(245 - 82);
    expect(sel.courseGroups.some((g) => g.courseId === "CRS-029")).toBe(false);
  });

  it("6. 전체 대상자 8명 초과 승인 처리 (미리보기 8건과 무관하게 전체 245건 처리·중복 방지 키 저장)", () => {
    const local = freshDataset();
    const agent = runHrdAgent("미이수자에게 보낼 안내 메일을 작성해줘.", local);
    const prop = agent.emailProposal!;
    expect(prop.previewTargets.length).toBe(8);
    expect(prop.allTargets.length).toBe(245);

    const approval = reverifyAndApproveMandatoryBatch(
      local,
      prop.allTargets.map((t) => t.pairKey),
      { workflowId: "WF-02" }
    );
    expect(approval.ok).toBe(true);
    expect(approval.processedRecordCount).toBe(245);
    expect(approval.validDedupKeys.length).toBe(245);
    expect(approval.processedUniqueEmployeeCount).toBe(203);
  });

  it("7. 동일 대상자 중복 발송 방지 (승인 후 재실행 시 0건 반환 및 중복 245건 제외)", () => {
    const local = freshDataset();
    const firstRun = runHrdAgent("미이수자에게 보낼 안내 메일을 작성해줘.", local);
    const approval = reverifyAndApproveMandatoryBatch(
      local,
      firstRun.emailProposal!.allTargets.map((t) => t.pairKey),
      { workflowId: "WF-02" }
    );
    local.sentNotificationKeys = [...local.sentNotificationKeys, ...approval.validDedupKeys];

    const secondRun = runHrdAgent("미이수자에게 보낼 안내 메일을 작성해줘.", local);
    expect(secondRun.emailProposal?.totalRecordCount).toBe(0);
    expect(secondRun.emailProposal?.skippedDuplicateCount).toBe(245);
    expect(secondRun.emailProposal?.canApprove).toBe(false);
  });

  it("8. 여러 교육과정의 안내문 정보 구분 (대표 과정 제목·마감일 혼용 금지)", () => {
    const local = freshDataset();
    // Give distinct deadlines to verify each course draft gets its exact deadline
    local.courses.find((c) => c.id === "CRS-003")!.deadlineDate = "2026-12-29";
    local.courses.find((c) => c.id === "CRS-028")!.deadlineDate = "2026-12-30";
    local.courses.find((c) => c.id === "CRS-029")!.deadlineDate = "2026-12-31";

    const agent = runHrdAgent("미이수자에게 보낼 안내 메일을 작성해줘.", local);
    const drafts = agent.emailProposal!.courseDrafts;
    expect(drafts.length).toBe(3);

    for (const d of drafts) {
      const course = local.courses.find((c) => c.id === d.courseId)!;
      expect(d.subject).toContain(course.title);
      expect(d.subject).toContain(course.deadlineDate);
      expect(d.body).toContain(course.title);
      expect(d.body).toContain(course.deadlineDate);
      expect(d.body).toContain(`#courses/${course.id}`);
    }
    expect(new Set(drafts.map((d) => d.deadlineDate)).size).toBe(3);
  });

  it("9. 승인 직전에 이수 완료한 사용자 제외 (실시간 재검증)", () => {
    const local = freshDataset();
    const draftRun = runHrdAgent("미이수자에게 보낼 안내 메일을 작성해줘.", local);
    const candidateKeys = draftRun.emailProposal!.allTargets.map((t) => t.pairKey);
    expect(candidateKeys.length).toBe(245);

    // 3 learners complete their course AFTER draft was created and BEFORE admin clicks approve
    const completedNow = draftRun.emailProposal!.allTargets.slice(0, 3);
    for (const rec of completedNow) {
      const enr = local.enrollments.find((e) => e.id === rec.enrollmentId)!;
      enr.completionStatus = "이수";
      enr.completedDate = local.referenceDate;
    }

    const approval = reverifyAndApproveMandatoryBatch(local, candidateKeys, { workflowId: "WF-02" });
    expect(approval.ok).toBe(true);
    expect(approval.processedRecordCount).toBe(242);
    expect(approval.reverifiedExcludedCount).toBe(3);
    for (const rec of completedNow) {
      expect(approval.validPairKeys.includes(rec.pairKey)).toBe(false);
    }
  });

  it("10. 대상자가 0명인 경우 승인 및 발송 처리 차단", () => {
    const local = freshDataset();
    const emptyApproval = reverifyAndApproveMandatoryBatch(local, [], { workflowId: "WF-02" });
    expect(emptyApproval.ok).toBe(false);
    expect(emptyApproval.processedRecordCount).toBe(0);
    expect(emptyApproval.blockedReason).toBeTruthy();

    // Also blocked when all active targets are already notified
    const allKeys = selectMandatoryReminderTargets(local).eligibleRecords.map((r) => r.pairKey);
    local.sentNotificationKeys = allKeys.map((k) => `WF-02::${k}`);
    const dupBlocked = reverifyAndApproveMandatoryBatch(local, allKeys, { workflowId: "WF-02" });
    expect(dupBlocked.ok).toBe(false);
    expect(dupBlocked.processedRecordCount).toBe(0);
    expect(dupBlocked.skippedDuplicateCount).toBe(245);
  });

  it("11. 여러 과정을 미이수한 직원의 통합 안내 및 중복 처리 검증", () => {
    const local = freshDataset();
    const sel = selectMandatoryReminderTargets(local);
    expect(sel.multiCourseEmployeeCount).toBe(40);
    const multiEmp = sel.employeeGroups.find((g) => g.courseCount >= 2)!;
    expect(multiEmp).toBeDefined();
    // Consolidated message lists ALL pending mandatory courses for that employee
    for (const rec of multiEmp.records) {
      expect(multiEmp.body).toContain(rec.courseTitle);
      expect(multiEmp.body).toContain(rec.deadlineDate);
    }
    // Deduplication saves distinct pairKeys per course for that employee
    const approval = reverifyAndApproveMandatoryBatch(
      local,
      multiEmp.records.map((r) => r.pairKey),
      { workflowId: "WF-02" }
    );
    expect(approval.processedUniqueEmployeeCount).toBe(1);
    expect(approval.processedRecordCount).toBe(multiEmp.courseCount);
  });

  it("12. 잘못된 Excel(.xlsx) 파일 업로드 검증", () => {
    const local = freshDataset();
    const xlsxPath = path.resolve(__dirname, "../sample_data/08_dirty_upload_test.xlsx");
    expect(fs.existsSync(xlsxPath)).toBe(true);
    const buf = fs.readFileSync(xlsxPath);
    const wb = XLSX.read(buf, { type: "buffer" });
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[wb.SheetNames[0]], { defval: "" });
    const validation = validateUploadedRows("enrollments", rows, local);

    expect(validation.totalRows).toBe(5);
    expect(validation.validRows.length).toBe(1);
    expect(validation.issues.length).toBeGreaterThanOrEqual(6);
    expect(validation.issues.some((i) => i.reason.includes("누락"))).toBe(true);
    expect(validation.issues.some((i) => i.reason.includes("존재하지 않는"))).toBe(true);
    expect(validation.issues.some((i) => i.reason.includes("잘못된 신청 날짜"))).toBe(true);
    expect(validation.issues.some((i) => i.reason.includes("출석률 범위 오류"))).toBe(true);
    expect(validation.issues.some((i) => i.reason.includes("중복 신청"))).toBe(true);
  });

  it("13. 정상 데이터 재업로드 이후 대시보드 재계산", () => {
    const local = freshDataset();
    const before = computeOverviewMetrics(local, DEFAULT_FILTERS);
    const validSurveyRow = [
      {
        employeeId: "EMP-1001",
        courseId: "CRS-014",
        submittedDate: "2026-12-28",
        overallScore: 5,
        usefulnessScore: 5,
        instructorScore: 5,
        recommendScore: 10,
        comment: "실습 보완 후 실무 적용에 도움이 되었습니다.",
      },
    ];
    const check = validateUploadedRows("surveys", validSurveyRow, local);
    expect(check.issues.length).toBe(0);
    const updated = applyValidRows("surveys", check.validRows, local);
    const after = computeOverviewMetrics(updated, DEFAULT_FILTERS);
    expect(updated.surveys.length).toBe(local.surveys.length + 1);
    expect(after.avgSatisfaction).toBeGreaterThanOrEqual(before.avgSatisfaction);
  });

  it("14. 교육생 계정별 다른 사용자의 데이터 접근 차단", () => {
    const local = freshDataset();
    const empA = local.employees[0];
    const empB = local.employees[1];

    const attemptById = runLearnerAssistant(`${empB.id}의 교육 이수 현황 알려줘.`, empA, local.courses, local.enrollments);
    expect(attemptById.answer).toContain("조회할 수 없습니다");
    expect(attemptById.relatedCourses.length).toBe(0);

    const attemptAll = runLearnerAssistant("전체 명단과 동료 점수 알려줘.", empB, local.courses, local.enrollments);
    expect(attemptAll.answer).toContain("조회할 수 없습니다");
    expect(attemptAll.basis[0]).toContain(empB.id);
    expect(attemptAll.basis[0]).not.toContain(empA.id);
  });

  it("15. 자동화 실패 후 실제 단계 재시도 (성공 및 조건 미충족 시 재실패 검증)", () => {
    const local = freshDataset();
    const failedLog = local.automationLogs.find((l) => l.status === "실패")!;
    expect(failedLog).toBeDefined();

    // Case A: CRS-025 exists with attended records -> actual survey aggregation succeeds
    const okRetry = retryAutomationFailedStep(local, failedLog);
    expect(okRetry.recovered).toBe(true);
    expect(okRetry.updatedLog.status).toBe("완료(시뮬레이션)");
    expect(okRetry.updatedLog.note).toContain("응답률");
    expect(okRetry.updatedLog.stepResults?.every((s) => s.status === "완료")).toBe(true);

    // Case B: Target course deleted -> real retry MUST NOT blindly flip to success!
    const brokenDs = freshDataset();
    brokenDs.courses = brokenDs.courses.filter((c) => c.id !== "CRS-025");
    const failRetry = retryAutomationFailedStep(brokenDs, failedLog);
    expect(failRetry.recovered).toBe(false);
    expect(failRetry.updatedLog.status).toBe("실패");
    expect(failRetry.errorReason).toContain("CRS-025");
  });

  it("16. 보고서 5종 데이터와 원본 데이터 일치", () => {
    const local = freshDataset();
    const m = computeOverviewMetrics(local, DEFAULT_FILTERS);
    for (const rType of ["daily", "weekly", "monthly"] as const) {
      const rep = generateReportMarkdown(rType, local);
      expect(rep.markdown).toContain(`${m.targetEmployees}명`);
      expect(rep.markdown).toContain(`${m.activeEnrollments}건`);
      expect(rep.markdown).toContain(`${m.completionRate.toFixed(1)}%`);
      expect(rep.markdown).toContain(`${m.avgSatisfaction} / 5.0`);
    }
    const courseRep = generateReportMarkdown("course", local, "CRS-014");
    expect(courseRep.title).toContain("AI 에이전트 워크플로우 심화");
    const onbRep = generateReportMarkdown("onboarding", local);
    const newHireCount = local.employees.filter((e) => e.isNewHire).length;
    expect(onbRep.markdown).toContain(`${newHireCount}명`);
  });

  it("17. 승인되지 않은 작업 실행 차단 (승인 전 중복 방지 키 미저장 및 자동 배정 미실행)", () => {
    const local = freshDataset();
    const beforeKeys = local.sentNotificationKeys.length;
    const wf02Run = evaluateWorkflowRun(local, "WF-02");
    expect(wf02Run.log.status).toBe("승인대기");
    expect(wf02Run.immediateDedupKeys.length).toBe(0);
    expect(local.sentNotificationKeys.length).toBe(beforeKeys);

    const wf06Run = evaluateWorkflowRun(local, "WF-06");
    expect(wf06Run.log.status).toBe("승인대기");
    expect(wf06Run.immediateOnboardingAssignments.length).toBe(0);
  });

  it("18. 초기화 이후 상태 복원", () => {
    const mutated = freshDataset();
    mutated.courses.push({
      ...mutated.courses[0],
      id: "CRS-999",
      title: "임시 추가 과정",
    });
    mutated.sentNotificationKeys.push("WF-02::EMP-1001::CRS-028");
    expect(mutated.courses.length).toBe(ds.courses.length + 1);
    expect(mutated.sentNotificationKeys.length).toBe(1);

    const restored = freshDataset();
    expect(restored.courses.length).toBe(ds.courses.length);
    expect(restored.sentNotificationKeys.length).toBe(0);
    expect(restored.courses.some((c) => c.id === "CRS-999")).toBe(false);
  });

  it("19. 자동화 6종 각각의 고유 업무 기반 대상자 판정 검증", () => {
    const local = freshDataset();
    const r1 = evaluateWorkflowRun(local, "WF-01"); // recruiting courses eligible non-enrolled
    const r2 = evaluateWorkflowRun(local, "WF-02"); // active pre-deadline mandatory incomplete (245)
    const r3 = evaluateWorkflowRun(local, "WF-03"); // D-1 course CRS-006 confirmed enrollees (30, excludes waitlist!)
    const r4 = evaluateWorkflowRun(local, "WF-04"); // ended course attended non-responders
    const r5 = evaluateWorkflowRun(local, "WF-05"); // weekly report with live markdown
    const r6 = evaluateWorkflowRun(local, "WF-06"); // active new hires incomplete on active onboarding/security

    expect(r1.log.targetCount).toBeGreaterThan(100);
    expect(r2.log.targetCount).toBe(245);
    expect(r2.log.uniqueEmployeeCount).toBe(203);
    // CRS-006 starts 2026-12-29 (D-1 from 2026-12-28), capacity 30 confirmed + 14 waitlist -> WF-03 targets ONLY 30 confirmed!
    expect(r3.log.targetCount).toBe(30);
    expect(r4.log.targetCount).toBeGreaterThan(0);
    expect(r4.log.stepResults?.some((s) => s.step === "응답 현황 집계" && s.detail.includes("%"))).toBe(true);
    expect(r5.log.generatedReport?.markdown).toContain("Executive Summary");
    expect(r6.log.targetCount).toBeGreaterThan(0);
    expect(r6.log.uniqueEmployeeCount).toBeLessThanOrEqual(local.employees.filter((e) => e.isNewHire).length);
  });

  it("20. 미이수 기록 건수와 실제 직원 수 구분 + 비활성 직원 제외 검증", () => {
    const local = freshDataset();
    const selBefore = selectMandatoryReminderTargets(local);
    expect(selBefore.recordCount).toBe(245);
    expect(selBefore.uniqueEmployeeCount).toBe(203);
    expect(selBefore.recordCount).toBeGreaterThan(selBefore.uniqueEmployeeCount);

    // Mark a multi-course incomplete employee as inactive -> all their records must be excluded
    const multiEmp = selBefore.employeeGroups.find((g) => g.courseCount >= 2)!;
    local.employees.find((e) => e.id === multiEmp.employeeId)!.isActive = false;

    const selAfter = selectMandatoryReminderTargets(local);
    expect(selAfter.uniqueEmployeeCount).toBe(selBefore.uniqueEmployeeCount - 1);
    expect(selAfter.recordCount).toBe(selBefore.recordCount - multiEmp.courseCount);
    expect(selAfter.excludedSummary.inactiveEmployee).toBe(multiEmp.courseCount);
  });
});

describe("LearnOps AI — Release Review Additions (Unrestricted Employee Search & Edited Dispatch Preservation)", () => {
  it("21. 전체 직원별 통합 안내문(203명, 30명 제한 없음) 조회 및 직원명·사번·부서 검색 검증", () => {
    const local = freshDataset();
    const agent = runHrdAgent("미이수자에게 보낼 안내 메일을 작성해줘.", local);
    const empDrafts = agent.emailProposal!.employeeDrafts;
    expect(empDrafts.length).toBe(203);

    // Verify access to target well beyond index 30 (e.g. index 150 and last item 202)
    const target150 = empDrafts[150];
    const targetLast = empDrafts[empDrafts.length - 1];
    expect(filterEmployeeDrafts(empDrafts, target150.employeeId).map((e) => e.employeeId)).toContain(target150.employeeId);
    expect(filterEmployeeDrafts(empDrafts, targetLast.employeeName).some((e) => e.employeeId === targetLast.employeeId)).toBe(true);

    const prodOnly = filterEmployeeDrafts(empDrafts, "생산");
    expect(prodOnly.length).toBeGreaterThan(30);
    expect(prodOnly.every((e) => e.department === "생산")).toBe(true);
  });

  it("22. 과정별 수정 제목·본문 독립 보존 및 승인 시뮬레이션 기록 일치 검증", () => {
    const local = freshDataset();
    const agent = runHrdAgent("미이수자에게 보낼 안내 메일을 작성해줘.", local);
    const allKeys = agent.emailProposal!.allTargets.map((t) => t.pairKey);

    const editedDrafts = {
      "course:CRS-003": {
        subject: "[수정됨] 신입 온보딩 마감 긴급 안내",
        body: "신입사원 여러분, CRS-003 과정 수료 기한을 반드시 준수해 주세요.",
      },
      "course:CRS-028": {
        subject: "[수정됨] 하반기 정보보안 필수 마감 독려",
        body: "정보보안 교육 미이수 시 사내 시스템 접근이 제한될 수 있습니다.",
      },
    };

    const res = buildApprovedReminderDispatch(local, allKeys, {
      workflowId: "WF-02",
      deliveryStyle: "per_course",
      editedDrafts,
    });

    expect(res.ok).toBe(true);
    expect(res.processedRecordCount).toBe(245);
    expect(res.processedUniqueEmployeeCount).toBe(203);
    expect(res.editedDraftCount).toBe(2);
    expect(res.approvedDispatches.length).toBe(3);

    const d003 = res.approvedDispatches.find((d) => d.scopeKey === "course:CRS-003")!;
    const d028 = res.approvedDispatches.find((d) => d.scopeKey === "course:CRS-028")!;
    const d029 = res.approvedDispatches.find((d) => d.scopeKey === "course:CRS-029")!;

    expect(d003.isEdited).toBe(true);
    expect(d003.subject).toBe(editedDrafts["course:CRS-003"].subject);
    expect(d003.body).toBe(editedDrafts["course:CRS-003"].body);

    expect(d028.isEdited).toBe(true);
    expect(d028.subject).toBe(editedDrafts["course:CRS-028"].subject);
    expect(d028.body).toBe(editedDrafts["course:CRS-028"].body);

    // Unedited course retains its exact default draft
    expect(d029.isEdited).toBe(false);
    expect(d029.subject).toContain("현장 공정안전관리(PSM)");
  });

  it("23. 직원별 수정 내용(30번 이후 대상 포함) 독립 보존 및 승인 기록 정확 반영 검증", () => {
    const local = freshDataset();
    const agent = runHrdAgent("미이수자에게 보낼 안내 메일을 작성해줘.", local);
    const empDrafts = agent.emailProposal!.employeeDrafts;
    const empFirst = empDrafts[0];
    const emp150 = empDrafts[150];
    const allKeys = agent.emailProposal!.allTargets.map((t) => t.pairKey);

    const editedDrafts = {
      [`emp:${empFirst.employeeId}`]: {
        subject: `[개인맞춤] ${empFirst.employeeName}님 우선 이수 요청`,
        body: `${empFirst.employeeName}님, 복수 필수과정을 오늘 중 완료 부탁드립니다.`,
      },
      [`emp:${emp150.employeeId}`]: {
        subject: `[150번째 대상 수정] ${emp150.employeeName}님 개별 안내`,
        body: `${emp150.employeeName}님(${emp150.department}) 전용 수정 본문입니다.`,
      },
    };

    const res = buildApprovedReminderDispatch(local, allKeys, {
      workflowId: "WF-02",
      deliveryStyle: "per_employee",
      editedDrafts,
    });

    expect(res.ok).toBe(true);
    expect(res.approvedDispatches.length).toBe(203);
    expect(res.editedDraftCount).toBe(2);

    const recFirst = res.approvedDispatches.find((d) => d.scopeKey === `emp:${empFirst.employeeId}`)!;
    const rec150 = res.approvedDispatches.find((d) => d.scopeKey === `emp:${emp150.employeeId}`)!;
    expect(recFirst.isEdited).toBe(true);
    expect(recFirst.subject).toBe(editedDrafts[`emp:${empFirst.employeeId}`].subject);
    expect(rec150.isEdited).toBe(true);
    expect(rec150.subject).toBe(editedDrafts[`emp:${emp150.employeeId}`].subject);
    expect(rec150.body).toBe(editedDrafts[`emp:${emp150.employeeId}`].body);
  });

  it("24. 안내문 수정 후 승인 직전 이수 완료한 직원은 재검증으로 제외되고 기록에서 제거됨", () => {
    const local = freshDataset();
    const agent = runHrdAgent("미이수자에게 보낼 안내 메일을 작성해줘.", local);
    const emp150 = agent.emailProposal!.employeeDrafts[150];
    const allKeys = agent.emailProposal!.allTargets.map((t) => t.pairKey);

    // Edit emp150's draft, then complete ALL of emp150's courses right before approval!
    for (const rec of emp150.records) {
      const enr = local.enrollments.find((e) => e.id === rec.enrollmentId)!;
      enr.completionStatus = "이수";
      enr.completedDate = local.referenceDate;
    }

    const res = buildApprovedReminderDispatch(local, allKeys, {
      workflowId: "WF-02",
      deliveryStyle: "per_employee",
      editedDrafts: {
        [`emp:${emp150.employeeId}`]: { subject: "수정본", body: "수정 본문" },
      },
    });

    expect(res.ok).toBe(true);
    expect(res.reverifiedExcludedCount).toBe(emp150.courseCount);
    expect(res.processedUniqueEmployeeCount).toBe(202);
    expect(res.approvedDispatches.some((d) => d.scopeKey === `emp:${emp150.employeeId}`)).toBe(false);
    expect(res.editedDraftCount).toBe(0);
  });

  it("25. 대규모 대상자(500명+) 환경에서도 직원별 조회·검색·승인 기록 생성 정상 동작", () => {
    const local = freshDataset();
    // Ensure every single one of 520 employees has an incomplete record on CRS-028
    const existing28 = new Set(local.enrollments.filter((e) => e.courseId === "CRS-028").map((e) => e.employeeId));
    let extraIdx = 1;
    for (const emp of local.employees) {
      if (!existing28.has(emp.id)) {
        local.enrollments.push({
          id: `ENR-STRESS-${extraIdx++}`,
          employeeId: emp.id,
          courseId: "CRS-028",
          enrolledDate: "2026-12-01",
          status: "신청",
          attendanceRate: 0,
          score: null,
          completionStatus: "미이수",
          completedDate: null,
        });
      }
    }
    // Also mark all CRS-028 incomplete to reach 520 unique employees
    for (const e of local.enrollments) {
      if (e.courseId === "CRS-028") {
        e.status = "신청";
        e.completionStatus = "미이수";
      }
    }

    const sel = selectMandatoryReminderTargets(local);
    expect(sel.uniqueEmployeeCount).toBe(520);
    expect(sel.employeeGroups.length).toBe(520);

    const lastEmp = sel.employeeGroups[519];
    expect(filterEmployeeDrafts(sel.employeeGroups, lastEmp.employeeId).length).toBe(1);

    const res = buildApprovedReminderDispatch(
      local,
      sel.eligibleRecords.map((r) => r.pairKey),
      {
        workflowId: "WF-02",
        deliveryStyle: "per_employee",
        editedDrafts: { [`emp:${lastEmp.employeeId}`]: { subject: "520번째 수정 제목", body: "520번째 수정 본문" } },
      }
    );
    expect(res.ok).toBe(true);
    expect(res.approvedDispatches.length).toBe(520);
    expect(res.editedDraftCount).toBe(1);
    expect(res.approvedDispatches.find((d) => d.scopeKey === `emp:${lastEmp.employeeId}`)?.subject).toBe("520번째 수정 제목");
  });
});
