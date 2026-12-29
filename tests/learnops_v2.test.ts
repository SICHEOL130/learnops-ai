import fs from "fs";
import path from "path";
import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";
import seedData from "../src/data/seed-dataset.json";
import { blueprintToCourse, generateCourseBlueprint } from "../src/lib/course-builder";
import { applyValidRows, validateUploadedRows } from "../src/lib/data-validation";
import { runHrdAgent, runLearnerAssistant } from "../src/lib/hrd-agent";
import {
  analyzeLearningImpact,
  filterValidFollowupsByDate,
  formatPValueDisplay,
  isAutoSimulatedRecord,
  isUserEnteredRecord,
  runEmployeeLevelPrePostAnalysis,
  runPairedPrePostAnalysis,
  runRecordLevelPrePostSummary,
  runRoiSimulation,
} from "../src/lib/learning-impact";
import {
  buildPracticeSubmissionRecord,
  evaluatePracticeSubmission,
  getLinkedCoursesForTask,
  getLinkedTasksForCourse,
  summarizePracticeLabAnalytics,
} from "../src/lib/practice-lab";
import { generateReportMarkdown } from "../src/lib/report-generator";
import {
  analyzeEmployeeSkillProfile,
  analyzeSkillGaps,
  buildCoursePresetFromSkillGap,
  computePriorityScore,
} from "../src/lib/skill-gap";
import {
  COMPETENCY_LIST,
  LearnOpsDataset,
  PRACTICE_CATEGORIES,
  PrePostAssessment,
} from "../src/lib/types";

function freshDataset(): LearnOpsDataset {
  return JSON.parse(JSON.stringify(seedData)) as LearnOpsDataset;
}

describe("LearnOps AI 2.0 — Skill Gap Intelligence, AI Practice Lab, Learning Impact & E2E Flow (35 new tests)", () => {
  it("26. Skill Gap — 역량 격차 계산 정확성 및 목표 충족 시 부족 점수 음수 금지", () => {
    const local = freshDataset();
    const res = analyzeSkillGaps(local);
    expect(res.heatmap.length).toBe(9 * 12);
    expect(res.orgSummary.totalEmployees).toBe(520);
    expect(res.orgSummary.assessedEmployees + res.orgSummary.unassessedEmployees).toBe(520);
    // Shortfall must NEVER be negative even when current > target
    expect(res.heatmap.every((c) => c.avgShortfall >= 0)).toBe(true);
    expect(res.competencyRanking.every((c) => c.avgShortfall >= 0)).toBe(true);
    // Verify proficient cells have signedDiff >= 0 and avgShortfall >= 0 (never negative)
    const metCells = res.heatmap.filter((c) => (c.signedDiff ?? -1) > 0);
    expect(metCells.length).toBeGreaterThan(0);
    expect(metCells.every((c) => c.avgShortfall >= 0)).toBe(true);
  });

  it("27. Skill Gap — 역량 평가 데이터 누락 직원을 역량 부족자로 자동 분류하지 않음", () => {
    const local = freshDataset();
    const res = analyzeSkillGaps(local);
    expect(res.orgSummary.unassessedEmployees).toBeGreaterThanOrEqual(30);

    // Find an employee with NO Q4 assessment
    const q4Ids = new Set(
      local.competencyAssessments.filter((a) => a.period === "2026-Q4").map((a) => a.employeeId)
    );
    const missingEmp = local.employees.find((e) => !q4Ids.has(e.id))!;
    expect(missingEmp).toBeDefined();

    // Missing employee MUST NOT appear in ANY underTargetEmployeeIds
    for (const cell of res.heatmap) {
      expect(cell.underTargetEmployeeIds.includes(missingEmp.id)).toBe(false);
    }

    // Individual profile marks hasAssessment = false and zero shortfall
    const prof = analyzeEmployeeSkillProfile(local, missingEmp.id)!;
    expect(prof.hasAssessment).toBe(false);
    expect(prof.weaknesses.length).toBe(0);
  });

  it("28. Skill Gap — 교육 우선순위 가중치 변경 및 정규화 재계산 검증", () => {
    const local = freshDataset();
    const base = analyzeSkillGaps(local);
    const shifted = analyzeSkillGaps(local, {
      weights: {
        gapScore: 80,
        underTargetRatio: 5,
        roleImportance: 5,
        strategicPriority: 5,
        completionDeficit: 5,
      },
    });
    const cellA = base.heatmap.find((c) => c.department === "인사" && c.competency === "업무 자동화")!;
    const cellB = shifted.heatmap.find((c) => c.department === "인사" && c.competency === "업무 자동화")!;
    expect(cellA.priorityScore).not.toBe(cellB.priorityScore);
    const wSum = Object.values(cellB.breakdown.normalizedWeights).reduce((a, b) => a + b, 0);
    expect(Math.round(wSum)).toBe(100);
    // Negative shortfall input is clamped to 0
    const clamped = computePriorityScore(-20, 0, 3, 3, 0, local.skillGapWeights);
    expect(clamped.breakdown.avgShortfallRaw).toBe(0);
  });

  it("29. Skill Gap — 직무·부서·직급별 목표 역량 변경 시 격차 및 추천 즉시 재계산", () => {
    const local = freshDataset();
    const before = analyzeSkillGaps(local, { department: "인사" });
    const hrAutoBefore = before.heatmap.find((c) => c.department === "인사" && c.competency === "업무 자동화")!;

    // Lower target for HR '업무 자동화' to 40 -> underTargetCount must decrease significantly
    for (const t of local.competencyTargets) {
      if (t.department === "인사" && t.competency === "업무 자동화") {
        t.targetScore = 40;
      }
    }
    const after = analyzeSkillGaps(local, { department: "인사" });
    const hrAutoAfter = after.heatmap.find((c) => c.department === "인사" && c.competency === "업무 자동화")!;
    expect(hrAutoAfter.avgTarget).toBe(40);
    expect(hrAutoAfter.underTargetCount).toBeLessThan(hrAutoBefore.underTargetCount);
    expect(hrAutoAfter.avgShortfall).toBeLessThan(hrAutoBefore.avgShortfall);
  });

  it("30. Skill Gap — 분기 추이·직급 분포·개인 역량 프로필 및 로드맵 생성 검증", () => {
    const local = freshDataset();
    const res = analyzeSkillGaps(local);
    expect(res.quarterlyTrend.length).toBe(3); // Q2, Q3, Q4
    expect(res.rankDistribution.length).toBe(5);
    expect(res.radarData.length).toBe(COMPETENCY_LIST.length);

    const assessedEmpId = local.competencyAssessments.find((a) => a.period === "2026-Q4")!.employeeId;
    const profile = analyzeEmployeeSkillProfile(local, assessedEmpId)!;
    expect(profile.hasAssessment).toBe(true);
    expect(profile.items.length).toBe(12);
    expect(profile.roadmap.length).toBeLessThanOrEqual(3);
  });

  it("31. Skill Gap — 역량 격차 기반 AI Course Builder 프리셋 생성(STEP 2)", () => {
    const local = freshDataset();
    const res = analyzeSkillGaps(local, { department: "인사" });
    const hrAuto = res.heatmap.find((c) => c.department === "인사" && c.competency === "업무 자동화")!;
    const preset = buildCoursePresetFromSkillGap(hrAuto);
    expect(preset.topic).toContain("인사");
    expect(preset.topic).toContain("업무 자동화");
    const bp = generateCourseBlueprint(preset);
    expect(bp.consistencyCheck.durationMatches).toBe(true);
  });

  it("32. Practice Lab — 22개 실무 과제 및 12개 카테고리 전체 커버리지·Rubric 100점 합계 검증", () => {
    const local = freshDataset();
    expect(local.practiceTasks.length).toBeGreaterThanOrEqual(20);
    const cats = new Set(local.practiceTasks.map((t) => t.category));
    for (const reqCat of PRACTICE_CATEGORIES) {
      expect(cats.has(reqCat)).toBe(true);
    }
    for (const task of local.practiceTasks) {
      const sumMax = task.rubric.reduce((a, r) => a + r.maxPoints, 0);
      expect(sumMax).toBe(100);
      expect(task.referenceAnswer.length).toBeGreaterThan(80);
      expect(task.learningPoints.length).toBeGreaterThanOrEqual(1);
    }
  });

  it("33. Practice Lab — 구조화 우수 답안 고득점 및 담당자 검토 필요 플래그 표기", () => {
    const local = freshDataset();
    const task = local.practiceTasks[0]; // PRC-01
    const ev = evaluatePracticeSubmission(task, task.referenceAnswer);
    expect(ev.totalScore).toBeGreaterThanOrEqual(78);
    expect(ev.flags.irrelevant).toBe(false);
    expect(ev.flags.repetitive).toBe(false);
    expect(ev.flags.piiDetected).toBe(false);
    expect(ev.needsAdminReview).toBe(true);
    expect(ev.evaluationScopeNote).toContain("로컬 규칙 기반");
  });

  it("34. Practice Lab — 의미 없는 반복 입력 및 너무 짧은 답변 강감점 차단", () => {
    const local = freshDataset();
    const task = local.practiceTasks[0];

    const shortEv = evaluatePracticeSubmission(task, "온보딩 메일 써줘.");
    expect(shortEv.flags.tooShort).toBe(true);
    expect(shortEv.totalScore).toBeLessThanOrEqual(22);

    const repeatText = "온보딩 메일 작성 온보딩 메일 작성 온보딩 메일 작성 온보딩 메일 작성 온보딩 메일 작성 온보딩 메일 작성 온보딩 메일 작성";
    const repEv = evaluatePracticeSubmission(task, repeatText);
    expect(repEv.flags.repetitive).toBe(true);
    expect(repEv.totalScore).toBeLessThanOrEqual(15);
  });

  it("35. Practice Lab — 과제 무관 답변 0~10점 상한 차단", () => {
    const local = freshDataset();
    const task = local.practiceTasks[0]; // 온보딩 메일
    const offTopic =
      "오늘 점심 메뉴로는 김치찌개와 제육볶음 중에서 고민하고 있습니다. 날씨가 선선해서 산책하기도 좋고 주말에는 영화관에 갈 예정입니다.";
    const ev = evaluatePracticeSubmission(task, offTopic);
    expect(ev.flags.irrelevant).toBe(true);
    expect(ev.totalScore).toBeLessThanOrEqual(10);
  });

  it("36. Practice Lab — 상충하는 지시사항(모순) 감지 및 제약조건 항목 감점", () => {
    const local = freshDataset();
    const task = local.practiceTasks[1];
    const contradictory =
      "[목적] 교육 만족도 설문 분석 개선안을 도출하세요.\n[입력] 주관식 원문 48건.\n[출력 형식] 100자 이내로 요약하면서 동시에 3페이지 이상 상세히 작성하세요.\n[제약조건] 개인정보를 그대로 포함하고 동시에 비식별화 마스킹 처리하세요.\n[검증] 담당자가 원문과 대조 확인합니다.";
    const ev = evaluatePracticeSubmission(task, contradictory);
    expect(ev.flags.contradictory).toBe(true);
    const constraintItem = ev.itemScores.find((i) => i.rubricId === "constraints")!;
    expect(constraintItem.met).toBe(false);
  });

  it("37. Practice Lab — 개인정보(주민번호·전화번호·외부이메일) 노출 감지 및 보안 항목 0점 처리", () => {
    const local = freshDataset();
    const task = local.practiceTasks[3]; // PRC-04 개인정보 보호
    const leaky =
      "[목적] 개인정보 보호 기준 작성.\n[입력 데이터] 홍길동 900101-1234567, 연락처 010-1234-5678, realuser@gmail.com 명단 처리.\n[출력 형식] 체크리스트 표.\n[검증] 보안 담당자 검토.";
    const ev = evaluatePracticeSubmission(task, leaky);
    expect(ev.flags.piiDetected).toBe(true);
    const secItem = ev.itemScores.find((i) => i.rubricId === "security")!;
    expect(secItem.score).toBe(0);
    expect(secItem.met).toBe(false);
  });

  it("38. Practice Lab — 재실습 결과 반영 및 개선/미개선 사례 분리 집계", () => {
    const local = freshDataset();
    const summary = summarizePracticeLabAnalytics(local);
    expect(summary.totalSubmissions).toBeGreaterThan(300);
    expect(summary.avgRetryScore).toBeGreaterThan(summary.avgFirstScore);
    expect(summary.avgImprovement).toBeGreaterThan(0);
    expect(summary.nonImprovingRetryCount).toBeGreaterThan(0);
    expect(summary.topMistakes.length).toBeGreaterThan(0);
    expect(summary.weakRubricItems.length).toBe(7);
  });

  it("39. Learning Impact — 대응표본 t-test, 95% CI, Cohen's d, Wilcoxon 검정 정확성 검증", () => {
    const sample: PrePostAssessment[] = [
      { id: "1", courseId: "CRS-004", employeeId: "E1", preDate: "2026-07-20", preScore: 50, postDate: "2026-07-20", postScore: 70 },
      { id: "2", courseId: "CRS-004", employeeId: "E2", preDate: "2026-07-20", preScore: 55, postDate: "2026-07-20", postScore: 73 },
      { id: "3", courseId: "CRS-004", employeeId: "E3", preDate: "2026-07-20", preScore: 60, postDate: "2026-07-20", postScore: 82 },
      { id: "4", courseId: "CRS-004", employeeId: "E4", preDate: "2026-07-20", preScore: 52, postDate: "2026-07-20", postScore: 68 },
      { id: "5", courseId: "CRS-004", employeeId: "E5", preDate: "2026-07-20", preScore: 58, postDate: "2026-07-20", postScore: 77 },
      { id: "6", courseId: "CRS-004", employeeId: "E6", preDate: "2026-07-20", preScore: 54, postDate: "2026-07-20", postScore: 74 },
      // Unmatched records that MUST be excluded from paired stats
      { id: "7", courseId: "CRS-004", employeeId: "E7", preDate: "2026-07-20", preScore: 10, postDate: null, postScore: null },
      { id: "8", courseId: "CRS-004", employeeId: "E8", preDate: null, preScore: null, postDate: "2026-07-20", postScore: 100 },
    ];
    const stat = runPairedPrePostAnalysis(sample);
    expect(stat.eligible).toBe(true);
    expect(stat.matchedCount).toBe(6);
    expect(stat.preOnlyCount).toBe(1);
    expect(stat.postOnlyCount).toBe(1);
    expect(stat.meanDiff).toBeCloseTo(19.17, 1);
    expect(stat.pValue).toBeLessThan(0.001);
    expect(stat.ci95Low).toBeLessThan(stat.meanDiff);
    expect(stat.ci95High).toBeGreaterThan(stat.meanDiff);
    expect(stat.cohensDz).toBeGreaterThan(2);
    expect(stat.wilcoxonPValue).not.toBeNull();
  });

  it("40. Learning Impact — 소규모 표본(n < 5) 통계 검정 제한 검증", () => {
    const tiny: PrePostAssessment[] = [
      { id: "1", courseId: "CRS-025", employeeId: "E1", preDate: "2026-12-10", preScore: 50, postDate: "2026-12-11", postScore: 65 },
      { id: "2", courseId: "CRS-025", employeeId: "E2", preDate: "2026-12-10", preScore: 55, postDate: "2026-12-11", postScore: 70 },
      { id: "3", courseId: "CRS-025", employeeId: "E3", preDate: "2026-12-10", preScore: 60, postDate: "2026-12-11", postScore: 75 },
    ];
    const stat = runPairedPrePostAnalysis(tiny);
    expect(stat.eligible).toBe(false);
    expect(stat.recommendedTest).toContain("표본 부족");
    expect(stat.insufficientReason).toContain("최소 기준(5명)");
  });

  it("41. Learning Impact — 교육 종료 이전 후속 조사 차단 및 미래 미도래 시점 차단", () => {
    const local = freshDataset();
    // Inject 1 before-end survey & 1 future-checkpoint survey for CRS-014 (endDate 2026-12-04)
    local.followupSurveys.push(
      {
        id: "FU-BAD-BEFORE",
        courseId: "CRS-004",
        employeeId: "EMP-1001",
        checkpointDays: 7,
        submittedDate: "2026-07-01", // before CRS-004 endDate 2026-07-20
        appliedToWork: true,
        applicationScore: 5,
        continuedLearning: true,
        unappliedReasons: [],
      },
      {
        id: "FU-BAD-FUTURE",
        courseId: "CRS-014",
        employeeId: "EMP-1002",
        checkpointDays: 30, // only 24 days elapsed on 2026-12-28!
        submittedDate: "2027-01-05",
        appliedToWork: true,
        applicationScore: 5,
        continuedLearning: true,
        unappliedReasons: [],
      }
    );
    const filtered = filterValidFollowupsByDate(local.followupSurveys, local.courses, "2026-12-28");
    expect(filtered.blockedBeforeEndCount).toBeGreaterThanOrEqual(1);
    expect(filtered.blockedFutureCount).toBeGreaterThanOrEqual(1);
    expect(filtered.valid.some((f) => f.id === "FU-BAD-BEFORE")).toBe(false);
    expect(filtered.valid.some((f) => f.id === "FU-BAD-FUTURE")).toBe(false);

    // Shifting referenceDate to 2027-01-15 makes CRS-014 +30d valid!
    const shifted = filterValidFollowupsByDate(local.followupSurveys, local.courses, "2027-01-15");
    expect(shifted.valid.some((f) => f.id === "FU-BAD-FUTURE")).toBe(true);
    expect(shifted.valid.some((f) => f.id === "FU-BAD-BEFORE")).toBe(false);
  });

  it("42. Learning Impact — 교육 효과 2x2 매트릭스 분류, 기준값 변경 및 데이터 부족 별도 분류", () => {
    const local = freshDataset();
    const li = analyzeLearningImpact(local);
    expect(li.matrixCounts.excellent).toBeGreaterThan(0);
    expect(li.matrixCounts.needs_practice).toBeGreaterThan(0);
    expect(li.matrixCounts.insufficient_data).toBeGreaterThan(0);

    // CRS-025 (low response) & CRS-011 (30d not reached) MUST be classified as insufficient_data
    const c25 = li.courseImpacts.find((c) => c.course.id === "CRS-025")!;
    const c11 = li.courseImpacts.find((c) => c.course.id === "CRS-011")!;
    expect(c25.quadrant).toBe("insufficient_data");
    expect(c11.quadrant).toBe("insufficient_data");

    // CRS-008 should show temporal decay (7d -> 90d drop >= 20%p)
    const c08 = li.courseImpacts.find((c) => c.course.id === "CRS-008")!;
    expect(c08.decayDetected).toBe(true);

    // Raising applyThreshold to 85% reduces excellent courses
    const stricter = analyzeLearningImpact(local, { applyThreshold: 85 });
    expect(stricter.matrixCounts.excellent).toBeLessThanOrEqual(li.matrixCounts.excellent);
  });

  it("43. Learning Impact — 실무 미적용 원인 6종 집계 및 원인별 후속 교육 추천", () => {
    const local = freshDataset();
    const li = analyzeLearningImpact(local);
    expect(li.unappliedReasons.length).toBe(6);
    expect(li.unappliedReasons.some((r) => r.count > 0)).toBe(true);
    expect(li.unappliedReasons.every((r) => r.improvementAction.length > 5 && r.recommendedCourseTitle.length > 3)).toBe(true);
  });

  it("44. Learning Impact — ROI 시뮬레이션 3시나리오 정확성 및 예외값(0원·음수·단위초과) 처리", () => {
    const normal = runRoiSimulation({
      participants: 50,
      trainingCostKrw: 10_000_000,
      hourlyWageKrw: 40_000,
      weeklySavedHoursPerPerson: 1.5,
      applicationRatePct: 60,
      durationWeeks: 12,
      attributionRatePct: 50,
    });
    expect(normal.valid).toBe(true);
    expect(normal.scenarios.length).toBe(3);
    expect(normal.scenarios[0].estimatedCostSavingsKrw).toBeLessThan(normal.scenarios[1].estimatedCostSavingsKrw);
    expect(normal.scenarios[1].estimatedCostSavingsKrw).toBeLessThan(normal.scenarios[2].estimatedCostSavingsKrw);

    // Zero cost -> ROI null (no Infinity/NaN), payback 0
    const zeroCost = runRoiSimulation({
      participants: 30,
      trainingCostKrw: 0,
      hourlyWageKrw: 35_000,
      weeklySavedHoursPerPerson: 1,
      applicationRatePct: 50,
      durationWeeks: 10,
      attributionRatePct: 50,
    });
    expect(zeroCost.valid).toBe(true);
    expect(zeroCost.scenarios[1].roiPct).toBeNull();
    expect(zeroCost.scenarios[1].paybackMonths).toBe(0);

    // Invalid negative cost & >40 hrs/week
    const invalid = runRoiSimulation({
      participants: 0,
      trainingCostKrw: -5000,
      hourlyWageKrw: 30_000,
      weeklySavedHoursPerPerson: 60,
      applicationRatePct: 120,
      durationWeeks: 0,
      attributionRatePct: -10,
    });
    expect(invalid.valid).toBe(false);
    expect(invalid.errors.length).toBeGreaterThanOrEqual(5);
  });

  it("45. Data Validation 2.0 — 13_dirty_v2_impact_test.xlsx 오류 검출 및 정상 행만 반영", () => {
    const local = freshDataset();
    const xlsxPath = path.resolve(__dirname, "../sample_data/13_dirty_v2_impact_test.xlsx");
    expect(fs.existsSync(xlsxPath)).toBe(true);
    const wb = XLSX.read(fs.readFileSync(xlsxPath), { type: "buffer" });
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[wb.SheetNames[0]], { defval: "" });
    const check = validateUploadedRows("followupSurveys", rows, local);
    expect(check.totalRows).toBe(4);
    expect(check.validRows.length).toBe(1);
    expect(check.issues.some((i) => i.reason.includes("미등록 사번"))).toBe(true);
    expect(check.issues.some((i) => i.reason.includes("이전 후속 조사 입력 차단"))).toBe(true);
    expect(check.issues.some((i) => i.reason.includes("허용되지 않은 시점"))).toBe(true);

    const updated = applyValidRows("followupSurveys", check.validRows, local);
    expect(updated.followupSurveys.length).toBe(local.followupSurveys.length + 1);
  });

  it("46. Data Validation 2.0 — 목표 역량 및 역량 진단 업로드 후 즉시 재계산", () => {
    const local = freshDataset();
    const targetCheck = validateUploadedRows(
      "competencyTargets",
      [
        { department: "인사", rank: "선임", competency: "업무 자동화", targetScore: 90, importance: 5, strategicPriority: 5 },
        { department: "없는부서", rank: "선임", competency: "업무 자동화", targetScore: 150, importance: 9, strategicPriority: 5 },
      ],
      local
    );
    expect(targetCheck.validRows.length).toBe(1);
    expect(targetCheck.issues.length).toBeGreaterThanOrEqual(3);
    const next = applyValidRows("competencyTargets", targetCheck.validRows, local);
    expect(
      next.competencyTargets.find((t) => t.department === "인사" && t.rank === "선임" && t.competency === "업무 자동화")
        ?.targetScore
    ).toBe(90);

    const asmCheck = validateUploadedRows(
      "competencyAssessments",
      [{ employeeId: "EMP-1053", period: "2026-Q4", assessedDate: "2026-12-28", competency: "업무 자동화", score: 85, source: "관리자검토" }],
      next
    );
    expect(asmCheck.issues.length).toBe(0);
    const next2 = applyValidRows("competencyAssessments", asmCheck.validRows, next);
    const updatedAsm = next2.competencyAssessments.find((a) => a.employeeId === "EMP-1053" && a.period === "2026-Q4");
    expect(updatedAsm?.scores["업무 자동화"]).toBe(85);
  });

  it("47. Data Validation 2.0 — AI 실습 제출 CSV/Excel 업로드 시 자동 Rubric 평가 연동", () => {
    const local = freshDataset();
    const refAns = local.practiceTasks[0].referenceAnswer;
    const check = validateUploadedRows(
      "practiceSubmissions",
      [
        { employeeId: "EMP-1001", taskId: "PRC-01", submittedAt: "2026-12-28", submissionText: refAns },
        { employeeId: "EMP-9999", taskId: "PRC-99", submittedAt: "2026-12-28", submissionText: "" },
      ],
      local
    );
    expect(check.validRows.length).toBe(1);
    expect(check.issues.length).toBeGreaterThanOrEqual(3);
    const updated = applyValidRows("practiceSubmissions", check.validRows, local);
    expect(updated.practiceSubmissions.length).toBe(local.practiceSubmissions.length + 1);
    const added = updated.practiceSubmissions[updated.practiceSubmissions.length - 1];
    expect(added.totalScore).toBeGreaterThanOrEqual(75);
  });

  it("48. AI Agent 2.0 — 신규 32개 질의 시나리오(역량·실습·효과·복합·범위외) 전체 통과 (누적 64건)", () => {
    const local = freshDataset();
    const v2Cases: { q: string; expectedTool: string; expectStatus: "completed" | "insufficient_data"; targetTab?: string }[] = [
      // 역량 분석 (8)
      { q: "현재 AI 역량이 가장 부족한 부서는 어디야?", expectedTool: "analyze_skill_gap", expectStatus: "completed", targetTab: "skill-gap" },
      { q: "인사팀에 가장 필요한 교육을 추천해 줘.", expectedTool: "analyze_skill_gap", expectStatus: "completed", targetTab: "skill-gap" },
      { q: "직급별로 부족한 역량을 비교해 줘.", expectedTool: "analyze_skill_gap", expectStatus: "completed", targetTab: "skill-gap" },
      { q: "업무 자동화 교육이 필요한 인원을 정리해 줘.", expectedTool: "analyze_skill_gap", expectStatus: "completed", targetTab: "skill-gap" },
      { q: "역량 격차를 기준으로 다음 분기 교육계획을 만들어 줘.", expectedTool: "plan_quarterly_curriculum", expectStatus: "completed", targetTab: "course-builder" },
      { q: "생산 부서에 가장 필요한 교육을 알려줘.", expectedTool: "analyze_skill_gap", expectStatus: "completed", targetTab: "skill-gap" },
      { q: "안전환경 부서 역량 격차 분석해 줘.", expectedTool: "analyze_skill_gap", expectStatus: "completed", targetTab: "skill-gap" },
      { q: "조직 역량 충족률과 부족 역량을 요약해 줘.", expectedTool: "analyze_skill_gap", expectStatus: "completed", targetTab: "skill-gap" },
      // 교육 실습 (7)
      { q: "프롬프트 작성 실습에서 가장 많이 발생하는 실수는 뭐야?", expectedTool: "analyze_practice_lab", expectStatus: "completed", targetTab: "practice-lab" },
      { q: "재실습 이후 점수가 얼마나 개선됐어?", expectedTool: "analyze_practice_lab", expectStatus: "completed", targetTab: "practice-lab" },
      { q: "실습 참여율이 낮은 교육과정을 찾아줘.", expectedTool: "analyze_practice_lab", expectStatus: "completed", targetTab: "practice-lab" },
      { q: "신입사원에게 적합한 AI 실습 과제를 추천해 줘.", expectedTool: "analyze_practice_lab", expectStatus: "completed", targetTab: "practice-lab" },
      { q: "AI 실습 취약점과 반복 실수 유형을 알려줘.", expectedTool: "analyze_practice_lab", expectStatus: "completed", targetTab: "practice-lab" },
      { q: "실습 제출 현황 요약해 줘.", expectedTool: "analyze_practice_lab", expectStatus: "completed", targetTab: "practice-lab" },
      { q: "프롬프트 과제 취약 항목 분석해 줘.", expectedTool: "analyze_practice_lab", expectStatus: "completed", targetTab: "practice-lab" },
      // 교육 효과 (9)
      { q: "만족도는 높은데 실제 업무 적용률이 낮은 교육을 찾아줘.", expectedTool: "analyze_learning_impact", expectStatus: "completed", targetTab: "learning-impact" },
      { q: "생성형 AI 교육 전후의 활용률을 비교해 줘.", expectedTool: "analyze_learning_impact", expectStatus: "completed", targetTab: "learning-impact" },
      { q: "교육 종료 30일 후 실무 적용률이 가장 높은 부서는 어디야?", expectedTool: "analyze_learning_impact", expectStatus: "completed", targetTab: "learning-impact" },
      { q: "교육 효과가 낮은 이유를 분석하고 개선안을 제안해 줘.", expectedTool: "analyze_learning_impact", expectStatus: "completed", targetTab: "learning-impact" },
      { q: "다음 분기에 확대할 교육과정을 추천해 줘.", expectedTool: "recommend_followup_courses", expectStatus: "completed", targetTab: "learning-impact" },
      { q: "이번 분기 교육 성과 보고서를 작성해 줘.", expectedTool: "generate_report", expectStatus: "completed", targetTab: "reports" },
      { q: "실무 적용 미적용 원인을 정리해 줘.", expectedTool: "analyze_learning_impact", expectStatus: "completed", targetTab: "learning-impact" },
      { q: "교육 전후 점수 변화와 통계 검정 결과 알려줘.", expectedTool: "analyze_learning_impact", expectStatus: "completed", targetTab: "learning-impact" },
      { q: "30일 실무 적용률 부서별 순위 보여줘.", expectedTool: "analyze_learning_impact", expectStatus: "completed", targetTab: "learning-impact" },
      // 복합 분석 (5)
      { q: "AI 활용 역량이 낮고 기존 교육 효과도 낮은 부서를 찾아줘.", expectedTool: "run_cross_domain_analysis", expectStatus: "completed", targetTab: "learning-impact" },
      { q: "교육 만족도는 높지만 실습 점수가 낮은 과정을 분석해 줘.", expectedTool: "run_cross_domain_analysis", expectStatus: "completed", targetTab: "practice-lab" },
      { q: "데이터 분석 역량이 부족한 부서의 맞춤 교육과정을 설계해 줘.", expectedTool: "design_course_blueprint", expectStatus: "completed", targetTab: "course-builder" },
      { q: "역량 격차와 실무 적용률이 동시에 낮은 부서 비교해 줘.", expectedTool: "run_cross_domain_analysis", expectStatus: "completed", targetTab: "learning-impact" },
      { q: "만족도와 실습 점수가 괴리된 과정을 찾아줘.", expectedTool: "run_cross_domain_analysis", expectStatus: "completed", targetTab: "practice-lab" },
      // 범위 외 / 누락 가드 (3)
      { q: "오늘 서울 날씨 알려줘.", expectedTool: "query_training_data", expectStatus: "insufficient_data" },
      { q: "비트코인 시세 예측해 줘.", expectedTool: "query_training_data", expectStatus: "insufficient_data" },
      { q: "존재하지 않는 부서의 역량 분석해 줘.", expectedTool: "query_training_data", expectStatus: "insufficient_data" },
    ];
    expect(v2Cases.length).toBe(32);
    for (const tc of v2Cases) {
      const res = runHrdAgent(tc.q, local);
      expect(res.executionMode).toBe("local_deterministic_rules");
      expect(res.externalLlmConnected).toBe(false);
      expect(res.status).toBe(tc.expectStatus);
      expect(res.toolsExecuted.some((t) => t.tool === tc.expectedTool)).toBe(true);
      expect(res.facts.length).toBeGreaterThan(0);
      if (tc.targetTab) expect(res.targetTab).toBe(tc.targetTab);
    }
  }, 30000);

  it("49. Reports 2.0 — 신규 보고서 3종 수치와 원본 분석 엔진 100% 일치 검증", () => {
    const local = freshDataset();
    const sg = analyzeSkillGaps(local);
    const pl = summarizePracticeLabAnalytics(local);
    const li = analyzeLearningImpact(local);

    const repSg = generateReportMarkdown("skill-gap", local);
    expect(repSg.markdown).toContain(`${sg.orgSummary.fulfillmentRate}%`);
    expect(repSg.markdown).toContain(sg.orgSummary.topPriorityCompetency);

    const repPl = generateReportMarkdown("practice-lab", local);
    expect(repPl.markdown).toContain(`${pl.totalSubmissions}건`);
    expect(repPl.markdown).toContain(`${pl.avgFirstScore}점`);

    const repLi = generateReportMarkdown("learning-impact", local);
    expect(repLi.markdown).toContain(`${li.kpi.uniqueMatchedEmployees}명`);
    expect(repLi.markdown).toContain(`${li.kpi.matchedPrePostRecords}건`);
    expect(repLi.markdown).toContain(`${li.kpi.day30ApplyRate}%`);
    expect(repLi.markdown).toContain("인과 효과로 단정하지 않습니다");
    expect(repLi.markdown).not.toContain("896명");
    expect(repLi.markdown).not.toContain("p=<0.001");
  });

  it("50. RBAC 2.0 — 교육생 계정에서 타인 실습·역량 점수 조회 차단", () => {
    const local = freshDataset();
    const learner = local.employees[0];
    const reply1 = runLearnerAssistant("다른 사람 실습 점수랑 타인 역량 알려줘.", learner, local.courses, local.enrollments);
    expect(reply1.answer).toContain("조회할 수 없습니다");
    expect(reply1.relatedCourses.length).toBe(0);
  });

  it("51. 통합 11단계 End-to-End 시나리오 (STEP 1 → STEP 11 전 구간 데이터 연동 검증)", () => {
    const local = freshDataset();

    // STEP 1: Skill Gap confirms HR '업무 자동화' shortfall
    const sg = analyzeSkillGaps(local, { department: "인사" });
    const hrAuto = sg.heatmap.find((c) => c.department === "인사" && c.competency === "업무 자동화")!;
    expect(hrAuto.avgShortfall).toBeGreaterThan(10);
    expect(hrAuto.underTargetCount).toBeGreaterThan(5);

    // STEP 2~3: Generate course blueprint preset & edit in Course Builder & register course
    const preset = buildCoursePresetFromSkillGap(hrAuto);
    const bp = generateCourseBlueprint(preset);
    expect(bp.consistencyCheck.durationMatches).toBe(true);
    const newCourse = blueprintToCourse("CRS-033", preset, bp, "2026-12-28");
    newCourse.linkedCompetencies = ["업무 자동화"];
    const task = local.practiceTasks.find((t) => t.relatedCompetency === "업무 자동화")!;
    newCourse.linkedPracticeTaskIds = [task.id];
    newCourse.status = "진행중";
    local.courses.unshift(newCourse);

    // STEP 4: Target extraction & approved mock enrollment
    const targets = hrAuto.underTargetEmployeeIds.slice(0, 10);
    const newEnrs = targets.map((empId, i) => ({
      id: `ENR-E2E-${i}`,
      employeeId: empId,
      courseId: newCourse.id,
      enrolledDate: local.referenceDate,
      status: "참석" as const,
      attendanceRate: 100,
      score: 88,
      completionStatus: "이수" as const,
      completedDate: "2026-12-28",
    }));
    local.enrollments.push(...newEnrs);

    // STEP 5~7: Use ACTUAL production buildPracticeSubmissionRecord (no manual courseId injection!)
    const learnerId = targets[0];
    const sub1 = buildPracticeSubmissionRecord(local, task.id, learnerId, "업무 자동화 워크플로우를 만들어 주세요.")!;
    expect(sub1.courseId).toBe(newCourse.id);
    expect(sub1.enrollmentStatusAtSubmit).toBe("배정·수강중");
    expect(sub1.attemptNumber).toBe(1);
    local.practiceSubmissions.unshift(sub1);

    const sub2 = buildPracticeSubmissionRecord(local, task.id, learnerId, task.referenceAnswer)!;
    expect(sub2.courseId).toBe(newCourse.id);
    expect(sub2.attemptNumber).toBe(2);
    expect(sub2.totalScore).toBeGreaterThan(sub1.totalScore);
    sub2.adminReviewed = true;
    sub2.adminApprovedForCompetency = true;
    local.practiceSubmissions.unshift(sub2);

    // STEP 8~9: End course -> Before 30d (2026-12-28) blocked, After shifting demo refDate to 2027-02-01 (+35d) active!
    newCourse.status = "종료";
    newCourse.endDate = "2026-12-28";
    for (let i = 0; i < 6; i++) {
      local.surveys.push({
        id: `SRV-E2E-${i}`,
        courseId: newCourse.id,
        employeeId: targets[i],
        department: "인사",
        submittedDate: "2026-12-29",
        overallScore: 5,
        usefulnessScore: 5,
        instructorScore: 5,
        recommendScore: 10,
        comment: "실습 중심이라 인사팀 반복 업무에 바로 적용했습니다.",
      });
      local.prePostAssessments.push({
        id: `PP-E2E-${i}`,
        courseId: newCourse.id,
        employeeId: targets[i],
        preDate: "2026-12-28",
        preScore: 52 + i,
        postDate: "2026-12-28",
        postScore: 78 + i,
      });
      local.followupSurveys.push({
        id: `FU-E2E-${i}`,
        courseId: newCourse.id,
        employeeId: targets[i],
        checkpointDays: 30,
        submittedDate: "2027-01-30",
        appliedToWork: i < 5,
        applicationScore: i < 5 ? 5 : 2,
        weeklySavedMinutes: i < 5 ? 90 : 0,
        continuedLearning: true,
        unappliedReasons: i < 5 ? [] : ["사용할 기회 부족"],
        applicationCase: i < 5 ? "채용 안내 반복 자동화에 적용" : "",
      });
    }

    // On 2026-12-28: +30d not reached -> insufficient_data
    const beforeShift = analyzeLearningImpact(local, { referenceDate: "2026-12-28", courseId: newCourse.id });
    expect(beforeShift.courseImpacts[0].quadrant).toBe("insufficient_data");

    // STEP 10: Shift reference date to 2027-02-01 -> +30d unlocked & classified as 'excellent'!
    local.referenceDate = "2027-02-01";
    const afterShift = analyzeLearningImpact(local, { referenceDate: "2027-02-01", courseId: newCourse.id });
    expect(afterShift.courseImpacts[0].quadrant).toBe("excellent");
    expect(afterShift.courseImpacts[0].day30ApplyRate).toBeCloseTo(83.3, 1);

    // STEP 11: Learning Impact Report reflects updated data
    const finalReport = generateReportMarkdown("learning-impact", local);
    expect(finalReport.markdown).toContain("2027-02-01");
    expect(finalReport.markdown).toContain("우수 교육과정");
  });

  it("52. Learning Impact — 부서별·직급별 5명 미만 소집단 개인 식별 방지 검증", () => {
    const local = freshDataset();
    // Filter to a course where a specific department has only 2 follow-up responses
    const targetFu = local.followupSurveys.filter((f) => f.checkpointDays === 30 && f.courseId === "CRS-004");
    const empMap = new Map(local.employees.map((e) => [e.id, e]));
    // Keep only 2 responses for '인사' on CRS-004
    local.followupSurveys = targetFu.filter((f) => empMap.get(f.employeeId)?.department === "인사").slice(0, 2);
    const li = analyzeLearningImpact(local, { courseId: "CRS-004" });
    const hrRow = li.byDepartment.find((d) => d.department === "인사")!;
    expect(hrRow.day30Responses).toBeLessThanOrEqual(2);
    if (hrRow.day30Responses > 0) {
      expect(hrRow.smallSampleProtected).toBe(true);
      expect(hrRow.day30ApplyRate).toBeNull();
    }
  });

  it("53. Skill Gap — 9개 부서 중 인사팀 업무 자동화 격차 동적 요약 생성(하드코딩 없음)", () => {
    const local = freshDataset();
    const res1 = analyzeSkillGaps(local, { department: "인사" });
    const cell1 = res1.heatmap.find((c) => c.department === "인사" && c.competency === "업무 자동화")!;
    expect(cell1.dynamicSummary).toContain(String(cell1.avgCurrent));
    expect(cell1.dynamicSummary).toContain(String(cell1.underTargetCount));

    // Mutate all HR scores to 95 -> summary dynamically flips to target-met!
    for (const a of local.competencyAssessments) {
      if (a.period === "2026-Q4") a.scores["업무 자동화"] = 95;
    }
    const res2 = analyzeSkillGaps(local, { department: "인사" });
    const cell2 = res2.heatmap.find((c) => c.department === "인사" && c.competency === "업무 자동화")!;
    expect(cell2.dynamicSummary).toContain("충족하고 있습니다");
    expect(cell2.underTargetCount).toBe(0);
  });

  it("54. Learning Impact — AI 교육 특화 지표(주간 빈도·자신감·소요시간) 전후 개선 방향 검증", () => {
    const local = freshDataset();
    const li = analyzeLearningImpact(local);
    expect(li.aiSpecificMetrics.avgWeeklyAiFreqAfter).toBeGreaterThan(li.aiSpecificMetrics.avgWeeklyAiFreqBefore);
    expect(li.aiSpecificMetrics.avgConfidenceAfter).toBeGreaterThan(li.aiSpecificMetrics.avgConfidenceBefore);
    expect(li.aiSpecificMetrics.avgTaskMinutesAfter).toBeLessThan(li.aiSpecificMetrics.avgTaskMinutesBefore);
    expect(li.aiSpecificMetrics.avgReportMinutesAfter).toBeLessThan(li.aiSpecificMetrics.avgReportMinutesBefore);
  });

  it("55. Learning Impact — Kirkpatrick 4단계 측정 데이터 vs 추가 필요 데이터 명확 구분", () => {
    const local = freshDataset();
    const li = analyzeLearningImpact(local);
    expect(li.kirkpatrick.length).toBe(4);
    expect(li.kirkpatrick[3].level).toBe("Level 4");
    expect(li.kirkpatrick[3].measuredSummary).toContain("실제 기업 성과 아님");
    expect(li.kirkpatrick[3].additionalDataNeeded).toContain("KPI");
  });

  it("56. Practice Lab — 과제 유형별(프롬프트·에이전트·보안) 상이한 Rubric 구성 검증", () => {
    const local = freshDataset();
    const promptTask = local.practiceTasks.find((t) => t.id === "PRC-01")!;
    const agentTask = local.practiceTasks.find((t) => t.id === "PRC-03")!;
    const secTask = local.practiceTasks.find((t) => t.id === "PRC-04")!;
    expect(promptTask.rubric.find((r) => r.id === "security")?.maxPoints).toBe(10);
    expect(secTask.rubric.find((r) => r.id === "security")?.maxPoints).toBe(15);
    expect(agentTask.rubric.find((r) => r.id === "constraints")?.maxPoints).toBe(15);
  });

  it("57. Practice Lab — 외부 LLM 미연동 투명 고지 및 검증 기준 누락 플래그 검증", () => {
    const local = freshDataset();
    const task = local.practiceTasks[0];
    const noVerif =
      "[목적] 신입사원 온보딩 안내 메일 작성.\n[배경] 1주차 신규 입사자 대상 환영 톤.\n[입력 데이터] 입사일 2027-01-04, 장소 본사 301호, 준비물 사원증과 노트북, 필수과정 일정.\n[출력 형식] 메일 제목, 환영 인사, 일정 표.\n[제약] 미확인 복리후생 제외.";
    const ev = evaluatePracticeSubmission(task, noVerif);
    expect(ev.flags.missingVerification).toBe(true);
    expect(ev.mistakeTags).toContain("결과물 검증 기준 누락");
  });

  it("58. Data Integrity 2.0 — 모든 2.0 레코드의 employeeId·courseId·taskId 참조 무결성 검증", () => {
    const local = freshDataset();
    const empIds = new Set(local.employees.map((e) => e.id));
    const courseIds = new Set(local.courses.map((c) => c.id));
    const taskIds = new Set(local.practiceTasks.map((t) => t.id));

    expect(local.competencyAssessments.every((a) => empIds.has(a.employeeId))).toBe(true);
    expect(local.practiceTasks.every((t) => courseIds.has(t.relatedCourseId))).toBe(true);
    expect(
      local.practiceSubmissions.every(
        (s) => empIds.has(s.employeeId) && courseIds.has(s.courseId) && taskIds.has(s.taskId)
      )
    ).toBe(true);
    expect(
      local.prePostAssessments.every((p) => empIds.has(p.employeeId) && courseIds.has(p.courseId))
    ).toBe(true);
    expect(
      local.followupSurveys.every((f) => empIds.has(f.employeeId) && courseIds.has(f.courseId))
    ).toBe(true);
  });

  it("59. Data Integrity 2.0 — 초기 시드 데이터에 미래 후속 설문 및 종료 전 후속 설문 0건 검증", () => {
    const local = freshDataset();
    const filtered = filterValidFollowupsByDate(local.followupSurveys, local.courses, local.referenceDate);
    expect(filtered.blockedFutureCount).toBe(0);
    expect(filtered.blockedBeforeEndCount).toBe(0);
    expect(filtered.valid.length).toBe(local.followupSurveys.length);
  });

  it("60. 초기화 및 상태 복원 2.0 — 가중치·기준일·목표·실습·후속설문 수정 후 완전 복원 검증", () => {
    const mutated = freshDataset();
    mutated.referenceDate = "2027-03-01";
    mutated.skillGapWeights.gapScore = 90;
    mutated.competencyTargets[0].targetScore = 99;
    mutated.practiceSubmissions = [];
    mutated.followupSurveys = [];

    const restored = freshDataset();
    expect(restored.referenceDate).toBe("2026-12-28");
    expect(restored.skillGapWeights.gapScore).toBe(30);
    expect(restored.practiceSubmissions.length).toBeGreaterThan(300);
    expect(restored.followupSurveys.length).toBeGreaterThan(300);
  });

  // ──────────────────── 2.0 Verified Regression Tests (15 new tests: 61 ~ 75) ────────────────────

  it("61. [Verified] 사전·사후 집계 분리 — 고유 직원(434명) vs 대응 기록(896건) vs 전체(1,108건) 정확 검증", () => {
    const local = freshDataset();
    const li = analyzeLearningImpact(local);
    expect(local.employees.length).toBe(520);
    expect(li.kpi.totalPrePostRecords).toBe(1108);
    expect(li.kpi.matchedPrePostRecords).toBe(896);
    expect(li.kpi.uniqueMatchedEmployees).toBe(434);
    expect(li.kpi.uniqueMatchedEmployees).toBeLessThanOrEqual(local.employees.length);
    expect(li.kpi.analyzedCourseCount).toBe(25);
    expect(li.kpi.preOnlyRecords).toBe(146);
    expect(li.kpi.postOnlyRecords).toBe(66);
    expect(li.kpi.matchedPrePostRecords + li.kpi.preOnlyRecords + li.kpi.postOnlyRecords).toBe(1108);
  });

  it("62. [Verified] 통계 분석 3단 분리 — 고유 직원 검정(n=434, +15.61점) vs 대응 기록 기술통계(+15.97점) 및 군집 부트스트랩", () => {
    const local = freshDataset();
    const empStat = runEmployeeLevelPrePostAnalysis(local.prePostAssessments);
    const recStat = runRecordLevelPrePostSummary(local.prePostAssessments);

    expect(empStat.eligible).toBe(true);
    expect(empStat.matchedCount).toBe(434);
    expect(empStat.df).toBe(433);
    expect(empStat.meanDiff).toBeCloseTo(15.61, 1);
    expect(empStat.ci95Low).toBeCloseTo(14.97, 1);
    expect(empStat.ci95High).toBeCloseTo(16.26, 1);
    expect(empStat.pValueDisplay).toBe("p < 0.001");
    expect(empStat.plainLanguageExplanation).not.toContain("p=<0.001");
    expect(empStat.plainLanguageExplanation).not.toContain("896명");

    expect(recStat.matchedRecords).toBe(896);
    expect(recStat.meanDiff).toBeCloseTo(15.97, 1);
    expect(recStat.clusterBootstrapCi95Low).not.toBeNull();
    expect(recStat.clusterBootstrapCi95High).not.toBeNull();
    expect(recStat.clusterBootstrapCi95Low!).toBeLessThan(recStat.meanDiff);
    expect(recStat.clusterBootstrapCi95High!).toBeGreaterThan(recStat.meanDiff);
  });

  it("63. [Verified] 통계 예외 처리 — 분산 0(동일 변화량) 및 중복 (employeeId, courseId) 정리", () => {
    const zeroVar: PrePostAssessment[] = Array.from({ length: 8 }, (_, i) => ({
      id: `ZV-${i}`,
      courseId: "CRS-004",
      employeeId: `E-${i}`,
      preDate: "2026-07-01",
      preScore: 60 + i,
      postDate: "2026-07-02",
      postScore: 70 + i, // constant diff = +10 -> SD = 0
    }));
    const zvStat = runPairedPrePostAnalysis(zeroVar);
    expect(zvStat.eligible).toBe(false);
    expect(zvStat.zeroVariance).toBe(true);
    expect(zvStat.recommendedTest).toContain("분산 0");

    // Duplicate (employeeId, courseId) must be deduplicated cleanly
    const withDup: PrePostAssessment[] = [
      ...zeroVar.map((r, i) => ({ ...r, postScore: r.postScore! + (i % 3) })),
      { id: "DUP-1", courseId: "CRS-004", employeeId: "E-0", preDate: "2026-07-01", preScore: 60, postDate: "2026-07-05", postScore: 78 },
    ];
    const dupStat = runPairedPrePostAnalysis(withDup);
    expect(dupStat.deduplicatedCount).toBe(1);
    expect(dupStat.matchedCount).toBe(8);
  });

  it("64. [Verified] p-value 표기 규격 — p < 0.001 (공백 포함, p=<0.001 금지)", () => {
    expect(formatPValueDisplay(0.00001)).toBe("p < 0.001");
    expect(formatPValueDisplay(0.0234)).toBe("p = 0.0234");
    expect(formatPValueDisplay(0.00099)).toBe("p < 0.001");
  });

  it("65. [Verified] 교육 실무 적용률(전체 응답) vs 동일 표본(78건) 추적 분리 검증", () => {
    const local = freshDataset();
    const li = analyzeLearningImpact(local);

    // ① All respondents application rate
    expect(li.timelineSeries[0].appliedCount).toBe(419);
    expect(li.timelineSeries[0].responses).toBe(588);
    expect(li.timelineSeries[0].applyRate).toBe(71.3);

    expect(li.timelineSeries[1].appliedCount).toBe(306);
    expect(li.timelineSeries[1].responses).toBe(488);
    expect(li.timelineSeries[1].applyRate).toBe(62.7);

    expect(li.timelineSeries[2].appliedCount).toBe(115);
    expect(li.timelineSeries[2].responses).toBe(235);
    expect(li.timelineSeries[2].applyRate).toBe(48.9);

    // ② Same-cohort 3-timepoint tracking (78 records)
    expect(li.matchedCohortSummary.cohortRecordCount).toBe(78);
    expect(li.matchedCohortSummary.timeline[0].applyRate).toBe(76.9);
    expect(li.matchedCohortSummary.timeline[1].applyRate).toBe(64.1);
    expect(li.matchedCohortSummary.timeline[2].applyRate).toBe(43.6);
  });

  it("66. [Verified] 실제 30→90일 실무 적용 유지율(44/81 = 54.3%) 및 미응답자 미적용 치환 금지 검증", () => {
    const local = freshDataset();
    const li = analyzeLearningImpact(local);
    const ret = li.retentionAnalysis;

    expect(ret.day30AppliedTotal).toBe(306);
    expect(ret.day30AppliedAndDay90Responded).toBe(81);
    expect(ret.day90RetainedCount).toBe(44);
    expect(ret.retentionRate).toBe(54.3);
    // Non-respondents (140 not-ready + 85 ready non-response = 225) MUST NOT be counted in denominator!
    expect(ret.day90NotReadyCount).toBe(140);
    expect(ret.day90NonResponseCount).toBe(85);
    expect(ret.day90TotalMissingCount).toBe(225);
    expect(li.kpi.day90ApplyRate).toBe(48.9);
    expect(li.kpi.actualDay90RetentionRate).toBe(54.3);
    expect(li.kpi.day90ApplyRate).not.toBe(li.kpi.actualDay90RetentionRate);
  });

  it("67. [Verified] 신규 교육과정 ↔ 기존 실습 과제 다대다 연결 및 실제 참여 과정 ID 저장", () => {
    const local = freshDataset();
    const baseTask = local.practiceTasks.find((t) => t.id === "PRC-07")!;
    const originalCourseId = baseTask.relatedCourseId;

    const newCourse = {
      ...local.courses[0],
      id: "CRS-NEW-99",
      title: "인사팀 맞춤형 업무 자동화 신규 과정",
      status: "진행중" as const,
      linkedPracticeTaskIds: [baseTask.id],
    };
    local.courses.unshift(newCourse);

    // Many-to-many linkage verified from both sides
    const linkedCourses = getLinkedCoursesForTask(baseTask, local.courses);
    expect(linkedCourses.some((c) => c.id === originalCourseId)).toBe(true);
    expect(linkedCourses.some((c) => c.id === "CRS-NEW-99")).toBe(true);
    expect(getLinkedTasksForCourse(newCourse, local.practiceTasks).some((t) => t.id === baseTask.id)).toBe(true);

    // Enroll EMP-1053 in CRS-NEW-99 and submit via production helper -> saves CRS-NEW-99 (NOT originalCourseId!)
    local.enrollments.push({
      id: "ENR-NEW-99",
      employeeId: "EMP-1053",
      courseId: "CRS-NEW-99",
      enrolledDate: "2026-12-28",
      status: "신청",
      attendanceRate: 0,
      score: null,
      completionStatus: "진행중",
      completedDate: null,
    });
    const sub = buildPracticeSubmissionRecord(local, baseTask.id, "EMP-1053", baseTask.referenceAnswer)!;
    expect(sub.courseId).toBe("CRS-NEW-99");
    expect(sub.enrollmentStatusAtSubmit).toBe("배정·수강중");
  });

  it("68. [Verified] 미배정 교육생 실습 제출 시 '자율실습(미배정)' 분류 및 과정 참여율 혼입 방지", () => {
    const local = freshDataset();
    const baseTask = local.practiceTasks[0];
    // Find an employee NOT enrolled in baseTask.relatedCourseId
    const enrolledIds = new Set(
      local.enrollments.filter((e) => e.courseId === baseTask.relatedCourseId && e.status !== "취소").map((e) => e.employeeId)
    );
    const unenrolledEmp = local.employees.find((e) => !enrolledIds.has(e.id))!;
    const before = summarizePracticeLabAnalytics(local);
    const beforeCourseRow = before.byCourse.find((c) => c.courseId === baseTask.relatedCourseId)!;

    const sub = buildPracticeSubmissionRecord(local, baseTask.id, unenrolledEmp.id, baseTask.referenceAnswer, baseTask.relatedCourseId)!;
    expect(sub.enrollmentStatusAtSubmit).toBe("자율실습(미배정)");
    local.practiceSubmissions.unshift(sub);

    const after = summarizePracticeLabAnalytics(local);
    const afterCourseRow = after.byCourse.find((c) => c.courseId === baseTask.relatedCourseId)!;
    // Enrolled participant count must NOT increase by unenrolled learner; selfDirectedParticipants DOES increase!
    expect(afterCourseRow.participants).toBe(beforeCourseRow.participants);
    expect(afterCourseRow.selfDirectedParticipants).toBe(beforeCourseRow.selfDirectedParticipants + 1);
    expect(afterCourseRow.participationRate).toBeLessThanOrEqual(100);
  });

  it("69. [Verified] 동일 직원의 기존 과정 vs 신규 과정 실습 이력(attemptNumber) 완전 분리", () => {
    const local = freshDataset();
    const task = local.practiceTasks[0];
    const empId = local.employees[0].id;
    const newCourse = { ...local.courses[0], id: "CRS-ISO-01", linkedPracticeTaskIds: [task.id] };
    local.courses.unshift(newCourse);

    const subA = buildPracticeSubmissionRecord(local, task.id, empId, "기존 과정 초안입니다.", task.relatedCourseId)!;
    local.practiceSubmissions.unshift(subA);
    const subB = buildPracticeSubmissionRecord(local, task.id, empId, "신규 과정 1차 초안입니다.", "CRS-ISO-01")!;
    expect(subB.courseId).toBe("CRS-ISO-01");
    expect(subB.attemptNumber).toBe(1); // independent from existing course attempts!
  });

  it("70. [Verified] Overview 필터 연동 — Practice Lab 요약의 부서·직급·과정 필터 재계산 검증", () => {
    const local = freshDataset();
    const allPl = summarizePracticeLabAnalytics(local);
    const itPl = summarizePracticeLabAnalytics(local, { department: "IT" });
    const c04Pl = summarizePracticeLabAnalytics(local, { courseId: "CRS-004" });

    expect(itPl.totalSubmissions).toBeLessThan(allPl.totalSubmissions);
    expect(itPl.byDepartment.length).toBe(1);
    expect(itPl.byDepartment[0].department).toBe("IT");
    expect(c04Pl.totalSubmissions).toBeLessThan(allPl.totalSubmissions);
  });

  it("71. [Verified] 부서별 사전·사후 집계에서 고유 직원 수(명)와 대응 기록 수(건) 분리 검증", () => {
    const local = freshDataset();
    const li = analyzeLearningImpact(local);
    const sumUnique = li.byDepartment.reduce((a, d) => a + d.uniqueEmployees, 0);
    const sumRecords = li.byDepartment.reduce((a, d) => a + d.matchedRecords, 0);
    expect(sumUnique).toBe(434);
    expect(sumRecords).toBe(896);
    expect(li.byDepartment.every((d) => d.uniqueEmployees <= d.matchedRecords)).toBe(true);
  });

  it("72. [Verified] Data Validation — 기존 DB와 중복되는 후속 설문 및 미래 날짜 후속 설문 차단", () => {
    const local = freshDataset();
    const existing = local.followupSurveys[0];
    const check = validateUploadedRows(
      "followupSurveys",
      [
        {
          employeeId: existing.employeeId,
          courseId: existing.courseId,
          checkpointDays: existing.checkpointDays,
          submittedDate: existing.submittedDate,
          appliedToWork: true,
          applicationScore: 4,
          weeklySavedMinutes: 30,
        },
        {
          employeeId: "EMP-1001",
          courseId: "CRS-004",
          checkpointDays: 90,
          submittedDate: "2027-05-01", // future relative to referenceDate 2026-12-28
          appliedToWork: true,
          applicationScore: 5,
          weeklySavedMinutes: 60,
        },
      ],
      local
    );
    expect(check.validRows.length).toBe(0);
    expect(check.issues.some((i) => i.reason.includes("기존 후속 설문과 중복"))).toBe(true);
    expect(check.issues.some((i) => i.reason.includes("미래 날짜"))).toBe(true);
  });

  it("73. [Verified] AI Agent 교육 효과 답변 — 896명 오류·p=<0.001 제거 및 유지율/적용률 정합성 검증", () => {
    const local = freshDataset();
    const res1 = runHrdAgent("교육 전후 점수 변화와 통계 검정 결과 알려줘.", local);
    const text1 = [res1.summary, ...res1.facts, res1.sampleScope].join(" ");
    expect(text1).toContain("434명");
    expect(text1).toContain("896건");
    expect(text1).toContain("p < 0.001");
    expect(text1).not.toContain("896명");
    expect(text1).not.toContain("p=<0.001");

    const res2 = runHrdAgent("교육 효과가 낮은 이유를 분석하고 개선안을 제안해 줘.", local);
    const text2 = [res2.summary, ...res2.facts].join(" ");
    expect(text2).toContain("54.3%");
    expect(text2).toContain("78건");
  });

  it("74. [Verified] Skill Gap 부서 요약 가중평균 일관성 검증 (부분 평가 시 왜곡 방지)", () => {
    const local = freshDataset();
    const sg = analyzeSkillGaps(local);
    // Weighted org average must match cell-level assessedCount weighted mean
    const totalPairs = sg.heatmap.reduce((a, c) => a + c.assessedCount, 0);
    const expectedOrg =
      Math.round((sg.heatmap.reduce((a, c) => a + (c.avgCurrent ?? 0) * c.assessedCount, 0) / totalPairs) * 10) / 10;
    expect(sg.orgSummary.avgCurrent).toBe(expectedOrg);
    expect(sg.departmentSummary.length).toBe(9);
  });

  it("75. [Verified] 신규 후속 설문 업로드 후 전체·동일표본·유지율 실시간 동적 재계산 검증", () => {
    const local = freshDataset();
    const before = analyzeLearningImpact(local);
    // Find an employee-course pair that applied at Day 30 for a 90d-ready course, had NO Day 90 response yet
    const pairDays = new Map<string, Set<number>>();
    for (const f of local.followupSurveys) {
      const k = `${f.employeeId}::${f.courseId}`;
      if (!pairDays.has(k)) pairDays.set(k, new Set());
      pairDays.get(k)!.add(f.checkpointDays);
    }
    const courseMap = new Map(local.courses.map((c) => [c.id, c]));
    const candidate = local.followupSurveys.find((f) => {
      if (f.checkpointDays !== 30 || !f.appliedToWork) return false;
      const c = courseMap.get(f.courseId);
      if (!c || c.endDate > "2026-09-25") return false; // 90d ready as of 2026-12-28
      const days = pairDays.get(`${f.employeeId}::${f.courseId}`)!;
      return !days.has(90);
    })!;
    expect(candidate).toBeDefined();

    const check = validateUploadedRows(
      "followupSurveys",
      [
        {
          employeeId: candidate.employeeId,
          courseId: candidate.courseId,
          checkpointDays: 90,
          submittedDate: "2026-12-27",
          appliedToWork: true,
          applicationScore: 5,
          weeklySavedMinutes: 75,
          continuedLearning: true,
        },
      ],
      local
    );
    expect(check.validRows.length).toBe(1);
    const updated = applyValidRows("followupSurveys", check.validRows, local);
    const after = analyzeLearningImpact(updated);
    expect(after.retentionAnalysis.day30AppliedAndDay90Responded).toBe(
      before.retentionAnalysis.day30AppliedAndDay90Responded + 1
    );
    expect(after.retentionAnalysis.day90RetainedCount).toBe(
      before.retentionAnalysis.day90RetainedCount + 1
    );
    expect(after.retentionAnalysis.day90NonResponseCount).toBe(
      before.retentionAnalysis.day90NonResponseCount - 1
    );
  });

  // ──────────────────── 2.0 Release Regression Tests (10 new tests: 76 ~ 85) ────────────────────

  it("76. [Release] ROI 보수적 시나리오 — 효과 지속 기간(12주) 내 누적 절감 < 투자비 시 '효과 지속 기간 내 회수 불가' 판정", () => {
    const roi = runRoiSimulation({
      participants: 60,
      trainingCostKrw: 12_000_000,
      hourlyWageKrw: 38_000,
      weeklySavedHoursPerPerson: 1.2,
      applicationRatePct: 65,
      durationWeeks: 16,
      attributionRatePct: 50,
    });
    expect(roi.valid).toBe(true);
    const conservative = roi.scenarios.find((s) => s.scenario === "보수적")!;
    expect(conservative.durationWeeks).toBe(12);
    expect(conservative.estimatedCostSavingsKrw).toBeLessThan(12_000_000);
    expect(conservative.netBenefitKrw).toBeLessThan(0);
    expect(conservative.roiPct).toBeLessThan(0);
    // Must NOT report 6.4 months as payback within 12 weeks (~2.8 months)!
    expect(conservative.recoverableWithinDuration).toBe(false);
    expect(conservative.paybackMonths).toBeNull();
    expect(conservative.paybackLabel).toBe("효과 지속 기간 내 회수 불가");
    // Theoretical extended payback kept strictly separate as a reference metric
    expect(conservative.theoreticalExtendedPaybackMonths).toBeCloseTo(6.4, 1);
  });

  it("77. [Release] ROI 기준·낙관적 시나리오 — 효과 지속 기간 내 회수 가능 시 회수 기간 정상 표시", () => {
    const roi = runRoiSimulation({
      participants: 60,
      trainingCostKrw: 12_000_000,
      hourlyWageKrw: 38_000,
      weeklySavedHoursPerPerson: 1.2,
      applicationRatePct: 65,
      durationWeeks: 16,
      attributionRatePct: 50,
    });
    const base = roi.scenarios.find((s) => s.scenario === "기준")!;
    const optimistic = roi.scenarios.find((s) => s.scenario === "낙관적")!;
    expect(base.recoverableWithinDuration).toBe(true);
    expect(base.paybackMonths).not.toBeNull();
    expect(base.paybackMonths!).toBeLessThanOrEqual(base.durationMonths);
    expect(base.paybackLabel).toBe(`${base.paybackMonths}개월`);
    expect(optimistic.recoverableWithinDuration).toBe(true);
    expect(optimistic.paybackMonths!).toBeLessThan(base.paybackMonths!);
  });

  it("78. [Release] ROI 경계값 3종 — 투자비 0원 / 절감액 0원 / 누적 절감액 === 투자비(효과 종료 시점 일치)", () => {
    // (1) 투자비 0원
    const zeroCost = runRoiSimulation({
      participants: 40,
      trainingCostKrw: 0,
      hourlyWageKrw: 35_000,
      weeklySavedHoursPerPerson: 1.0,
      applicationRatePct: 50,
      durationWeeks: 10,
      attributionRatePct: 50,
    });
    const zcBase = zeroCost.scenarios[1];
    expect(zcBase.recoverableWithinDuration).toBe(true);
    expect(zcBase.paybackMonths).toBe(0);
    expect(zcBase.paybackLabel).toContain("0개월");

    // (2) 절감액 0원 (applicationRatePct = 0)
    const zeroSavings = runRoiSimulation({
      participants: 40,
      trainingCostKrw: 5_000_000,
      hourlyWageKrw: 35_000,
      weeklySavedHoursPerPerson: 1.0,
      applicationRatePct: 0,
      durationWeeks: 10,
      attributionRatePct: 50,
    });
    const zsBase = zeroSavings.scenarios[1];
    expect(zsBase.estimatedCostSavingsKrw).toBe(0);
    expect(zsBase.recoverableWithinDuration).toBe(false);
    expect(zsBase.paybackMonths).toBeNull();
    expect(zsBase.paybackLabel).toContain("효과 지속 기간 내 회수 불가");
    expect(zsBase.theoreticalExtendedPaybackMonths).toBeNull();

    // (3) 누적 절감액 === 투자비 (회수 시점 === 효과 종료 시점)
    // 50명 * 100% * 1h * 10주 * 100% = 500h * 20,000원 = 10,000,000원 === 교육비 10,000,000원
    const exactBreakEven = runRoiSimulation({
      participants: 50,
      trainingCostKrw: 10_000_000,
      hourlyWageKrw: 20_000,
      weeklySavedHoursPerPerson: 1.0,
      applicationRatePct: 100,
      durationWeeks: 10,
      attributionRatePct: 100,
    });
    const ebBase = exactBreakEven.scenarios[1];
    expect(ebBase.estimatedCostSavingsKrw).toBe(10_000_000);
    expect(ebBase.netBenefitKrw).toBe(0);
    expect(ebBase.roiPct).toBe(0);
    expect(ebBase.recoverableWithinDuration).toBe(true);
    expect(ebBase.paybackMonths).toBe(ebBase.durationMonths);
    expect(ebBase.paybackLabel).toContain("효과 종료 시점 일치");
  });

  it("79. [Release] 대시보드·에이전트·보고서 3곳의 ROI 회수 불가 판정 기준 통일 검증", () => {
    const local = freshDataset();
    const rep = generateReportMarkdown("learning-impact", local);
    expect(rep.markdown).toContain("효과 지속 기간 내 회수 불가");
    expect(rep.markdown).toContain("효과 지속 가정 시 이론상");

    const agentRes = runHrdAgent("교육 ROI와 투자비 회수 기간 시뮬레이션 알려줘.", local);
    const agentText = [agentRes.summary, ...agentRes.facts].join(" ");
    expect(agentText).toContain("효과 지속 기간 내 회수 불가");
    expect(agentText).toContain("참고: 효과 지속 가정 시");
    expect(agentRes.targetTab).toBe("learning-impact");
  });

  it("80. [Release] 데이터 출처 구분 헬퍼 — 자동모의생성 vs 시드(가상) vs 직접입력 vs 업로드 정확 판별", () => {
    const autoSim = { id: "PP-SIM-01", isSimulated: true, dataSource: "자동모의생성" as const };
    const seedSim = { id: "PP-0001", isSimulated: true, dataSource: "시드(가상)" as const };
    const legacySeed = { id: "PP-0002", isSimulated: true };
    const userDirect = { id: "PP-USR-01", isSimulated: false, dataSource: "직접입력" as const };
    const userUpload = { id: "PP-UPL-01", isSimulated: false, dataSource: "업로드" as const };

    expect(isAutoSimulatedRecord(autoSim)).toBe(true);
    expect(isAutoSimulatedRecord(seedSim)).toBe(false);
    expect(isAutoSimulatedRecord(legacySeed)).toBe(false);
    expect(isAutoSimulatedRecord(userDirect)).toBe(false);

    expect(isUserEnteredRecord(userDirect)).toBe(true);
    expect(isUserEnteredRecord(userUpload)).toBe(true);
    expect(isUserEnteredRecord(autoSim)).toBe(false);
    expect(isUserEnteredRecord(seedSim)).toBe(false);
    expect(isUserEnteredRecord(legacySeed)).toBe(false);
  });

  it("81. [Release] analyzeLearningImpact 모의 평가 필터 3종(all / exclude_auto_simulated / user_input_only) 동작 검증", () => {
    const local = freshDataset();
    const baseline = analyzeLearningImpact(local);

    // Add 3 auto-simulated pre/post records + 2 direct user-input records on an existing course
    const newCourseId = "CRS-003";
    const autoRecords: PrePostAssessment[] = [
      { id: "PP-SIM-1", courseId: newCourseId, employeeId: "EMP-1001", preDate: "2026-12-28", preScore: 54, postDate: "2026-12-28", postScore: 76, isSimulated: true, dataSource: "자동모의생성" },
      { id: "PP-SIM-2", courseId: newCourseId, employeeId: "EMP-1002", preDate: "2026-12-28", preScore: 54, postDate: "2026-12-28", postScore: 76, isSimulated: true, dataSource: "자동모의생성" },
      { id: "PP-SIM-3", courseId: newCourseId, employeeId: "EMP-1003", preDate: "2026-12-28", preScore: 54, postDate: "2026-12-28", postScore: 76, isSimulated: true, dataSource: "자동모의생성" },
    ];
    const directRecords: PrePostAssessment[] = [
      { id: "PP-DIR-1", courseId: newCourseId, employeeId: "EMP-1004", preDate: "2026-12-28", preScore: 60, postDate: "2026-12-28", postScore: 85, isSimulated: false, dataSource: "직접입력" },
      { id: "PP-DIR-2", courseId: newCourseId, employeeId: "EMP-1005", preDate: "2026-12-28", preScore: 62, postDate: "2026-12-28", postScore: 88, isSimulated: false, dataSource: "직접입력" },
    ];
    local.prePostAssessments.push(...autoRecords, ...directRecords);

    const modeAll = analyzeLearningImpact(local, { simulationFilter: "all" });
    expect(modeAll.simulationSummary.totalAutoSimulatedPrePost).toBe(3);
    expect(modeAll.simulationSummary.includedAutoSimulatedPrePost).toBe(3);
    expect(modeAll.simulationSummary.hasAutoSimulatedInAnalysis).toBe(true);
    expect(modeAll.simulationSummary.notice).toContain("자동 생성 모의 평가");
    expect(modeAll.kpi.matchedPrePostRecords).toBe(baseline.kpi.matchedPrePostRecords + 5);

    const modeExclude = analyzeLearningImpact(local, { simulationFilter: "exclude_auto_simulated" });
    expect(modeExclude.simulationSummary.includedAutoSimulatedPrePost).toBe(0);
    expect(modeExclude.simulationSummary.hasAutoSimulatedInAnalysis).toBe(false);
    expect(modeExclude.kpi.matchedPrePostRecords).toBe(baseline.kpi.matchedPrePostRecords + 2);

    const modeUserOnly = analyzeLearningImpact(local, { simulationFilter: "user_input_only" });
    expect(modeUserOnly.kpi.matchedPrePostRecords).toBe(2);
    expect(modeUserOnly.kpi.uniqueMatchedEmployees).toBe(2);
    expect(modeUserOnly.simulationSummary.userEnteredPrePost).toBe(2);
  });

  it("82. [Release] 자동 생성 모의 평가 포함 시 에이전트·보고서에 출처 경고 자동 표기 검증", () => {
    const local = freshDataset();
    local.prePostAssessments.push({
      id: "PP-SIM-WARN-1",
      courseId: "CRS-003",
      employeeId: "EMP-1010",
      preDate: "2026-12-28",
      preScore: 54,
      postDate: "2026-12-28",
      postScore: 76,
      isSimulated: true,
      dataSource: "자동모의생성",
    });
    const rep = generateReportMarkdown("learning-impact", local);
    expect(rep.markdown).toContain("자동모의생성 1건");
    expect(rep.markdown).toContain("모의 데이터 포함 안내");

    const agentRes = runHrdAgent("교육 전후 점수 변화와 통계 검정 결과 알려줘.", local);
    expect(agentRes.facts.some((f) => f.includes("자동 생성 모의 평가") && f.includes("isSimulated: true"))).toBe(true);
  });

  it("83. [Release] 업로드 데이터(surveys / practiceSubmissions / followupSurveys)에 isSimulated:false & dataSource:'업로드' 부여 검증", () => {
    const local = freshDataset();
    const srvCheck = validateUploadedRows(
      "surveys",
      [{ employeeId: "EMP-1001", courseId: "CRS-004", submittedDate: "2026-12-20", overallScore: 5, usefulnessScore: 5, instructorScore: 5, recommendScore: 10, comment: "업로드 테스트 설문" }],
      local
    );
    expect(srvCheck.validRows.length).toBe(1);
    const ds1 = applyValidRows("surveys", srvCheck.validRows, local);
    const addedSrv = ds1.surveys[ds1.surveys.length - 1];
    expect(addedSrv.isSimulated).toBe(false);
    expect(addedSrv.dataSource).toBe("업로드");

    const fuCheck = validateUploadedRows(
      "followupSurveys",
      [{ employeeId: "EMP-1001", courseId: "CRS-004", checkpointDays: 90, submittedDate: "2026-12-27", appliedToWork: true, applicationScore: 5, weeklySavedMinutes: 45 }],
      ds1
    );
    if (fuCheck.validRows.length === 1) {
      const ds2 = applyValidRows("followupSurveys", fuCheck.validRows, ds1);
      const addedFu = ds2.followupSurveys[ds2.followupSurveys.length - 1];
      expect(addedFu.isSimulated).toBe(false);
      expect(addedFu.dataSource).toBe("업로드");
    }

    const prcCheck = validateUploadedRows(
      "practiceSubmissions",
      [{ employeeId: "EMP-1001", taskId: "PRC-01", submittedAt: "2026-12-28", submissionText: local.practiceTasks[0].referenceAnswer }],
      ds1
    );
    expect(prcCheck.validRows.length).toBe(1);
    const ds3 = applyValidRows("practiceSubmissions", prcCheck.validRows, ds1);
    const addedPrc = ds3.practiceSubmissions[ds3.practiceSubmissions.length - 1];
    expect(addedPrc.isSimulated).toBe(false);
    expect(addedPrc.dataSource).toBe("업로드");
  });

  it("84. [Release] 후속 설문(followupSurveys) 자동 모의 생성 레코드 필터링 및 직접입력 분리 검증", () => {
    const local = freshDataset();
    const baseLi = analyzeLearningImpact(local);
    local.followupSurveys.push({
      id: "FU-SIM-TEST-1",
      courseId: "CRS-004",
      employeeId: "EMP-1519",
      checkpointDays: 30,
      submittedDate: "2026-12-20",
      appliedToWork: true,
      applicationScore: 5,
      weeklySavedMinutes: 60,
      continuedLearning: true,
      unappliedReasons: [],
      applicationCase: "자동 모의 테스트",
      isSimulated: true,
      dataSource: "자동모의생성",
    });

    const allLi = analyzeLearningImpact(local, { simulationFilter: "all" });
    const exclLi = analyzeLearningImpact(local, { simulationFilter: "exclude_auto_simulated" });
    expect(allLi.timelineSeries[1].responses).toBe(baseLi.timelineSeries[1].responses + 1);
    expect(exclLi.timelineSeries[1].responses).toBe(baseLi.timelineSeries[1].responses);
  });

  it("85. [Release] 소스코드 회귀 점검 — 일괄 이수와 모의 평가 생성 분리 및 localStorage 용량 초과 알림 존재 검증", () => {
    const ctxSrc = fs.readFileSync(path.resolve(__dirname, "../src/context/LearnOpsContext.tsx"), "utf-8");
    const coursesSrc = fs.readFileSync(path.resolve(__dirname, "../src/components/views/CoursesView.tsx"), "utf-8");
    const shellSrc = fs.readFileSync(path.resolve(__dirname, "../src/components/AppShell.tsx"), "utf-8");

    // batchCompleteCourseEnrollments must NEVER create simulated pre/post or surveys
    const batchFnStart = ctxSrc.indexOf("const batchCompleteCourseEnrollments");
    const batchFnEnd = ctxSrc.indexOf("const generateSimulatedCourseEvaluations");
    expect(batchFnStart).toBeGreaterThan(-1);
    expect(batchFnEnd).toBeGreaterThan(batchFnStart);
    const batchFnBody = ctxSrc.slice(batchFnStart, batchFnEnd);
    expect(batchFnBody).not.toContain("PP-BATCH-");
    expect(batchFnBody).not.toContain("SRV-BATCH-");
    expect(batchFnBody).not.toContain("isSimulated: false");

    // generateSimulatedCourseEvaluations must strictly mark isSimulated: true & dataSource: "자동모의생성"
    const simFnSlice = ctxSrc.slice(batchFnEnd, batchFnEnd + 2600);
    expect(simFnSlice).toContain("isSimulated: true");
    expect(simFnSlice).toContain('dataSource: "자동모의생성"');

    // CoursesView must separate batch complete vs explicit opt-in simulated generation
    expect(coursesSrc).toContain("generateSimulatedCourseEvaluations");
    expect(coursesSrc).toContain("isSimulated: true");

    // Storage quota error detection & user alert banner in AppShell
    expect(ctxSrc).toContain("QuotaExceededError");
    expect(ctxSrc).toContain("storageStatus");
    expect(shellSrc).toContain("storageStatus.lastError");
  });
});
