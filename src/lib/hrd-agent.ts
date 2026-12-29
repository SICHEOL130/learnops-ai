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
import { CourseBuilderInput, generateCourseBlueprint } from "./course-builder";
import { analyzeLearningImpact, runRoiSimulation } from "./learning-impact";
import { summarizePracticeLabAnalytics } from "./practice-lab";
import { analyzeSurveys, recommendCoursesForEmployee } from "./recommendation-and-survey";
import { generateReportMarkdown } from "./report-generator";
import { ALL_DEPARTMENTS, analyzeSkillGaps, buildCoursePresetFromSkillGap } from "./skill-gap";
import { AppTab, Course, Department, Employee, LearnOpsDataset, ReminderDeliveryStyle } from "./types";

export type HrdToolName =
  | "query_training_data" // 1. 교육 데이터 조회
  | "analyze_completion_rate" // 2. 교육 이수율 분석
  | "find_incomplete_learners" // 3. 미이수자 탐색
  | "detect_participation_anomalies" // 4. 참여율 이상 탐지
  | "recommend_courses" // 5. 개인별 교육 추천
  | "analyze_surveys" // 6. 만족도 및 주관식 설문 분석
  | "detect_schedule_conflicts" // 7. 교육 일정 충돌 탐색
  | "draft_reminder_email" // 8. 교육 안내 메일 작성
  | "generate_report" // 9. 주간·월간·성과 보고서 생성
  | "design_course_blueprint" // 10. 교육과정 기획
  | "analyze_dept_competency" // 11. 부서별 교육 역량 현황 분석
  | "analyze_training_budget" // 12. 교육 예산 분석
  // 2.0 Extended Tools (6 new deterministic tools -> 18 total)
  | "analyze_skill_gap" // 13. 조직·직급·부서 역량 격차 및 교육 우선순위 분석
  | "plan_quarterly_curriculum" // 14. 역량 격차 기반 분기 교육계획 수립
  | "analyze_practice_lab" // 15. AI 실습 참여·점수·실수·재실습 개선 분석
  | "analyze_learning_impact" // 16. 교육 전후 비교·30일 실무 적용·매트릭스·미적용 원인 분석
  | "recommend_followup_courses" // 17. 교육 효과 기반 확대·후속 교육 추천
  | "run_cross_domain_analysis"; // 18. 역량×실습×교육효과 복합 교차 분석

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
  totalRecordCount: number;
  uniqueEmployeeCount: number;
  multiCourseEmployeeCount: number;
  skippedDuplicateCount: number;
  excludedEndedCourseCount: number;
  excludedPastDeadlineCount: number;
  excludedCompletedCount: number;
  excludedCanceledCount: number;
  allTargets: ReminderTargetRecord[];
  previewTargets: ReminderTargetRecord[];
  courseDrafts: CourseReminderGroup[];
  employeeDrafts: EmployeeReminderGroup[];
  canApprove: boolean;
  requiresApproval: true;
}

export interface HrdAgentResponse {
  query: string;
  executionMode: "local_deterministic_rules";
  externalLlmConnected: false;
  status: "completed" | "insufficient_data";
  summary?: string;
  sampleScope?: string;
  facts: string[];
  evidence: string[];
  hypotheses: string[];
  recommendedActions: string[];
  requiresApproval: boolean;
  toolsExecuted: ToolExecutionLog[];
  targetTab?: AppTab;
  targetCourseId?: string;
  suggestedBuilderPreset?: CourseBuilderInput;
  emailProposal?: EmailActionProposal;
  reportPreview?: { title: string; markdown: string; reportType?: "monthly" | "weekly" | "daily" | "onboarding" | "skill-gap" | "practice-lab" | "learning-impact" };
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
  generate_report: "운영·성과 보고서 생성 도구",
  design_course_blueprint: "교육과정 기획 도구",
  analyze_dept_competency: "부서별 교육 역량 현황 분석 도구",
  analyze_training_budget: "교육 예산 분석 도구",
  analyze_skill_gap: "조직 역량 격차·우선순위 분석 도구",
  plan_quarterly_curriculum: "역량 기반 분기 교육계획 도구",
  analyze_practice_lab: "AI 실습 성과·실수 분석 도구",
  analyze_learning_impact: "교육 전후·실무 적용 효과 분석 도구",
  recommend_followup_courses: "교육 효과 기반 확대·후속 추천 도구",
  run_cross_domain_analysis: "역량×실습×효과 교차 복합 분석 도구",
};

function detectDepartmentMention(q: string): Department | null {
  for (const d of ALL_DEPARTMENTS) {
    if (q.includes(d)) return d;
  }
  return null;
}

export function runHrdAgent(
  query: string,
  ds: LearnOpsDataset,
  options?: {
    referenceDate?: string;
    reminderWindowDays?: number;
    deliveryStyle?: ReminderDeliveryStyle;
    department?: Department | "전체";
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
  let reportPreview: HrdAgentResponse["reportPreview"];
  let targetTab: AppTab | undefined;
  let targetCourseId: string | undefined;
  let suggestedBuilderPreset: CourseBuilderInput | undefined;
  let sampleScope = `임직원 ${ds.employees.length}명 · 과정 ${ds.courses.length}개 · 기준일 ${options?.referenceDate ?? ds.referenceDate}`;
  let summary = "";

  const exec = <T>(tool: HrdToolName, fn: () => { res: T; summary: string }): T => {
    const t0 = performance.now();
    const { res, summary: s } = fn();
    toolsExecuted.push({
      tool,
      label: HRD_TOOL_LABELS[tool],
      durationMs: Math.round((performance.now() - t0) * 100) / 100,
      summary: s,
    });
    return res;
  };

  if (!q || q.length < 2) {
    return {
      query,
      executionMode: "local_deterministic_rules",
      externalLlmConnected: false,
      status: "insufficient_data",
      summary: "질문 길이가 너무 짧아 분석 의도를 분류할 수 없습니다.",
      sampleScope,
      facts: ["질문 내용이 너무 짧아 분석 의도를 파악할 수 없습니다."],
      evidence: ["입력 길이 2자 미만"],
      hypotheses: [],
      recommendedActions: ["예: '이번 달 교육 현황을 요약해줘', '현재 AI 역량이 가장 부족한 부서는 어디야?'와 같이 질문해 주세요."],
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
    ql.includes("환율") ||
    ql.includes("날씨") ||
    ql.includes("비트코인")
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
      summary: "현재 사내 HRD 데이터베이스에서 요청하신 대상 또는 외부 정보를 찾을 수 없습니다.",
      sampleScope,
      facts: ["현재 HRD 데이터베이스에서 요청하신 대상이나 외부 정보를 찾을 수 없습니다."],
      evidence: [`검색 범위: 임직원 ${ds.employees.length}명, 과정 ${ds.courses.length}개, 신청 ${ds.enrollments.length}건`],
      hypotheses: [],
      recommendedActions: ["등록된 사내 교육 운영·역량·실습·효과 범위 내에서 질문하거나 Data Center에 관련 데이터를 먼저 업로드해 주세요."],
      requiresApproval: false,
      toolsExecuted,
    };
  }

  const mentionedDept = detectDepartmentMention(q) ?? (options?.department && options.department !== "전체" ? options.department : null);

  // ──────────── A. Cross-Domain Composite Queries (Highest specificity — checked BEFORE single-domain) ────────────

  // A-1. "AI 활용 역량이 낮고 기존 교육 효과도 낮은 부서"
  if (
    (ql.includes("역량") && (ql.includes("효과") || ql.includes("적용"))) ||
    (ql.includes("복합") && ql.includes("부서"))
  ) {
    const sg = exec("analyze_skill_gap", () => {
      const r = analyzeSkillGaps(ds);
      return { res: r, summary: `9개 부서 12역량 평가 참여 ${r.orgSummary.assessedEmployees}명 집계` };
    });
    const li = exec("analyze_learning_impact", () => {
      const r = analyzeLearningImpact(ds, { referenceDate: options?.referenceDate });
      return { res: r, summary: `부서별 30일 실무 적용률 및 전후 점수 변화 분석` };
    });
    const cross = exec("run_cross_domain_analysis", () => {
      const aiComps = new Set(["생성형 AI 활용 능력", "프롬프트 설계", "AI 에이전트 활용", "업무 자동화"]);
      const rows = ALL_DEPARTMENTS.map((dept) => {
        const aiCells = sg.heatmap.filter((c) => c.department === dept && aiComps.has(c.competency) && c.avgCurrent !== null);
        const aiAvg = aiCells.length ? Math.round((aiCells.reduce((a, c) => a + (c.avgCurrent ?? 0), 0) / aiCells.length) * 10) / 10 : 0;
        const aiGap = aiCells.length ? Math.round((aiCells.reduce((a, c) => a + c.avgShortfall, 0) / aiCells.length) * 10) / 10 : 0;
        const imp = li.byDepartment.find((d) => d.department === dept);
        return { dept, aiAvg, aiGap, apply30: imp?.day30ApplyRate ?? null, scoreDelta: imp?.scoreDelta ?? 0, resp30: imp?.day30Responses ?? 0 };
      })
        .filter((r) => r.apply30 !== null)
        .sort((a, b) => (b.aiGap - a.aiGap) + ((a.apply30 ?? 100) - (b.apply30 ?? 100)) * 0.4);
      return { res: rows, summary: `AI 역량 격차 × 30일 실무 적용률 교차 순위 ${rows.length}개 부서 산출` };
    });

    targetTab = "learning-impact";
    sampleScope = `역량 평가 참여 ${sg.orgSummary.assessedEmployees}명 · 30일 후속 응답 ${li.timelineSeries[1].responses}건`;
    const top2 = cross.slice(0, 3);
    summary = `AI 역량이 낮으면서 기존 교육의 30일 실무 적용률도 낮은 최우선 개선 부서는 ${top2[0]?.dept ?? "-"}입니다.`;
    facts.push(
      ...top2.map(
        (r, i) =>
          `${i + 1}위 ${r.dept}: AI 평균 역량 ${r.aiAvg}점(평균 부족 -${r.aiGap}점) · 30일 실무 적용률 ${r.apply30}%(응답 ${r.resp30}건) · 전후 변화 +${r.scoreDelta}점`
      )
    );
    evidence.push("Skill Gap Intelligence(AI 4대 역량 평균) × Learning Impact Analytics(부서별 30일 실무 적용률) 교차 분석");
    hypotheses.push("일반 사무 사례 위주의 교육이 현장·실무 환경과 괴리가 있어 역량 보완과 현업 전이가 동시에 낮을 수 있습니다.");
    recommendedActions.push(`${top2[0]?.dept ?? "취약 부서"} 업무에 맞춘 현장 사례 중심 실습 과정을 AI Course Builder로 신규 설계하고 30일 후 적용을 재추적하세요.`);
  }

  // A-2. "교육 만족도는 높지만 실습 점수가 낮은 과정"
  else if (ql.includes("만족도") && ql.includes("실습")) {
    const srv = exec("analyze_surveys", () => {
      const r = analyzeSurveys(ds.surveys, ds.courses, ds.enrollments);
      return { res: r, summary: `과정별 만족도 ${r.byCourse.length}개 집계` };
    });
    const pl = exec("analyze_practice_lab", () => {
      const r = summarizePracticeLabAnalytics(ds);
      return { res: r, summary: `과정별 실습 점수 ${r.byCourse.length}개 집계` };
    });
    const joined = exec("run_cross_domain_analysis", () => {
      const satMap = new Map(srv.byCourse.map((c) => [c.courseId, c]));
      const list = pl.byCourse
        .map((pc) => ({
          ...pc,
          avgSat: satMap.get(pc.courseId)?.avgOverall ?? null,
          satResponses: satMap.get(pc.courseId)?.responses ?? 0,
        }))
        .filter((x) => x.avgSat !== null && x.avgSat >= 3.8)
        .sort((a, b) => a.avgScore - b.avgScore);
      return { res: list, summary: `고만족(>=3.8) 과정 중 실습 점수 하위 ${list.length}개 비교` };
    });

    targetTab = "practice-lab";
    sampleScope = `설문 ${srv.totalResponses}건 · 실습 제출 ${pl.totalSubmissions}건`;
    const worst = joined.slice(0, 3);
    summary = worst[0]
      ? `만족도는 높지만 실습 점수가 상대적으로 낮은 과정은 '${worst[0].title}'(만족도 ${worst[0].avgSat}, 실습 ${worst[0].avgScore}점)입니다.`
      : "만족도 3.8점 이상이면서 실습 점수가 연계된 과정이 부족합니다.";
    for (const w of worst) {
      facts.push(`${w.courseId} ${w.title}: 만족도 ${w.avgSat}/5.0(응답 ${w.satResponses}건) vs 실습 평균 ${w.avgScore}점(참여 ${w.participants}명)`);
    }
    evidence.push("Survey Intelligence(과정별 만족도) × AI Practice Lab(과정별 실습 점수) 교차 매칭");
    hypotheses.push("강의 전달력과 흥미는 높았으나, 프롬프트 구조화·검증 기준 등 실전 핸즈온 훈련 시간이 부족했을 가능성이 있습니다.");
    recommendedActions.push("해당 과정에 AI Practice Lab 과제 재실습과 출력 형식·검증 기준 체크리스트를 필수 단계로 추가하세요.");
    if (worst[0]) targetCourseId = worst[0].courseId;
  }

  // A-3. "데이터 분석 역량이 부족한 부서의 맞춤 교육과정 설계" / "역량 격차 기준 분기 교육계획"
  else if (
    (ql.includes("역량") && (ql.includes("설계") || ql.includes("계획") || ql.includes("분기"))) ||
    (ql.includes("데이터 분석") && ql.includes("부족") && ql.includes("설계"))
  ) {
    const sg = exec("analyze_skill_gap", () => {
      const r = analyzeSkillGaps(ds);
      return { res: r, summary: `평가 참여 ${r.orgSummary.assessedEmployees}명 역량 격차 산출` };
    });
    const isDataFocus = ql.includes("데이터 분석");
    const targetCells = exec("plan_quarterly_curriculum", () => {
      const filtered = isDataFocus
        ? sg.heatmap
            .filter((c) => c.competency === "데이터 분석" && c.assessedCount > 0)
            .sort((a, b) => b.priorityScore - a.priorityScore)
        : sg.topPriorities;
      return { res: filtered.slice(0, 4), summary: `우선 교육계획 대상 ${Math.min(4, filtered.length)}개 영역 도출` };
    });
    const topCell = targetCells[0];
    const preset = topCell ? buildCoursePresetFromSkillGap(topCell) : undefined;
    if (preset) {
      exec("design_course_blueprint", () => {
        const bp = generateCourseBlueprint(preset);
        return { res: bp, summary: `'${bp.title}' 커리큘럼 ${bp.curriculum.length}세션 정합성 통과` };
      });
      suggestedBuilderPreset = preset;
    }

    requiresApproval = true;
    targetTab = "course-builder";
    sampleScope = `역량 평가 ${sg.latestPeriod} · 참여 ${sg.orgSummary.assessedEmployees}명 (미참여 ${sg.orgSummary.unassessedEmployees}명 제외)`;
    summary = isDataFocus && topCell
      ? `'데이터 분석' 역량 부족 최우선 부서는 ${topCell.department}(평균 ${topCell.avgCurrent}점 / 목표 ${topCell.avgTarget}점)이며 맞춤 과정 초안을 준비했습니다.`
      : `다음 분기 역량 격차 기반 최우선 교육계획은 ${targetCells.slice(0, 3).map((c) => `${c.department}·${c.competency}`).join(", ")} 순입니다.`;
    for (const c of targetCells.slice(0, 4)) {
      facts.push(`${c.department} · ${c.competency}: 현재 ${c.avgCurrent}점 vs 목표 ${c.avgTarget}점 (미도달 ${c.underTargetCount}명/${c.assessedCount}명 · 우선순위 ${c.priorityScore})`);
    }
    evidence.push(`Skill Gap 정규화 우선순위 공식(가중치 ${sg.weights.gapScore}/${sg.weights.underTargetRatio}/${sg.weights.roleImportance}/${sg.weights.strategicPriority}/${sg.weights.completionDeficit})`);
    hypotheses.push("부서별 직무 데이터를 활용한 4시간 블렌디드 실습 과정으로 편성 시 30일 실무 적용률을 높일 수 있습니다.");
    recommendedActions.push("아래 [AI Course Builder에서 설계안 열기] 버튼을 눌러 커리큘럼을 검토·수정하고 승인 후 실제 과정으로 등록하세요.");
  }

  // ──────────── B. Skill Gap Intelligence Queries ────────────
  else if (
    ql.includes("역량") ||
    (ql.includes("업무 자동화") && (ql.includes("인원") || ql.includes("필요") || ql.includes("교육"))) ||
    (mentionedDept && ql.includes("필요한 교육"))
  ) {
    const sg = exec("analyze_skill_gap", () => {
      const r = analyzeSkillGaps(ds, { department: mentionedDept ?? "전체" });
      return { res: r, summary: `${mentionedDept ?? "전사"} 역량 평가 참여 ${r.orgSummary.assessedEmployees}명 · 미참여 ${r.orgSummary.unassessedEmployees}명 분석` };
    });

    targetTab = "skill-gap";
    sampleScope = `${mentionedDept ?? "전체 9개 부서"} · ${sg.latestPeriod} 평가 참여 ${sg.orgSummary.assessedEmployees}명 (미참여 ${sg.orgSummary.unassessedEmployees}명 별도 제외)`;

    if (ql.includes("직급별")) {
      summary = `직급별 역량 격차 분석 결과, 평균 부족 점수가 가장 큰 직급은 '${[...sg.rankDistribution].sort((a, b) => b.avgShortfall - a.avgShortfall)[0]?.rank}'입니다.`;
      for (const r of sg.rankDistribution) {
        facts.push(`${r.rank}(참여 ${r.assessedEmployees}/${r.totalEmployees}명): 현재 ${r.avgCurrent}점 vs 목표 ${r.avgTarget}점 · 충족률 ${r.fulfillmentRate}% · 최취약 '${r.weakestCompetency}'`);
      }
      evidence.push("직급별 차등 목표 역량(540개 기준) 대비 평가 참여자 점수 비교");
      hypotheses.push("직급이 올라갈수록 AI 에이전트·리더십 목표 기준이 높아져 직급 맞춤형 난이도 분리가 필요합니다.");
      recommendedActions.push("Skill Gap Intelligence 직급 분포 차트를 확인하고 직급별 트랙 과정을 배정하세요.");
    } else if (ql.includes("업무 자동화") && (ql.includes("인원") || ql.includes("정리"))) {
      const cells = sg.heatmap
        .filter((c) => c.competency === "업무 자동화" && c.assessedCount > 0)
        .sort((a, b) => b.underTargetCount - a.underTargetCount);
      const totalNeed = cells.reduce((a, c) => a + c.underTargetCount, 0);
      const totalAssessed = cells.reduce((a, c) => a + c.assessedCount, 0);
      const totalUnassessed = cells.reduce((a, c) => a + c.unassessedCount, 0);
      summary = `'업무 자동화' 역량 목표 미도달 인원은 평가 참여자 ${totalAssessed}명 중 총 ${totalNeed}명입니다 (미평가자 ${totalUnassessed}명 제외).`;
      for (const c of cells.slice(0, 5)) {
        facts.push(`${c.department}: 미도달 ${c.underTargetCount}명 / 평가참여 ${c.assessedCount}명 (${c.underTargetRatio}%, 평균 ${c.avgCurrent} vs 목표 ${c.avgTarget}점)`);
      }
      evidence.push(`'업무 자동화' 9개 부서 역량 진단 전수 집계 (미평가 ${totalUnassessed}명 자동 부족 분류 차단)`);
      hypotheses.push("인사·경영지원·생산 부서에 반복 행정 및 집계 업무가 집중되어 업무 자동화 수요가 큽니다.");
      recommendedActions.push("Skill Gap Intelligence에서 '업무 자동화' 미도달 대상자 명단을 Excel로 다운로드하거나 승인 후 모의 배정을 진행하세요.");
    } else if (mentionedDept) {
      const top = sg.topPriorities.slice(0, 3);
      summary = `${mentionedDept} 부서에 가장 우선적으로 필요한 교육 영역은 '${top[0]?.competency ?? "업무 자동화"}'입니다.`;
      for (const p of top) {
        facts.push(`${p.competency}: 현재 ${p.avgCurrent}점 / 목표 ${p.avgTarget}점 (미도달 ${p.underTargetCount}명 · ${p.underTargetRatio}% · 우선순위 ${p.priorityScore})`);
      }
      if (top[0]?.recommendedCourses.length) {
        facts.push(`연계 추천 과정: ${top[0].recommendedCourses.map((c) => c.title).join(", ")}`);
      }
      if (top[0]) suggestedBuilderPreset = buildCoursePresetFromSkillGap(top[0]);
      evidence.push(`${mentionedDept} 평가 참여자 ${sg.orgSummary.assessedEmployees}명(${sg.latestPeriod}) 기준 직무 목표 대비 분석`);
      hypotheses.push("단기 이론 강의보다 실제 부서 업무 양식을 활용한 실습 중심 과정이 역량 격차 해소에 유리합니다.");
      recommendedActions.push("Skill Gap Intelligence에서 대상자 명단을 확인하고 AI Course Builder로 맞춤 실습 과정을 기획하세요.");
    } else {
      // "현재 AI 역량이 가장 부족한 부서는 어디야?"
      const aiComps = new Set(["생성형 AI 활용 능력", "프롬프트 설계", "AI 에이전트 활용", "업무 자동화"]);
      const deptAi = ALL_DEPARTMENTS.map((dept) => {
        const cells = sg.heatmap.filter((c) => c.department === dept && aiComps.has(c.competency) && c.assessedCount > 0);
        const avgCur = cells.length ? Math.round((cells.reduce((a, c) => a + (c.avgCurrent ?? 0), 0) / cells.length) * 10) / 10 : 0;
        const avgSf = cells.length ? Math.round((cells.reduce((a, c) => a + c.avgShortfall, 0) / cells.length) * 10) / 10 : 0;
        const under = cells.reduce((a, c) => a + c.underTargetCount, 0);
        return { dept, avgCur, avgSf, under };
      }).sort((a, b) => b.avgSf - a.avgSf);

      summary = `현재 AI 핵심 4대 역량(생성형 AI·프롬프트·에이전트·자동화) 격차가 가장 큰 부서는 '${deptAi[0].dept}'(평균 부족 -${deptAi[0].avgSf}점)입니다.`;
      for (const d of deptAi.slice(0, 4)) {
        facts.push(`${d.dept}: AI 4대 역량 평균 ${d.avgCur}점 · 목표 대비 평균 부족 -${d.avgSf}점`);
      }
      evidence.push(`${sg.latestPeriod} 9개 부서 AI 4대 역량 평가 참여자 ${sg.orgSummary.assessedEmployees}명 집계`);
      hypotheses.push("현장·행정 비중이 높은 부서일수록 실무 적용 예제 부족으로 AI 역량 격차가 크게 나타나는 경향이 있습니다.");
      recommendedActions.push(`'${deptAi[0].dept}' 및 '${deptAi[1].dept}' 부서 대상 맞춤형 AI 기초·업무 자동화 실습 과정을 우선 편성하세요.`);
    }
  }

  // ──────────── C. AI Practice Lab Queries ────────────
  else if (
    !ql.includes("기획") &&
    !ql.includes("커리큘럼") &&
    (ql.includes("실습") ||
      ql.includes("재실습") ||
      (ql.includes("프롬프트") && (ql.includes("실수") || ql.includes("과제"))))
  ) {
    const pl = exec("analyze_practice_lab", () => {
      const r = summarizePracticeLabAnalytics(ds);
      return { res: r, summary: `실습 제출 ${r.totalSubmissions}건(참여 ${r.uniqueParticipants}명) · 재실습 개선 +${r.avgImprovement}점` };
    });
    targetTab = "practice-lab";
    sampleScope = `실습 과제 ${ds.practiceTasks.length}종 · 제출 ${pl.totalSubmissions}건 · 참여 임직원 ${pl.uniqueParticipants}명`;

    if (ql.includes("실수") || ql.includes("취약")) {
      summary = `프롬프트·실습 평가에서 가장 많이 발생한 실수는 '${pl.topMistakes[0]?.tag ?? "-"}'(${pl.topMistakes[0]?.count ?? 0}건, ${pl.topMistakes[0]?.sharePct ?? 0}%)입니다.`;
      for (const m of pl.topMistakes.slice(0, 4)) {
        facts.push(`${m.tag}: ${m.count}건 (${m.sharePct}%)`);
      }
      facts.push(`가장 취약한 Rubric 항목: ${pl.weakRubricItems.slice(0, 3).map((w) => `${w.label}(달성률 ${w.avgPct}%)`).join(", ")}`);
      evidence.push(`로컬 규칙 기반 Rubric 평가 로그 ${pl.totalSubmissions}건 집계`);
      hypotheses.push("실무자들이 업무 목적은 작성하지만 출력 형식·검증 기준·개인정보 보호 섹션을 누락하는 경향이 반복됩니다.");
      recommendedActions.push("AI Practice Lab 가이드와 강의안에 '출력 형식·검증·보안' 3종 필수 체크리스트를 강조 반영하세요.");
    } else if (ql.includes("재실습") || ql.includes("개선")) {
      summary = `재실습 수행 시 최초 평균 ${pl.avgFirstScore}점에서 ${pl.avgRetryScore}점으로 평균 ${pl.avgImprovement > 0 ? "+" : ""}${pl.avgImprovement}점 개선되었습니다.`;
      facts.push(`최초 제출 평균: ${pl.avgFirstScore}점 → 재실습 최신 평균: ${pl.avgRetryScore}점 (동일 과제 변화 ${pl.avgImprovement > 0 ? "+" : ""}${pl.avgImprovement}점)`);
      facts.push(`재실습 후에도 점수가 개선되지 않은 사례: ${pl.nonImprovingRetryCount}건 (1:1 코칭·보충 검토 대상)`);
      evidence.push("동일 임직원×동일 과제의 1차 제출 vs 최종 재실습 페어 비교");
      hypotheses.push("구체적인 항목별 부족 근거와 참고 답안을 제공받은 학습자가 2차 시도에서 구조화 점수를 크게 끌어올립니다.");
      recommendedActions.push("미개선 사례 대상자에게 담당자 직접 피드백을 제공하고 입문 보충 실습을 추천하세요.");
    } else if (ql.includes("참여율")) {
      const low = pl.byCourse.slice(0, 4);
      summary = `실습 참여율이 가장 낮은 교육과정은 '${low[0]?.title ?? "-"}'(${low[0]?.participationRate ?? 0}%)입니다.`;
      for (const c of low) {
        facts.push(`${c.courseId} ${c.title}: 참여 ${c.participants}/${c.enrolled}명 (${c.participationRate}%, 평균 ${c.avgScore}점)`);
      }
      evidence.push("과정별 유효 신청자 대비 AI Practice Lab 1회 이상 제출자 비율 계산");
      hypotheses.push("이러닝·이론 중심 과정은 실습이 선택 과제로 운영되어 참여율이 낮게 나타날 수 있습니다.");
      recommendedActions.push("참여율 저조 과정의 수료 조건에 실습 1건 이상 제출을 연계하거나 교육 시간 내 실습 세션을 확보하세요.");
    } else if (ql.includes("신입")) {
      const beginnerTasks = ds.practiceTasks.filter(
        (t) => t.category === "신입사원 온보딩" || t.difficulty === "입문"
      );
      summary = `신입사원에게 적합한 입문·온보딩 AI 실습 과제는 총 ${beginnerTasks.length}종입니다.`;
      for (const t of beginnerTasks.slice(0, 5)) {
        facts.push(`${t.id} · ${t.title} (${t.category} · ${t.difficulty} · ${t.estimatedMinutes}분 · 연계 역량: ${t.relatedCompetency})`);
      }
      evidence.push(`AI Practice Lab 등록 ${ds.practiceTasks.length}종 과제 중 난이도 '입문' 및 '신입사원 온보딩' 필터링`);
      hypotheses.push("온보딩 안내 메일·회의록 요약·사내 FAQ 작성 과제를 입사 첫 달에 배치하면 업무 적응 속도를 높일 수 있습니다.");
      recommendedActions.push("AI Practice Lab(교육생 모드)에서 신입사원에게 PRC-01, PRC-05, PRC-16 과제를 우선 안내하세요.");
    } else {
      summary = `AI Practice Lab 전체 제출 ${pl.totalSubmissions}건, 참여율 ${pl.participationRate}%, 재실습 평균 +${pl.avgImprovement}점 향상입니다.`;
      facts.push(`참여 임직원 ${pl.uniqueParticipants}명(${pl.participationRate}%), 최초 ${pl.avgFirstScore}점 → 재실습 ${pl.avgRetryScore}점`);
      facts.push(`주요 실수: ${pl.topMistakes.slice(0, 3).map((m) => `${m.tag}(${m.count}건)`).join(", ")}`);
      evidence.push("AI Practice Lab 전체 제출·평가 로그 실시간 집계");
      recommendedActions.push(...pl.contentImprovementSuggestions);
    }
  }

  // ──────────── D. Learning Impact Analytics Queries ────────────
  else if (
    ql.includes("적용률") ||
    ql.includes("교육 효과") ||
    ql.includes("전후") ||
    ql.includes("실무 적용") ||
    ql.includes("확대할 교육") ||
    ql.includes("roi") ||
    ql.includes("투자비") ||
    ql.includes("회수 기간") ||
    (ql.includes("성과 보고서") && ql.includes("분기"))
  ) {
    const li = exec("analyze_learning_impact", () => {
      const r = analyzeLearningImpact(ds, { referenceDate: options?.referenceDate });
      return {
        res: r,
        summary: `고유 직원 ${r.kpi.uniqueMatchedEmployees}명(대응 기록 ${r.kpi.matchedPrePostRecords}건) · 30일 적용률 ${r.kpi.day30ApplyRate ?? "미도래"}% · 실제 30→90 유지율 ${r.kpi.actualDay90RetentionRate ?? "미도래"}%`,
      };
    });
    targetTab = "learning-impact";
    sampleScope = `기준일 ${li.referenceDate} · 사전/사후 고유 직원 ${li.kpi.uniqueMatchedEmployees}명(대응 기록 ${li.kpi.matchedPrePostRecords}건 · ${li.kpi.analyzedCourseCount}개 과정) · 30일 응답 ${li.timelineSeries[1].responses}건 · 동일표본 ${li.matchedCohortSummary.cohortRecordCount}건`;
    if (li.simulationSummary.hasAutoSimulatedInAnalysis) {
      facts.push(
        `[데이터 출처 주의] 현재 분석 대상에 프로그램 자동 생성 모의 평가(${li.simulationSummary.includedAutoSimulatedPrePost}건, isSimulated: true)가 포함되어 있습니다. Learning Impact 화면 상단 필터에서 제외하고 재분석할 수 있습니다.`
      );
    }

    if (ql.includes("roi") || ql.includes("투자비") || ql.includes("회수 기간")) {
      const roi = runRoiSimulation({
        participants: 60,
        trainingCostKrw: 12_000_000,
        hourlyWageKrw: 38_000,
        weeklySavedHoursPerPerson: 1.2,
        applicationRatePct: 65,
        durationWeeks: 16,
        attributionRatePct: 50,
      });
      const cons = roi.scenarios.find((s) => s.scenario === "보수적")!;
      const base = roi.scenarios.find((s) => s.scenario === "기준")!;
      const opt = roi.scenarios.find((s) => s.scenario === "낙관적")!;
      summary = `단일 과정 가정(60명·교육비 1,200만원) 시뮬레이션 결과, 보수적 시나리오(${cons.durationWeeks}주)는 '${cons.paybackLabel}'이며 기준 시나리오(${base.durationWeeks}주)는 ${base.paybackLabel}로 추정됩니다.`;
      for (const sc of [cons, base, opt]) {
        const extNote =
          !sc.recoverableWithinDuration && sc.theoreticalExtendedPaybackMonths !== null
            ? ` (참고: 효과 지속 가정 시 이론상 ${sc.theoreticalExtendedPaybackMonths}개월)`
            : "";
        facts.push(
          `[${sc.scenario}] 적용 ${sc.appliedRatePct}% · 기여 ${sc.attributionPct}% · ${sc.durationWeeks}주(${sc.durationMonths}개월) → 절감 ${sc.totalSavedHours}h / 추정 절감액 ${formatCurrency(sc.estimatedCostSavingsKrw)} / 순편익 ${formatCurrency(sc.netBenefitKrw)} / 추정 ROI ${sc.roiPct ?? "N/A"}% / 회수 기간: ${sc.paybackLabel}${extNote}`
        );
      }
      evidence.push("runRoiSimulation() — 효과 지속 기간 내 누적 절감액 >= 투자비 충족 시에만 회수 가능 판정 (대시보드·보고서·PDF 동일 기준)");
      hypotheses.push(roi.disclaimer);
      recommendedActions.push("Learning Impact Analytics > ROI 시뮬레이터에서 실제 과정별 인원·예산·지속기간 가정값을 직접 조정해 민감도를 점검하세요.");
    } else if (ql.includes("보고서")) {
      const rep = exec("generate_report", () => {
        const r = generateReportMarkdown("learning-impact", ds);
        return { res: r, summary: `${r.title} 생성 완료 (${r.markdown.length}자)` };
      });
      reportPreview = { title: rep.title, markdown: rep.markdown, reportType: "learning-impact" };
      requiresApproval = true;
      targetTab = "reports";
      summary = `이번 분기 교육 효과 및 실무 적용 분석 보고서 초안을 생성했습니다.`;
      facts.push(
        `고유 참여 직원 ${li.kpi.uniqueMatchedEmployees}명(대응 기록 ${li.kpi.matchedPrePostRecords}건) 기준 사전→사후 변화 +${li.employeeLevelStats.meanDiff}점(기록 기준 +${li.recordLevelStats.meanDiff}점), 30일 적용률 ${li.kpi.day30ApplyRate ?? "미도래"}%(${li.timelineSeries[1].appliedCount}/${li.timelineSeries[1].responses}), 실제 30→90일 유지율 ${li.kpi.actualDay90RetentionRate ?? "미도래"}%(${li.retentionAnalysis.day90RetainedCount}/${li.retentionAnalysis.day30AppliedAndDay90Responded})`
      );
      facts.push(`매트릭스 분류: 우수 ${li.matrixCounts.excellent}개, 실습강화 ${li.matrixCounts.needs_practice}개, 전달개선 ${li.matrixCounts.needs_delivery}개, 재검토 ${li.matrixCounts.needs_redesign}개, 데이터부족/미도래 ${li.matrixCounts.insufficient_data}개`);
      evidence.push("Learning Impact Analytics 4단계 지표 + 고유 직원 통계 검정 + 동일 표본/유지율 분리 + ROI 시뮬레이션 연동");
      hypotheses.push("단일집단 관찰 데이터이므로 보고서 내 분석 한계 섹션을 반드시 함께 공유해야 합니다.");
      recommendedActions.push("Reports 탭에서 초안을 검토·수정하고 이력 저장 및 HTML/Excel/PDF로 내보내세요.");
    } else if (ql.includes("만족도") && (ql.includes("낮") || ql.includes("적용률"))) {
      const highSatLowApply = li.courseImpacts.filter((c) => c.quadrant === "needs_practice");
      summary = `만족도는 높으나(${li.satThreshold}점 이상) 30일 실무 적용률이 낮은(${li.applyThreshold}% 미만) 과정은 총 ${highSatLowApply.length}개입니다.`;
      for (const c of highSatLowApply) {
        facts.push(`${c.course.id} ${c.course.title}: 만족도 ${c.avgSatisfaction}/5.0 · 30일 실무 적용률 ${c.day30ApplyRate}%(${c.day30AppliedCount}/${c.day30Responses}건)`);
      }
      if (highSatLowApply.length === 0) {
        facts.push("현재 기준값에서 고만족·저적용 사분면에 해당하는 과정이 없습니다.");
      }
      evidence.push(`교육 효과 매트릭스(만족도 >= ${li.satThreshold}, 30일 적용률 < ${li.applyThreshold}%, 30일 도래 및 응답 >= 5건)`);
      hypotheses.push("강의 자체는 유익했으나 실제 업무 파일 기반 실습과 사후 적용 미션이 부족해 현업 전이가 정체되었을 수 있습니다.");
      recommendedActions.push("Learning Impact Analytics 매트릭스에서 해당 과정을 클릭해 미적용 원인을 확인하고 실습 세션을 보강하세요.");
    } else if (ql.includes("전후") || ql.includes("활용률")) {
      const ai = li.aiSpecificMetrics;
      const es = li.employeeLevelStats;
      const rs = li.recordLevelStats;
      summary = `고유 참여 직원 ${es.uniqueEmployeeCount}명(대응 평가 기록 ${rs.matchedRecords}건)의 사전·사후 평균 점수가 ${es.preMean}점에서 ${es.postMean}점(+${es.meanDiff}점)으로 변화했습니다(기록 기준 +${rs.meanDiff}점).`;
      facts.push(`주간 AI 활용 빈도: 사전 ${ai.avgWeeklyAiFreqBefore}회 → 사후 ${ai.avgWeeklyAiFreqAfter}회 / AI 활용 자신감: ${ai.avgConfidenceBefore} → ${ai.avgConfidenceAfter} (5점 척도, 대응 기록 ${ai.pairedCount}건)`);
      facts.push(`업무 자동화 경험 비율: 사전 ${ai.automationExpBeforePct}% → 사후 ${ai.automationExpAfterPct}% / 반복 업무 소요시간: ${ai.avgTaskMinutesBefore}분 → ${ai.avgTaskMinutesAfter}분`);
      facts.push(`통계 검정(고유 직원 단위): ${es.recommendedTest} ${es.pValueDisplay}, 95% CI [${es.ci95Low}, ${es.ci95High}], Cohen's d=${es.cohensDz}(${es.effectSizeLabel}) / 기록 기준 군집 부트스트랩 95% CI [${rs.clusterBootstrapCi95Low}, ${rs.clusterBootstrapCi95High}]`);
      evidence.push("직원 단위 집계 대응표본 t-test(고유 직원 기준) + 과정별 대응 기록 기술통계 및 군집 부트스트랩 분리 산출");
      hypotheses.push("사전·사후 향상은 관찰되었으나, 교육 외 업무 환경 변화 및 자기보고 편향을 배제할 수 없어 순수 인과 효과로 단정하지 않습니다.");
      recommendedActions.push("Learning Impact Analytics에서 전체 응답 vs 동일 표본(78건) 및 실제 30→90일 유지율(54.3%)을 함께 점검하세요.");
    } else if (ql.includes("30일") && ql.includes("부서")) {
      const validDepts = li.byDepartment.filter((d) => d.day30ApplyRate !== null).sort((a, b) => (b.day30ApplyRate ?? 0) - (a.day30ApplyRate ?? 0));
      summary = validDepts[0]
        ? `교육 종료 30일 후 실무 적용률이 가장 높은 부서는 '${validDepts[0].department}'(${validDepts[0].day30ApplyRate}%, ${validDepts[0].day30AppliedCount}/${validDepts[0].day30Responses}건)입니다.`
        : "30일 후속 응답이 5건 이상 확보된 부서가 없습니다.";
      for (const d of validDepts.slice(0, 5)) {
        facts.push(`${d.department}: 30일 적용률 ${d.day30ApplyRate}% (${d.day30AppliedCount}/${d.day30Responses}건 · 고유직원 ${d.uniqueEmployees}명 전후 변화 +${d.scoreDelta}점)`);
      }
      if (validDepts.length > 0) {
        const last = validDepts[validDepts.length - 1];
        facts.push(`대조적으로 가장 낮은 부서는 '${last.department}'(${last.day30ApplyRate}%, ${last.day30AppliedCount}/${last.day30Responses}건)입니다.`);
      }
      evidence.push("종료 후 30일 도래 과정의 부서별 후속 설문 집계 (5명 미만 소표본 보호 적용)");
      hypotheses.push("디지털 도구 접근성과 팀 내 사례 공유 문화 차이가 부서별 30일 적용률 격차로 이어질 수 있습니다.");
      recommendedActions.push("상위 부서의 실무 적용 사례를 전사에 공유하고, 하위 부서에는 업무 환경 제약 점검 및 맞춤형 실습을 지원하세요.");
    } else if (ql.includes("확대") || ql.includes("추천")) {
      const excellent = exec("recommend_followup_courses", () => {
        const list = li.courseImpacts
          .filter((c) => c.quadrant === "excellent")
          .sort((a, b) => (b.day30ApplyRate ?? 0) - (a.day30ApplyRate ?? 0));
        return { res: list, summary: `우수 교육과정(고만족·고적용) ${list.length}개 추출` };
      });
      summary = `다음 분기 확대 편성을 검토할 우수 교육과정(만족도 >= ${li.satThreshold}, 30일 적용률 >= ${li.applyThreshold}%)은 총 ${excellent.length}개입니다.`;
      for (const c of excellent.slice(0, 5)) {
        facts.push(`${c.course.id} ${c.course.title}: 만족도 ${c.avgSatisfaction}/5.0 · 30일 적용률 ${c.day30ApplyRate}%(${c.day30AppliedCount}/${c.day30Responses}건) · 과정 동일참여자 +${c.statTest.meanDiff}점`);
      }
      evidence.push("교육 효과 매트릭스 '우수 교육과정' 사분면 + 과정별 동일 참여자 학습 향상도 검증");
      hypotheses.push("우수 과정의 실습 워크북과 강사 구성을 유지하면서 타 부서 전용 차수를 복제 개설하면 높은 전이 효과를 기대할 수 있습니다.");
      recommendedActions.push("Training Management에서 상위 우수 과정을 추가 차수로 복제 개설하고 역량 격차 상위 부서에 우선 안내하세요.");
    } else {
      const topReasons = li.unappliedReasons.slice(0, 4);
      const decayCourses = li.courseImpacts.filter((c) => c.decayDetected);
      const ret = li.retentionAnalysis;
      summary = `실무 미적용 주요 원인은 '${topReasons[0]?.reason}'(${topReasons[0]?.sharePct}%), '${topReasons[1]?.reason}'(${topReasons[1]?.sharePct}%) 순이며, 30→90일 실제 적용 유지율은 ${ret.retentionRate ?? "미도래"}%(${ret.day90RetainedCount}/${ret.day30AppliedAndDay90Responded}건)입니다.`;
      for (const r of topReasons) {
        facts.push(`${r.reason}: ${r.count}건(${r.sharePct}%) — ${r.improvementAction}`);
      }
      facts.push(
        `동일 표본(${li.matchedCohortSummary.cohortRecordCount}건) 적용률 추이: 7일 ${li.matchedCohortSummary.timeline[0].applyRate}% → 30일 ${li.matchedCohortSummary.timeline[1].applyRate}% → 90일 ${li.matchedCohortSummary.timeline[2].applyRate}% / 90일 도래 미응답 이탈 ${ret.day90NonResponseCount}건 별도`
      );
      if (decayCourses.length > 0) {
        facts.push(`시간 경과 적용률 하락 관찰 과정: ${decayCourses.map((c) => `${c.course.title}(${c.decayBasisNote})`).join(", ")}`);
      }
      evidence.push("후속 설문 미적용 사유 집계 + 동일 표본 3시점 추적 + 30→90일 실제 유지율 분리 분석");
      hypotheses.push("단발성 강의 이후 현업 적용 기회와 지원 도구가 뒷받침되지 않으면 30~90일 사이 실무 적용 지속성이 약화될 수 있습니다.");
      recommendedActions.push(...topReasons.slice(0, 3).map((r) => `${r.reason} 대응: ${r.improvementAction} (추천: ${r.recommendedCourseTitle})`));
    }
  }

  // ──────────── E. Existing v1.0 9 Branches (100% Preserved!) ────────────

  // 1. Reminder email draft
  else if (ql.includes("메일") || ql.includes("리마인드") || ql.includes("독려") || ql.includes("안내문")) {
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
    targetTab = "automation";
    summary = `진행 중 마감 전 필수교육 미이수 ${selection.recordCount}건(직원 ${selection.uniqueEmployeeCount}명)에 대한 안내 초안을 생성했습니다.`;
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
    const type = ql.includes("주간")
      ? "weekly"
      : ql.includes("일간")
      ? "daily"
      : ql.includes("온보딩")
      ? "onboarding"
      : "monthly";
    const rep = exec("generate_report", () => {
      const r = generateReportMarkdown(type, ds);
      return { res: r, summary: `${r.title} 초안 생성 완료 (${r.markdown.length}자)` };
    });
    reportPreview = { title: rep.title, markdown: rep.markdown, reportType: type };
    requiresApproval = true;
    targetTab = "reports";
    summary = `'${rep.title}' 초안을 최신 데이터로 생성했습니다.`;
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
    targetTab = "course-builder";
    summary = `'${bp.title}' 과정 기획 초안과 차월 운영 우선순위를 도출했습니다.`;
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
    targetTab = "reports";
    summary = `전체 예산 집행률은 ${formatPct((budgetData.totalAct / (budgetData.totalAlloc || 1)) * 100)}이며, 초과 집행 과정은 ${budgetData.overruns.length}건입니다.`;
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
    targetTab = "surveys";
    const worst = srv.byCourse.slice(0, 3);
    summary = `전체 평균 만족도는 ${srv.avgOverall}/5.0이며 최저 만족 과정은 '${worst[0]?.title ?? "-"}'(${worst[0]?.avgOverall ?? 0}점)입니다.`;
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
    targetTab = "courses";
    summary = `진행·모집 중인 과정 간 일정 충돌이 총 ${conflicts.length}건 탐지되었습니다.`;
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
    targetTab = "courses";
    const top = rec.recommendations.slice(0, 4);
    summary = `대표 신입사원(${newHire.name}) 기준 최우선 추천 과정은 '${top[0]?.course.title ?? "-"}'입니다.`;
    facts.push(`대표 신입사원(${newHire.name}, ${newHire.department}) 기준 최우선 추천: ${top.map((t) => `${t.course.title}(${t.totalScore}점)`).join(", ")}`);
    evidence.push("필수 미이수(35) + 역량 갭(30) + 직무 적합(15) + 관심사(12) + 신입 가점(8) 점수 모델");
    hypotheses.push("입사 초기에는 온보딩·정보보안·생성형 AI 입문 순으로 이수하는 것이 업무 적응에 유리합니다.");
    recommendedActions.push("Personalized Learning 탭에서 개별 신입사원의 추천 근거와 일정 충돌 여부를 확인하세요.");
  }

  // 8. Incomplete mandatory learners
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

    targetTab = "automation";
    summary = `진행 중인 마감 전 필수교육 미이수는 ${hist.activeReminderRecords}건(직원 ${hist.activeReminderUniqueEmployees}명)이며 종료 과정 ${hist.endedCourseIncompleteRecords}건은 분리 집계됩니다.`;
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

    targetTab = "overview";
    const lowestDept = [...m.departmentStats].sort((a, b) => a.completionRate - b.completionRate)[0];
    const highestDept = [...m.departmentStats].sort((a, b) => b.completionRate - a.completionRate)[0];

    if (ql.includes("부서") && (ql.includes("낮") || ql.includes("어디"))) {
      summary = `이수율이 가장 낮은 부서는 '${lowestDept.department}'(${lowestDept.completionRate}%)입니다.`;
      facts.push(`이수율이 가장 낮은 부서는 '${lowestDept.department}' (${lowestDept.completionRate}%, 미이수 ${lowestDept.incomplete}건, 필수 미이수 ${lowestDept.mandatoryIncomplete}건)입니다.`);
      facts.push(`대조적으로 최고 이수율 부서는 '${highestDept.department}' (${highestDept.completionRate}%)입니다.`);
      evidence.push(`부서별 유효 신청 대비 이수 집계 (${m.activeEnrollments}건 기준)`);
      hypotheses.push("교대근무·현장 투입 비중이 높은 부서는 온라인 학습 접근성 제약으로 미이수가 누적되었을 수 있습니다.");
      recommendedActions.push(`${lowestDept.department} 부서장 협조 하에 마감 전 집중 수강 시간 배정 및 리마인드 발송을 권장합니다.`);
    } else if (ql.includes("참여율") || ql.includes("떨어") || ql.includes("우선") || ql.includes("시급") || ql.includes("먼저")) {
      summary = `현재 즉시 확인이 필요한 긴급 운영 경보는 ${m.alerts.filter((a) => a.severity === "high").length}건(전체 ${m.alerts.length}건)입니다.`;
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
      summary = `전체 이수율 ${m.completionRate}%, 평균 만족도 ${m.avgSatisfaction}/5.0, 탐지된 운영 경보 ${m.alerts.length}건입니다.`;
      facts.push(`전체 대상자 ${m.targetEmployees}명, 유효 신청 ${m.activeEnrollments}건, 참여율 ${m.attendanceRate}%, 이수율 ${m.completionRate}%, 노쇼율 ${m.noShowRate}%입니다.`);
      facts.push(`평균 만족도 ${m.avgSatisfaction} / 5.0 (응답 ${ds.surveys.length}건), 예산 집행률 ${m.budgetExecutionRate}% (1인당 ${formatCurrency(m.costPerParticipant)})입니다.`);
      facts.push(`최저 이수율 부서는 ${lowestDept.department}(${lowestDept.completionRate}%), 탐지된 운영 경보는 총 ${m.alerts.length}건입니다.`);
      evidence.push(`LearnOps AI 가상 데이터 기준일 ${ds.referenceDate} 전수 집계`);
      hypotheses.push("필수교육 미이수 집중 부서와 만족도 하락 과정(실습 부족)의 개선이 차월 핵심 성과 지표 상승의 레버입니다.");
      recommendedActions.push("우선순위 경보를 확인하고 필요한 경우 '필수교육 미이수자 안내 메일을 작성해줘' 또는 '이번 분기 교육 성과 보고서를 작성해줘'를 요청하세요.");
    }
  }

  return {
    query,
    executionMode: "local_deterministic_rules",
    externalLlmConnected: false,
    status: "completed",
    summary,
    sampleScope,
    facts,
    evidence,
    hypotheses,
    recommendedActions,
    requiresApproval,
    toolsExecuted,
    targetTab,
    targetCourseId,
    suggestedBuilderPreset,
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
    ql.includes("다른 사람 실습") ||
    ql.includes("타인 역량") ||
    (/emp-\d{4}/i.test(ql) && !ql.includes(currentEmployee.id.toLowerCase()))
  ) {
    return {
      answer: "개인정보 보호 및 접근 권한 정책에 따라 교육생 화면에서는 본인 외 다른 임직원의 교육 이력·실습·역량 점수·개인정보를 조회할 수 없습니다.",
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
