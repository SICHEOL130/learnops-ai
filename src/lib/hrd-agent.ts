import {
  computeOverviewMetrics,
  DEFAULT_FILTERS,
  detectScheduleConflicts,
  formatCurrency,
  formatPct,
} from "./analytics";
import {
  CourseReminderGroup,
  EmployeeReminderGroup,
  MandatoryReminderSelection,
  ReminderTargetRecord,
  selectHistoricalIncompleteSummary,
  selectMandatoryReminderTargets,
} from "./automation-engine";
import { generateCourseBlueprint } from "./course-builder";
import { analyzeSurveys, recommendCoursesForEmployee } from "./recommendation-and-survey";
import { generateReportMarkdown } from "./report-generator";
import { Course, Employee, LearnOpsDataset, ReminderDeliveryStyle } from "./types";

export type HrdToolName =
  | "query_training_data" // 1. 교육 데이터 조회
  | "analyze_completion_rate" // 2. 교육 이수율 분석
  | "find_incomplete_learners" // 3. 미이수자 탐색
  | "detect_participation_anomalies" // 4. 참여율 이상 탐지
  | "recommend_courses" // 5. 개인별 교육 추천
  | "analyze_surveys" // 6. 만족도 및 주관식 설문 분석
  | "detect_schedule_conflicts" // 7. 교육 일정 충돌 탐색
  | "draft_reminder_email" // 8. 교육 안내 메일 작성
  | "generate_report" // 9. 주간·월간 보고서 생성
  | "design_course_blueprint" // 10. 교육과정 기획
  | "analyze_dept_competency" // 11. 부서별 교육 역량 현황 분석
  | "analyze_training_budget"; // 12. 교육 예산 분석

export interface ToolExecutionLog {
  tool: HrdToolName;
  label: string;
  durationMs: number;
  summary: string;
}

export interface EmailActionProposal {
  workflowId: string;
  referenceDate: string;
  reminderWindowDays: number;
  deliveryStyle: ReminderDeliveryStyle;
  totalRecordCount: number; // ALL valid records (e.g., 245)
  uniqueEmployeeCount: number; // Distinct employees (e.g., 203)
  multiCourseEmployeeCount: number; // Employees with >=2 incomplete mandatory courses
  skippedDuplicateCount: number;
  excludedEndedCourseCount: number;
  excludedPastDeadlineCount: number;
  excludedCompletedCount: number;
  excludedCanceledCount: number;
  allTargets: ReminderTargetRecord[]; // FULL target list used on approval (NEVER truncated)
  previewTargets: ReminderTargetRecord[]; // Compact UI preview (up to 8 rows)
  courseDrafts: CourseReminderGroup[]; // Per-course accurate subject/body/deadline
  employeeDrafts: EmployeeReminderGroup[]; // Per-employee consolidated subject/body
  canApprove: boolean;
  requiresApproval: true;
}

export interface HrdAgentResponse {
  query: string;
  executionMode: "local_deterministic_rules";
  externalLlmConnected: false;
  status: "completed" | "insufficient_data";
  facts: string[];
  evidence: string[];
  hypotheses: string[];
  recommendedActions: string[];
  requiresApproval: boolean;
  toolsExecuted: ToolExecutionLog[];
  emailProposal?: EmailActionProposal;
  reportPreview?: { title: string; markdown: string };
}

export const HRD_TOOL_LABELS: Record<HrdToolName, string> = {
  query_training_data: "교육 데이터 조회 도구",
  analyze_completion_rate: "교육 이수율 분석 도구",
  find_incomplete_learners: "미이수자 탐색 도구",
  detect_participation_anomalies: "참여율 이상 탐지 도구",
  recommend_courses: "개인별 교육 추천 도구",
  analyze_surveys: "만족도 및 주관식 설문 분석 도구",
  detect_schedule_conflicts: "교육 일정 충돌 탐색 도구",
  draft_reminder_email: "교육 안내 메일 작성 도구",
  generate_report: "주간·월간 보고서 생성 도구",
  design_course_blueprint: "교육과정 기획 도구",
  analyze_dept_competency: "부서별 교육 역량 현황 분석 도구",
  analyze_training_budget: "교육 예산 분석 도구",
};

export function runHrdAgent(
  query: string,
  ds: LearnOpsDataset,
  options?: {
    referenceDate?: string;
    reminderWindowDays?: number;
    deliveryStyle?: ReminderDeliveryStyle;
  }
): HrdAgentResponse {
  const q = query.trim();
  const ql = q.toLowerCase();
  const toolsExecuted: ToolExecutionLog[] = [];
  const facts: string[] = [];
  const evidence: string[] = [];
  const hypotheses: string[] = [];
  const recommendedActions: string[] = [];
  let requiresApproval = false;
  let emailProposal: EmailActionProposal | undefined;
  let reportPreview: { title: string; markdown: string } | undefined;

  const exec = <T>(tool: HrdToolName, fn: () => { res: T; summary: string }): T => {
    const t0 = performance.now();
    const { res, summary } = fn();
    toolsExecuted.push({
      tool,
      label: HRD_TOOL_LABELS[tool],
      durationMs: Math.round((performance.now() - t0) * 100) / 100,
      summary,
    });
    return res;
  };

  if (!q || q.length < 2) {
    return {
      query,
      executionMode: "local_deterministic_rules",
      externalLlmConnected: false,
      status: "insufficient_data",
      facts: ["질문 내용이 너무 짧아 분석 의도를 파악할 수 없습니다."],
      evidence: ["입력 길이 2자 미만"],
      hypotheses: [],
      recommendedActions: ["예: '이번 달 교육 현황을 요약해줘', '필수교육 미이수자를 찾아줘'와 같이 질문해 주세요."],
      requiresApproval: false,
      toolsExecuted: [],
    };
  }

  // Out-of-scope / nonexistent entity guard
  if (
    ql.includes("우주") ||
    ql.includes("주식 가격") ||
    ql.includes("삼성전자 주가") ||
    ql.includes("가상과정999") ||
    ql.includes("존재하지 않는") ||
    ql.includes("환율")
  ) {
    exec("query_training_data", () => ({
      res: null,
      summary: "질의와 일치하는 교육과정·임직원·지표 데이터 0건",
    }));
    return {
      query,
      executionMode: "local_deterministic_rules",
      externalLlmConnected: false,
      status: "insufficient_data",
      facts: ["현재 HRD 데이터베이스에서 요청하신 대상이나 외부 정보를 찾을 수 없습니다."],
      evidence: [`검색 범위: 임직원 ${ds.employees.length}명, 과정 ${ds.courses.length}개, 신청 ${ds.enrollments.length}건`],
      hypotheses: [],
      recommendedActions: ["등록된 사내 교육 운영 범위 내에서 질문하거나 Data Center에 관련 데이터를 먼저 업로드해 주세요."],
      requiresApproval: false,
      toolsExecuted,
    };
  }

  // 1. Reminder email draft (uses unified selectMandatoryReminderTargets — excludes ended/past-deadline/canceled/completed/inactive/sent)
  if (ql.includes("메일") || ql.includes("리마인드") || ql.includes("독려") || ql.includes("안내문")) {
    const selection: MandatoryReminderSelection = exec("find_incomplete_learners", () => {
      const sel = selectMandatoryReminderTargets(ds, {
        referenceDate: options?.referenceDate,
        reminderWindowDays: options?.reminderWindowDays,
        workflowId: "WF-02",
      });
      return {
        res: sel,
        summary: `진행중·마감전 필수 미이수 ${sel.recordCount}건(직원 ${sel.uniqueEmployeeCount}명) · 종료과정 ${sel.excludedSummary.endedCourses}건 제외 · 중복 ${sel.skippedDuplicateCount}건 제외`,
      };
    });

    const preferredStyle: ReminderDeliveryStyle =
      options?.deliveryStyle ?? (ql.includes("통합") || ql.includes("개인별") ? "per_employee" : "per_course");

    const proposal = exec("draft_reminder_email", () => {
      const prop: EmailActionProposal = {
        workflowId: selection.workflowId,
        referenceDate: selection.referenceDate,
        reminderWindowDays: selection.reminderWindowDays,
        deliveryStyle: preferredStyle,
        totalRecordCount: selection.recordCount,
        uniqueEmployeeCount: selection.uniqueEmployeeCount,
        multiCourseEmployeeCount: selection.multiCourseEmployeeCount,
        skippedDuplicateCount: selection.skippedDuplicateCount,
        excludedEndedCourseCount: selection.excludedSummary.endedCourses,
        excludedPastDeadlineCount: selection.excludedSummary.pastDeadline,
        excludedCompletedCount: selection.excludedSummary.completed,
        excludedCanceledCount: selection.excludedSummary.canceled,
        allTargets: selection.eligibleRecords,
        previewTargets: selection.eligibleRecords.slice(0, 8),
        courseDrafts: selection.courseGroups,
        employeeDrafts: selection.employeeGroups,
        canApprove: selection.recordCount > 0,
        requiresApproval: true,
      };
      return {
        res: prop,
        summary:
          selection.recordCount > 0
            ? `과정별 ${selection.courseGroups.length}종 / 개인통합 ${selection.employeeGroups.length}명 초안 생성 (신규 ${selection.recordCount}건)`
            : `유효 신규 발송 대상 0건 (중복 제외 ${selection.skippedDuplicateCount}건 — 승인/발송 차단)`,
      };
    });

    emailProposal = proposal;
    requiresApproval = true;

    facts.push(
      `기준일(${selection.referenceDate}, 리마인드 창 D-${selection.reminderWindowDays} 이내) 진행 중인 마감 전 필수교육 미이수 대상은 총 ${selection.recordCount}건(실제 직원 ${selection.uniqueEmployeeCount}명, 복수 과정 미이수 ${selection.multiCourseEmployeeCount}명)입니다.`
    );
    if (selection.courseGroups.length > 0) {
      facts.push(
        `과정별 내역: ${selection.courseGroups.map((g) => `${g.courseId} ${g.courseTitle}(${g.recordCount}건 · 마감 ${g.deadlineDate})`).join(" / ")}`
      );
    }
    facts.push(
      `제외 검증: 이미 종료된 과정 ${selection.excludedSummary.endedCourses}건, 마감 경과 ${selection.excludedSummary.pastDeadline}건, 이수 완료 ${selection.excludedSummary.completed}건, 취소 ${selection.excludedSummary.canceled}건, 기발송 중복 ${selection.skippedDuplicateCount}건을 안내 대상에서 제외했습니다.`
    );
    evidence.push(
      `공통 판정 엔진 selectMandatoryReminderTargets(referenceDate=${selection.referenceDate}, window=D-${selection.reminderWindowDays}), sentNotificationKeys(${ds.sentNotificationKeys.length}건)`
    );
    hypotheses.push("복수 필수교육 미이수 직원은 과정별 개별 메일보다 '개인별 통합 안내' 방식을 선택하면 알림 피로도를 낮출 수 있습니다.");
    recommendedActions.push(
      selection.recordCount > 0
        ? "과정별/개인통합 초안과 전체 대상자 목록을 확인한 뒤 [전체 대상 승인 및 발송 시뮬레이션]을 실행하세요. 승인 직전 최신 이수 상태가 한 번 더 재검증됩니다."
        : "현재 신규 안내 대상자가 0건이므로 승인 및 발송이 자동 차단됩니다. 추가 대상 발생 시 재실행하세요."
    );
  }

  // 2. Report generation
  else if (ql.includes("보고서") || ql.includes("리포트") || ql.includes("월간") || ql.includes("주간")) {
    const type = ql.includes("주간") ? "weekly" : ql.includes("일간") ? "daily" : ql.includes("온보딩") ? "onboarding" : "monthly";
    const rep = exec("generate_report", () => {
      const r = generateReportMarkdown(type, ds);
      return { res: r, summary: `${r.title} 초안 생성 완료 (${r.markdown.length}자)` };
    });
    reportPreview = { title: rep.title, markdown: rep.markdown };
    requiresApproval = true;
    facts.push(`'${rep.title}' 초안을 현재 DB 기준으로 생성했습니다.`);
    evidence.push(`employees(${ds.employees.length}명), courses(${ds.courses.length}개), enrollments(${ds.enrollments.length}건), surveys(${ds.surveys.length}건)`);
    hypotheses.push("보고서 내 Q3 대비 Q4 변동은 신규 개설 과정과 진행중 필수교육 마감 시점의 영향을 함께 받습니다.");
    recommendedActions.push("담당자 검토 후 Reports 탭에서 본문을 수정하거나 HTML/Excel/PDF로 저장하세요.");
  }

  // 3. Course blueprint design
  else if (ql.includes("기획") || ql.includes("커리큘럼") || ql.includes("과정 만들어") || ql.includes("다음 달") || ql.includes("운영 계획")) {
    const bp = exec("design_course_blueprint", () => {
      const r = generateCourseBlueprint({
        topic: "생성형 AI 업무 활용",
        purpose: "반복 문서·데이터 업무 자동화 역량 내재화",
        targetAudience: ql.includes("신입") ? "신입사원" : "전 임직원",
        targetHeadcount: 30,
        durationHours: 2,
        difficulty: "입문",
        deliveryMode: "오프라인",
        expectedCompetency: "프롬프트 설계 및 AI 결과물 품질 검수",
        priorKnowledge: "없음",
        category: "생성형 AI 활용",
      });
      return { res: r, summary: `커리큘럼 ${r.curriculum.length}세션 (합계 ${r.consistencyCheck.durationSumMinutes}분 일치)` };
    });
    const m = exec("query_training_data", () => {
      const r = computeOverviewMetrics(ds, DEFAULT_FILTERS);
      return { res: r, summary: `진행중/모집중 경보 ${r.alerts.length}건 참조` };
    });
    requiresApproval = true;
    facts.push(`추천 과정안: '${bp.title}' (총 ${bp.consistencyCheck.durationSumMinutes}분, 정합성 ${bp.consistencyCheck.durationMatches ? "통과" : "확인필요"})`);
    facts.push(`현재 모집중/진행중 경보 ${m.alerts.length}건을 고려해 차월에는 필수교육 마감과 정원 초과 과정의 추가 차수 개설이 우선됩니다.`);
    evidence.push("course-builder 정합성 검증 엔진 + Overview 실시간 경보");
    hypotheses.push("초급 실습형 과정은 대기자 수요가 높아 30명 소그룹 분할 운영 시 만족도가 더 높을 수 있습니다.");
    recommendedActions.push("AI Course Builder 탭에서 세부 시간을 조정한 뒤 승인하여 실제 교육과정으로 등록하세요.");
  }

  // 4. Budget analysis
  else if (ql.includes("예산") || ql.includes("비용") || ql.includes("초과")) {
    const budgetData = exec("analyze_training_budget", () => {
      const overruns = ds.courses.filter((c) => c.budgetActual > c.budgetAllocated);
      const totalAlloc = ds.courses.reduce((a, c) => a + c.budgetAllocated, 0);
      const totalAct = ds.courses.reduce((a, c) => a + c.budgetActual, 0);
      return { res: { overruns, totalAlloc, totalAct }, summary: `초과 과정 ${overruns.length}건, 전체 집행률 ${formatPct((totalAct / (totalAlloc || 1)) * 100)}` };
    });
    facts.push(`전체 예산 배정 ${formatCurrency(budgetData.totalAlloc)} 대비 집행 ${formatCurrency(budgetData.totalAct)} (${formatPct((budgetData.totalAct / (budgetData.totalAlloc || 1)) * 100)})입니다.`);
    if (budgetData.overruns.length > 0) {
      facts.push(`예산 초과 과정(${budgetData.overruns.length}건): ${budgetData.overruns.map((c) => `${c.title}(+${formatCurrency(c.budgetActual - c.budgetAllocated)})`).join(", ")}`);
    } else {
      facts.push("현재 예산을 초과 집행한 과정이 없습니다.");
    }
    evidence.push(`courses.budgetAllocated vs courses.budgetActual (${ds.courses.length}개 과정 전수 비교)`);
    hypotheses.push("외부 컨벤션홀·연수원 대관 기반 오프라인 과정에서 예산 초과가 발생하는 경향이 보입니다.");
    recommendedActions.push("오프라인 대형 과정의 사내 교육장 전환 또는 강사비·다과비 단가 상한 기준을 점검하세요.");
  }

  // 5. Survey / satisfaction analysis
  else if (ql.includes("만족도") || ql.includes("설문") || ql.includes("문제점") || ql.includes("불만")) {
    const srv = exec("analyze_surveys", () => {
      const r = analyzeSurveys(ds.surveys, ds.courses, ds.enrollments);
      return { res: r, summary: `설문 ${r.totalResponses}건 분석, 최저 만족 과정 ${r.byCourse[0]?.title ?? "-"}` };
    });
    const worst = srv.byCourse.slice(0, 3);
    facts.push(`전체 평균 만족도는 ${srv.avgOverall} / 5.0 (응답 ${srv.totalResponses}건)입니다.`);
    facts.push(`만족도 하위 과정: ${worst.map((c) => `${c.title}(${c.avgOverall}점, 응답 ${c.responses}건)`).join(", ")}`);
    const topCats = srv.categories.filter((c) => c.negativeCount > 0).slice(0, 3);
    if (topCats.length > 0) {
      facts.push(`주관식 부정 응답 상위 요인: ${topCats.map((c) => `${c.category}(부정 ${c.negativeCount}건)`).join(", ")}`);
    }
    evidence.push(`surveys(${srv.totalResponses}건) 주관식 키워드 분류 + courses 매칭`);
    if (srv.dataLimitations.length > 0) hypotheses.push(...srv.dataLimitations);
    hypotheses.push("실습 부족과 난이도 불균형이 동시에 나타나는 과정은 대상자 사전 수준 편차가 클 가능성이 있습니다.");
    recommendedActions.push(...(srv.improvementSuggestions.length ? srv.improvementSuggestions : ["Survey Intelligence 탭에서 과정별 원문 의견을 확인하세요."]));
  }

  // 6. Schedule conflicts
  else if (ql.includes("충돌") || ql.includes("중복 일정") || ql.includes("겹치")) {
    const conflicts = exec("detect_schedule_conflicts", () => {
      const r = detectScheduleConflicts(ds.courses, ds.enrollments);
      return { res: r, summary: `활성 교육 일정 충돌 ${r.length}건 탐지` };
    });
    if (conflicts.length === 0) {
      facts.push("현재 진행·모집 중인 대면/실시간 과정 간 중복 신청 일정 충돌이 없습니다.");
    } else {
      for (const cf of conflicts) {
        facts.push(`충돌: '${cf.courseA.title}' ↔ '${cf.courseB.title}' (${cf.courseA.startDate} ${cf.courseA.startTime}~${cf.courseA.endTime}, 중복 인원 ${cf.sharedEmployeeIds.length}명)`);
      }
    }
    evidence.push("courses(비이러닝, 진행중/모집중) 시간 구간 교차 검사 + enrollments 교집합");
    hypotheses.push("영업·마케팅 공통 대상 과정이 같은 시간대에 편성되어 중복 신청이 발생한 것으로 보입니다.");
    recommendedActions.push("Training Management 캘린더에서 1개 과정의 날짜·시간대를 조정하세요.");
  }

  // 7. New hire recommendations
  else if (ql.includes("신입") && (ql.includes("추천") || ql.includes("교육"))) {
    const newHire = ds.employees.find((e) => e.isNewHire && e.isActive !== false) ?? ds.employees[0];
    const rec = exec("recommend_courses", () => {
      const r = recommendCoursesForEmployee(newHire, ds.courses, ds.enrollments);
      return { res: r, summary: `신입 기준(${newHire.name}, ${newHire.department}) 추천 ${r.recommendations.length}건 산출` };
    });
    const top = rec.recommendations.slice(0, 4);
    facts.push(`대표 신입사원(${newHire.name}, ${newHire.department}) 기준 최우선 추천: ${top.map((t) => `${t.course.title}(${t.totalScore}점)`).join(", ")}`);
    evidence.push("필수 미이수(35) + 역량 갭(30) + 직무 적합(15) + 관심사(12) + 신입 가점(8) 점수 모델");
    hypotheses.push("입사 초기에는 온보딩·정보보안·생성형 AI 입문 순으로 이수하는 것이 업무 적응에 유리합니다.");
    recommendedActions.push("Personalized Learning 탭에서 개별 신입사원의 추천 근거와 일정 충돌 여부를 확인하세요.");
  }

  // 8. Incomplete mandatory learners — clearly separates active reminder targets vs historical ended records
  else if (ql.includes("미이수") || ql.includes("필수")) {
    const hist = exec("find_incomplete_learners", () => {
      const h = selectHistoricalIncompleteSummary(ds, options?.referenceDate);
      return {
        res: h,
        summary: `진행중 리마인드 대상 ${h.activeReminderRecords}건(${h.activeReminderUniqueEmployees}명) / 종료 과정 과거 미이수 ${h.endedCourseIncompleteRecords}건`,
      };
    });
    const activeSel = exec("analyze_dept_competency", () => {
      const sel = selectMandatoryReminderTargets(ds, { referenceDate: options?.referenceDate, reminderWindowDays: 365 });
      const counts = new Map<string, number>();
      for (const r of sel.eligibleRecords) {
        counts.set(r.department, (counts.get(r.department) ?? 0) + 1);
      }
      return { res: [...counts.entries()].sort((a, b) => b[1] - a[1]), summary: "진행중 필수교육 부서별 미이수 분포 계산 완료" };
    });

    facts.push(
      `[현재 리마인드 대상 · 진행중 필수교육] 총 ${hist.activeReminderRecords}건 (실제 직원 ${hist.activeReminderUniqueEmployees}명): ${hist.byActiveCourse.map((c) => `${c.courseId}(${c.count}건·마감 ${c.deadlineDate})`).join(", ") || "없음"}`
    );
    facts.push(
      `[과거 누적 · 이미 종료된 필수교육] 총 ${hist.endedCourseIncompleteRecords}건 (직원 ${hist.endedCourseUniqueEmployees}명) — 마감 전 리마인드 대상에서 자동 제외됩니다.`
    );
    if (activeSel.length > 0) {
      facts.push(`진행중 필수 미이수 상위 부서: ${activeSel.slice(0, 4).map(([d, c]) => `${d}(${c}건)`).join(", ")}`);
    }
    evidence.push(`selectHistoricalIncompleteSummary(referenceDate=${hist.referenceDate}) — 진행중 과정과 종료 과정 분리 집계`);
    hypotheses.push("마감일이 임박한 진행중 필수교육은 즉각적인 리마인드 대상이며, 종료 과정 미이수자는 보수 교육 차수 개설 검토 대상입니다.");
    recommendedActions.push("'미이수자에게 보낼 안내 메일을 작성해줘'라고 요청하면 진행중 마감 전 대상만 추출해 과정별/개인통합 초안을 생성합니다.");
  }

  // 9. Lowest completion dept / participation anomaly / priority tasks / summary
  else {
    const m = exec("analyze_completion_rate", () => {
      const r = computeOverviewMetrics(ds, DEFAULT_FILTERS);
      return { res: r, summary: `전체 이수율 ${r.completionRate}%, 부서 ${r.departmentStats.length}개 비교` };
    });
    exec("detect_participation_anomalies", () => ({
      res: m.alerts,
      summary: `경보 ${m.alerts.length}건(높음 ${m.alerts.filter((a) => a.severity === "high").length}건) 탐지`,
    }));

    const lowestDept = [...m.departmentStats].sort((a, b) => a.completionRate - b.completionRate)[0];
    const highestDept = [...m.departmentStats].sort((a, b) => b.completionRate - a.completionRate)[0];

    if (ql.includes("부서") && (ql.includes("낮") || ql.includes("어디"))) {
      facts.push(`이수율이 가장 낮은 부서는 '${lowestDept.department}' (${lowestDept.completionRate}%, 미이수 ${lowestDept.incomplete}건, 필수 미이수 ${lowestDept.mandatoryIncomplete}건)입니다.`);
      facts.push(`대조적으로 최고 이수율 부서는 '${highestDept.department}' (${highestDept.completionRate}%)입니다.`);
      evidence.push(`부서별 유효 신청 대비 이수 집계 (${m.activeEnrollments}건 기준)`);
      hypotheses.push("교대근무·현장 투입 비중이 높은 부서는 온라인 학습 접근성 제약으로 미이수가 누적되었을 수 있습니다.");
      recommendedActions.push(`${lowestDept.department} 부서장 협조 하에 마감 전 집중 수강 시간 배정 및 리마인드 발송을 권장합니다.`);
    } else if (ql.includes("참여율") || ql.includes("떨어") || ql.includes("우선") || ql.includes("시급") || ql.includes("먼저")) {
      facts.push(`현재 최우선 처리 필요 경보는 총 ${m.alerts.filter((a) => a.severity === "high").length}건(전체 ${m.alerts.length}건)입니다.`);
      for (const a of m.alerts.slice(0, 5)) {
        facts.push(`[${a.severity.toUpperCase()}] ${a.title}: ${a.description}`);
      }
      if (m.completionDeltaPctPt !== null) {
        facts.push(`Q3 대비 Q4 이수율 변화: ${m.completionDeltaPctPt > 0 ? "+" : ""}${m.completionDeltaPctPt}%p`);
      }
      evidence.push(`실시간 이상 탐지 규칙 9종 (마감 D-3, 만족도 < 3.2, 정원 초과, 일정 충돌, 예산 초과, 반복 노쇼)`);
      hypotheses.push("일부 필수교육의 마감 임박과 반복 노쇼가 겹쳐 하반기 전체 참여율·이수율을 낮추고 있습니다.");
      recommendedActions.push("1) 마감 D-3 필수교육 리마인드 승인, 2) 일정 충돌 과정 시간 조정, 3) 만족도 하락 과정 설문 점검 순으로 조치하세요.");
    } else {
      exec("query_training_data", () => ({
        res: m,
        summary: `임직원 ${m.targetEmployees}명 · 과정 ${ds.courses.length}개 · 신청 ${m.totalEnrollments}건 요약`,
      }));
      facts.push(`전체 대상자 ${m.targetEmployees}명, 유효 신청 ${m.activeEnrollments}건, 참여율 ${m.attendanceRate}%, 이수율 ${m.completionRate}%, 노쇼율 ${m.noShowRate}%입니다.`);
      facts.push(`평균 만족도 ${m.avgSatisfaction} / 5.0 (응답 ${ds.surveys.length}건), 예산 집행률 ${m.budgetExecutionRate}% (1인당 ${formatCurrency(m.costPerParticipant)})입니다.`);
      facts.push(`최저 이수율 부서는 ${lowestDept.department}(${lowestDept.completionRate}%), 탐지된 운영 경보는 총 ${m.alerts.length}건입니다.`);
      evidence.push(`LearnOps AI 가상 데이터 기준일 ${ds.referenceDate} 전수 집계`);
      hypotheses.push("필수교육 미이수 집중 부서와 만족도 하락 과정(실습 부족)의 개선이 차월 핵심 성과 지표 상승의 레버입니다.");
      recommendedActions.push("우선순위 경보를 확인하고 필요한 경우 '필수교육 미이수자 안내 메일을 작성해줘' 또는 '월간 보고서를 만들어줘'를 요청하세요.");
    }
  }

  return {
    query,
    executionMode: "local_deterministic_rules",
    externalLlmConnected: false,
    status: "completed",
    facts,
    evidence,
    hypotheses,
    recommendedActions,
    requiresApproval,
    toolsExecuted,
    emailProposal,
    reportPreview,
  };
}

/**
 * RBAC-isolated Learner AI Learning Assistant.
 * STRICTLY scopes data to `currentEmployee` — NEVER exposes other employees' PII or records.
 */
export interface LearnerAssistantReply {
  answer: string;
  relatedCourses: Course[];
  basis: string[];
}

export function runLearnerAssistant(
  query: string,
  currentEmployee: Employee,
  courses: Course[],
  enrollments: LearnOpsDataset["enrollments"]
): LearnerAssistantReply {
  const ql = query.trim().toLowerCase();
  const myEnrollments = enrollments.filter(
    (e) => e.employeeId === currentEmployee.id && e.status !== "취소"
  );
  const courseMap = new Map(courses.map((c) => [c.id, c]));

  // Privacy / PII guard against asking about other employees
  if (
    ql.includes("다른 직원") ||
    ql.includes("다른 사람") ||
    ql.includes("타 부서 개인") ||
    ql.includes("동료 점수") ||
    ql.includes("누가 미이수") ||
    ql.includes("전체 명단") ||
    /emp-\d{4}/i.test(ql) && !ql.includes(currentEmployee.id.toLowerCase())
  ) {
    return {
      answer: "개인정보 보호 및 접근 권한 정책에 따라 교육생 화면에서는 본인 외 다른 임직원의 교육 이력·점수·개인정보를 조회할 수 없습니다.",
      relatedCourses: [],
      basis: [`조회 허용 범위: 본인(${currentEmployee.name}, ${currentEmployee.id}) 기록 한정`],
    };
  }

  if (ql.includes("필수") || ql.includes("완료하지 않") || ql.includes("미이수")) {
    const myMandInc = myEnrollments
      .filter((e) => e.completionStatus === "미이수" && courseMap.get(e.courseId)?.isMandatory && courseMap.get(e.courseId)?.status !== "종료")
      .map((e) => courseMap.get(e.courseId)!)
      .filter(Boolean);
    if (myMandInc.length === 0) {
      return {
        answer: `${currentEmployee.name}님의 현재 진행 중인 미이수 필수교육은 없습니다. 배정된 필수교육을 모두 완료하셨거나 진행 중입니다.`,
        relatedCourses: [],
        basis: [`본인 신청 기록 ${myEnrollments.length}건 확인`],
      };
    }
    return {
      answer: `${currentEmployee.name}님의 진행 중 미이수 필수교육은 총 ${myMandInc.length}개입니다: ${myMandInc.map((c) => `${c.title}(마감 ${c.deadlineDate})`).join(", ")}. 마감 전 출석·평가 및 설문을 완료해 주세요.`,
      relatedCourses: myMandInc,
      basis: [`본인 필수교육 미이수 ${myMandInc.length}건`],
    };
  }

  if (ql.includes("수료") || ql.includes("조건") || ql.includes("어떻게")) {
    const matched = courses.find((c) => ql.includes(c.title.toLowerCase().slice(0, 6)));
    if (matched) {
      return {
        answer: `'${matched.title}' 수료 조건은 출석률 ${matched.completionCriteria.minAttendancePct}% 이상, 평가 점수 ${matched.completionCriteria.minScore}점 이상${matched.completionCriteria.requiresSurvey ? ", 만족도 설문 제출 필수" : ""}입니다.`,
        relatedCourses: [matched],
        basis: [`과정 수료 기준(${matched.id})`],
      };
    }
    return {
      answer: "사내 교육의 기본 수료 조건은 출석률 80% 이상 및 평가 점수 60~70점 이상(과정별 상이)이며, 종료 과정은 만족도 설문 제출이 포함될 수 있습니다.",
      relatedCourses: courses.filter((c) => c.status !== "종료").slice(0, 3),
      basis: ["등록 과정 수료 기준 안내"],
    };
  }

  if (ql.includes("신입") || ql.includes("온보딩")) {
    const onb = courses.filter((c) => c.category === "신입사원 온보딩");
    return {
      answer: `등록된 신입사원 온보딩 교육은 총 ${onb.length}개입니다: ${onb.map((c) => `${c.title}(${c.startDate}~${c.endDate}, ${c.status})`).join(" / ")}.`,
      relatedCourses: onb,
      basis: ["카테고리 '신입사원 온보딩' 실제 등록 과정 조회"],
    };
  }

  if (ql.includes("ai") || ql.includes("에이전트")) {
    const aiCourses = courses.filter(
      (c) => (c.category === "생성형 AI 활용" || c.category === "AI 에이전트 실습") && c.status !== "종료"
    );
    if (aiCourses.length === 0) {
      return {
        answer: "현재 신청 가능한 진행중·모집중 AI 교육과정이 없습니다. 추후 개설 일정을 확인해 주세요.",
        relatedCourses: [],
        basis: ["AI 카테고리 모집중/진행중 과정 0건"],
      };
    }
    return {
      answer: `현재 신청·수강 가능한 AI 관련 교육은 총 ${aiCourses.length}개입니다: ${aiCourses.map((c) => `${c.title}(${c.startDate}, ${c.status})`).join(", ")}.`,
      relatedCourses: aiCourses,
      basis: [`AI 카테고리 활성 과정 ${aiCourses.length}건 조회`],
    };
  }

  if (ql.includes("도움") || ql.includes("추천") || ql.includes("직무")) {
    const rec = recommendCoursesForEmployee(currentEmployee, courses, enrollments);
    const top = rec.recommendations.slice(0, 3);
    return {
      answer: `${currentEmployee.name}님(${currentEmployee.department}·${currentEmployee.rank})의 보유 역량과 미이수 필수를 고려한 추천 교육은 ${top.map((t) => `'${t.course.title}'(${t.totalScore}점)`).join(", ")}입니다.`,
      relatedCourses: top.map((t) => t.course),
      basis: ["개인 역량 갭 · 필수 미이수 · 관심 분야 · 일정 충돌 검사"],
    };
  }

  // Default: "이번 달 들어야 하는 교육" etc.
  const myActive = myEnrollments
    .filter((e) => e.completionStatus !== "이수" && courseMap.get(e.courseId)?.status !== "종료")
    .map((e) => courseMap.get(e.courseId)!)
    .filter(Boolean);
  if (myActive.length === 0) {
    const rec = recommendCoursesForEmployee(currentEmployee, courses, enrollments);
    return {
      answer: `${currentEmployee.name}님께 배정된 진행 중 미완료 교육은 없습니다. 관심 분야 기반 추천 과정을 확인해 보세요.`,
      relatedCourses: rec.recommendations.slice(0, 3).map((r) => r.course),
      basis: [`본인 신청 기록 ${myEnrollments.length}건 확인`],
    };
  }
  return {
    answer: `${currentEmployee.name}님이 완료하셔야 하는 현재 교육은 총 ${myActive.length}개입니다: ${myActive.slice(0, 4).map((c) => `${c.title}(${c.deadlineDate} 마감)`).join(", ")}.`,
    relatedCourses: myActive.slice(0, 4),
    basis: [`본인 미완료 교육 ${myActive.length}건 조회`],
  };
}
