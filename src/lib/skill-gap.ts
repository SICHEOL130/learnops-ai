import { CourseBuilderInput } from "./course-builder";
import {
  COMPETENCY_LIST,
  CompetencyAssessment,
  CompetencyName,
  Course,
  Department,
  Employee,
  LearnOpsDataset,
  Rank,
  SkillGapWeights,
} from "./types";

export const DEFAULT_SKILL_GAP_WEIGHTS: SkillGapWeights = {
  gapScore: 30,
  underTargetRatio: 25,
  roleImportance: 20,
  strategicPriority: 15,
  completionDeficit: 10,
};

export const ALL_DEPARTMENTS: Department[] = [
  "경영지원",
  "인사",
  "재무",
  "연구개발",
  "생산",
  "안전환경",
  "IT",
  "영업",
  "마케팅",
];

export const ALL_RANKS: Rank[] = ["사원", "선임", "책임", "수석", "팀장"];

export interface PriorityFormulaBreakdown {
  avgShortfallRaw: number; // >= 0 (never negative)
  underTargetRatioRaw: number; // 0-100%
  roleImportanceRaw: number; // 1-5
  strategicPriorityRaw: number; // 1-5
  completionDeficitRaw: number; // 0-100%
  normGap: number;
  normUnderTarget: number;
  normImportance: number;
  normStrategic: number;
  normCompletionDeficit: number;
  normalizedWeights: {
    gapScore: number;
    underTargetRatio: number;
    roleImportance: number;
    strategicPriority: number;
    completionDeficit: number;
  };
}

export interface DeptCompetencyCell {
  department: Department;
  competency: CompetencyName;
  totalEmployees: number;
  assessedCount: number;
  unassessedCount: number;
  avgCurrent: number | null;
  avgTarget: number;
  signedDiff: number | null; // current - target
  avgShortfall: number; // mean of max(0, target - current) among assessed ONLY
  underTargetCount: number; // strictly assessed & current < target
  underTargetRatio: number; // % of assessed
  prevAvgCurrent: number | null;
  deltaFromPrev: number | null;
  roleImportance: number;
  strategicPriority: number;
  relatedCourseCompletionRate: number;
  priorityScore: number;
  breakdown: PriorityFormulaBreakdown;
  underTargetEmployeeIds: string[];
  recommendedCourses: Course[];
  dynamicSummary: string;
}

export interface CompetencyRankingItem {
  competency: CompetencyName;
  assessedCount: number;
  unassessedCount: number;
  avgCurrent: number;
  avgTarget: number;
  avgShortfall: number;
  underTargetCount: number;
  underTargetRatio: number;
  priorityScore: number;
  topAffectedDept: Department;
  recommendedCourses: Course[];
}

export interface DeptSkillSummary {
  department: Department;
  totalEmployees: number;
  assessedEmployees: number;
  unassessedEmployees: number;
  avgCurrent: number;
  avgTarget: number;
  avgShortfall: number;
  fulfillmentRate: number; // % of assessed competency pairs meeting target
  needScore: number; // avg priority score
  weakestCompetency: CompetencyName;
  weakestGap: number;
  deltaFromPrev: number | null;
}

export interface QuarterlySkillPoint {
  period: string;
  assessedEmployees: number;
  overallAvg: number;
  aiAvg: number;
  dataAvg: number;
  leadershipAvg: number;
}

export interface RankSkillDistribution {
  rank: Rank;
  totalEmployees: number;
  assessedEmployees: number;
  avgCurrent: number;
  avgTarget: number;
  avgShortfall: number;
  fulfillmentRate: number;
  weakestCompetency: CompetencyName;
}

export interface EmployeeSkillProfile {
  employee: Employee;
  hasAssessment: boolean;
  latestPeriod: string | null;
  assessedDate: string | null;
  items: {
    competency: CompetencyName;
    current: number | null;
    target: number;
    shortfall: number; // >= 0
    metTarget: boolean | null;
    prevScore: number | null;
    delta: number | null;
    importance: number;
  }[];
  strengths: { competency: CompetencyName; current: number; target: number; margin: number }[];
  weaknesses: { competency: CompetencyName; current: number; target: number; shortfall: number }[];
  completedCourseTitles: string[];
  recommendedCourses: { course: Course; matchedCompetencies: CompetencyName[]; reason: string }[];
  roadmap: { step: number; phase: string; competency: CompetencyName; targetCourseTitle: string; goal: string }[];
}

export interface SkillGapAnalysisResult {
  latestPeriod: string;
  prevPeriod: string | null;
  weights: SkillGapWeights;
  orgSummary: {
    totalEmployees: number;
    assessedEmployees: number;
    unassessedEmployees: number;
    avgCurrent: number;
    avgTarget: number;
    fulfillmentRate: number;
    topPriorityCompetency: CompetencyName;
    topPriorityDept: Department;
    topPriorityScore: number;
    deltaFromPrev: number | null;
  };
  heatmap: DeptCompetencyCell[];
  radarData: { competency: CompetencyName; current: number; target: number; shortfall: number }[];
  competencyRanking: CompetencyRankingItem[];
  departmentSummary: DeptSkillSummary[];
  quarterlyTrend: QuarterlySkillPoint[];
  rankDistribution: RankSkillDistribution[];
  topPriorities: DeptCompetencyCell[];
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function getLatestAssessmentMap(
  assessments: CompetencyAssessment[],
  targetPeriod: string
): Map<string, CompetencyAssessment> {
  const map = new Map<string, CompetencyAssessment>();
  for (const a of assessments) {
    if (a.period !== targetPeriod) continue;
    const prev = map.get(a.employeeId);
    if (!prev || a.assessedDate >= prev.assessedDate) {
      map.set(a.employeeId, a);
    }
  }
  return map;
}

export function normalizeSkillGapWeights(w: SkillGapWeights) {
  const safe = {
    gapScore: Math.max(0, Number.isFinite(w.gapScore) ? w.gapScore : 0),
    underTargetRatio: Math.max(0, Number.isFinite(w.underTargetRatio) ? w.underTargetRatio : 0),
    roleImportance: Math.max(0, Number.isFinite(w.roleImportance) ? w.roleImportance : 0),
    strategicPriority: Math.max(0, Number.isFinite(w.strategicPriority) ? w.strategicPriority : 0),
    completionDeficit: Math.max(0, Number.isFinite(w.completionDeficit) ? w.completionDeficit : 0),
  };
  const sum =
    safe.gapScore +
    safe.underTargetRatio +
    safe.roleImportance +
    safe.strategicPriority +
    safe.completionDeficit;
  if (sum <= 0) {
    return { gapScore: 0.3, underTargetRatio: 0.25, roleImportance: 0.2, strategicPriority: 0.15, completionDeficit: 0.1 };
  }
  return {
    gapScore: safe.gapScore / sum,
    underTargetRatio: safe.underTargetRatio / sum,
    roleImportance: safe.roleImportance / sum,
    strategicPriority: safe.strategicPriority / sum,
    completionDeficit: safe.completionDeficit / sum,
  };
}

export function computePriorityScore(
  avgShortfallRaw: number,
  underTargetRatioRaw: number,
  roleImportanceRaw: number,
  strategicPriorityRaw: number,
  completionDeficitRaw: number,
  weights: SkillGapWeights
): { score: number; breakdown: PriorityFormulaBreakdown } {
  const safeShortfall = Math.max(0, avgShortfallRaw);
  const normGap = Math.min(100, (safeShortfall / 35) * 100);
  const normUnderTarget = Math.max(0, Math.min(100, underTargetRatioRaw));
  const normImportance = Math.max(0, Math.min(100, ((roleImportanceRaw - 1) / 4) * 100));
  const normStrategic = Math.max(0, Math.min(100, ((strategicPriorityRaw - 1) / 4) * 100));
  const normCompletionDeficit = Math.max(0, Math.min(100, completionDeficitRaw));

  const nw = normalizeSkillGapWeights(weights);
  // If nobody has a shortfall (shortfall === 0 & underTargetRatio === 0), priority should reflect minimal urgency
  const rawScore =
    normGap * nw.gapScore +
    normUnderTarget * nw.underTargetRatio +
    normImportance * nw.roleImportance +
    normStrategic * nw.strategicPriority +
    normCompletionDeficit * nw.completionDeficit;

  return {
    score: round1(rawScore),
    breakdown: {
      avgShortfallRaw: round1(safeShortfall),
      underTargetRatioRaw: round1(underTargetRatioRaw),
      roleImportanceRaw: round1(roleImportanceRaw),
      strategicPriorityRaw: round1(strategicPriorityRaw),
      completionDeficitRaw: round1(completionDeficitRaw),
      normGap: round1(normGap),
      normUnderTarget: round1(normUnderTarget),
      normImportance: round1(normImportance),
      normStrategic: round1(normStrategic),
      normCompletionDeficit: round1(normCompletionDeficit),
      normalizedWeights: {
        gapScore: Math.round(nw.gapScore * 1000) / 10,
        underTargetRatio: Math.round(nw.underTargetRatio * 1000) / 10,
        roleImportance: Math.round(nw.roleImportance * 1000) / 10,
        strategicPriority: Math.round(nw.strategicPriority * 1000) / 10,
        completionDeficit: Math.round(nw.completionDeficit * 1000) / 10,
      },
    },
  };
}

export function analyzeSkillGaps(
  ds: LearnOpsDataset,
  options?: {
    department?: Department | "전체";
    rank?: Rank | "전체";
    weights?: SkillGapWeights;
  }
): SkillGapAnalysisResult {
  const deptFilter = options?.department ?? "전체";
  const rankFilter = options?.rank ?? "전체";
  const weights = options?.weights ?? ds.skillGapWeights ?? DEFAULT_SKILL_GAP_WEIGHTS;

  const periods = Array.from(new Set((ds.competencyAssessments ?? []).map((a) => a.period))).sort();
  const latestPeriod = periods[periods.length - 1] ?? "2026-Q4";
  const prevPeriod = periods.length >= 2 ? periods[periods.length - 2] : null;

  const latestMap = getLatestAssessmentMap(ds.competencyAssessments ?? [], latestPeriod);
  const prevMap = prevPeriod ? getLatestAssessmentMap(ds.competencyAssessments ?? [], prevPeriod) : new Map<string, CompetencyAssessment>();

  const targetMap = new Map<string, { targetScore: number; importance: number; strategicPriority: number }>();
  for (const t of ds.competencyTargets ?? []) {
    targetMap.set(`${t.department}::${t.rank}::${t.competency}`, {
      targetScore: t.targetScore,
      importance: t.importance,
      strategicPriority: t.strategicPriority,
    });
  }

  const activeEmployees = ds.employees.filter(
    (e) =>
      e.isActive !== false &&
      (deptFilter === "전체" || e.department === deptFilter) &&
      (rankFilter === "전체" || e.rank === rankFilter)
  );

  // Pre-compute related courses per competency
  const coursesByComp = new Map<CompetencyName, Course[]>();
  for (const comp of COMPETENCY_LIST) {
    const matched = ds.courses.filter((c) => c.linkedCompetencies?.includes(comp));
    coursesByComp.set(comp, matched);
  }

  // Enrollment completion lookup by employeeId::courseId
  const completedSet = new Set(
    ds.enrollments.filter((e) => e.completionStatus === "이수").map((e) => `${e.employeeId}::${e.courseId}`)
  );

  const scopedDepts = deptFilter === "전체" ? ALL_DEPARTMENTS : [deptFilter];
  const heatmap: DeptCompetencyCell[] = [];

  for (const dept of scopedDepts) {
    const deptEmps = activeEmployees.filter((e) => e.department === dept);
    for (const comp of COMPETENCY_LIST) {
      let assessedCount = 0;
      let sumCurrent = 0;
      let sumTargetAssessed = 0;
      let sumTargetAll = 0;
      let sumShortfall = 0;
      let underTargetCount = 0;
      let sumImp = 0;
      let sumStrat = 0;
      let prevCount = 0;
      let prevSum = 0;
      const underIds: string[] = [];

      const relCourses = coursesByComp.get(comp) ?? [];
      let completedRelCount = 0;

      for (const emp of deptEmps) {
        const tgt = targetMap.get(`${emp.department}::${emp.rank}::${comp}`) ?? {
          targetScore: 70,
          importance: 3,
          strategicPriority: 3,
        };
        sumTargetAll += tgt.targetScore;
        sumImp += tgt.importance;
        sumStrat += tgt.strategicPriority;

        if (relCourses.some((c) => completedSet.has(`${emp.id}::${c.id}`))) {
          completedRelCount++;
        }

        const prevA = prevMap.get(emp.id);
        const prevVal = prevA?.scores?.[comp];
        if (typeof prevVal === "number" && Number.isFinite(prevVal)) {
          prevSum += prevVal;
          prevCount++;
        }

        const latestA = latestMap.get(emp.id);
        const curVal = latestA?.scores?.[comp];
        // CRITICAL: Employees with NO assessment score are NEVER classified as under-target!
        if (typeof curVal !== "number" || !Number.isFinite(curVal)) {
          continue;
        }
        assessedCount++;
        sumCurrent += curVal;
        sumTargetAssessed += tgt.targetScore;
        const sf = Math.max(0, tgt.targetScore - curVal);
        sumShortfall += sf;
        if (curVal < tgt.targetScore) {
          underTargetCount++;
          underIds.push(emp.id);
        }
      }

      const unassessedCount = deptEmps.length - assessedCount;
      const avgCurrent = assessedCount > 0 ? round1(sumCurrent / assessedCount) : null;
      const avgTarget =
        assessedCount > 0
          ? round1(sumTargetAssessed / assessedCount)
          : deptEmps.length > 0
          ? round1(sumTargetAll / deptEmps.length)
          : 70;
      const signedDiff = avgCurrent !== null ? round1(avgCurrent - avgTarget) : null;
      const avgShortfall = assessedCount > 0 ? round1(sumShortfall / assessedCount) : 0;
      const underTargetRatio = assessedCount > 0 ? round1((underTargetCount / assessedCount) * 100) : 0;
      const prevAvgCurrent = prevCount > 0 ? round1(prevSum / prevCount) : null;
      const deltaFromPrev =
        avgCurrent !== null && prevAvgCurrent !== null ? round1(avgCurrent - prevAvgCurrent) : null;
      const avgImp = deptEmps.length > 0 ? round1(sumImp / deptEmps.length) : 3;
      const avgStrat = deptEmps.length > 0 ? round1(sumStrat / deptEmps.length) : 3;
      const relCompRate = deptEmps.length > 0 ? round1((completedRelCount / deptEmps.length) * 100) : 0;
      const compDeficit = round1(100 - relCompRate);

      const { score: priorityScore, breakdown } =
        assessedCount > 0
          ? computePriorityScore(avgShortfall, underTargetRatio, avgImp, avgStrat, compDeficit, weights)
          : {
              score: 0,
              breakdown: computePriorityScore(0, 0, avgImp, avgStrat, compDeficit, weights).breakdown,
            };

      const recommended = relCourses
        .filter((c) => c.targetDepartments.length === 0 || c.targetDepartments.includes(dept))
        .sort((a, b) => (a.status === "종료" ? 1 : 0) - (b.status === "종료" ? 1 : 0))
        .slice(0, 3);

      const dynamicSummary =
        assessedCount === 0
          ? `${dept} 부서의 '${comp}' 역량 평가 데이터가 아직 등록되지 않아 교육 부족 여부를 산정하지 않았습니다.`
          : signedDiff !== null && signedDiff < 0
          ? `${dept} 부서의 '${comp}' 평균 역량은 ${avgCurrent}점으로 목표(${avgTarget}점)보다 ${Math.abs(signedDiff)}점 낮으며, 평가 참여자(${assessedCount}명) 중 ${underTargetRatio}%(${underTargetCount}명)가 목표에 미도달했습니다. ${recommended[0] ? `'${recommended[0].title}' 또는 맞춤 실습 과정 개설을 검토하세요.` : "신규 실습형 교육과정 기획을 검토하세요."}`
          : `${dept} 부서의 '${comp}' 평균 역량은 ${avgCurrent}점으로 목표(${avgTarget}점)를 충족하고 있습니다(미도달 인원 ${underTargetCount}명 · ${underTargetRatio}%).`;

      heatmap.push({
        department: dept,
        competency: comp,
        totalEmployees: deptEmps.length,
        assessedCount,
        unassessedCount,
        avgCurrent,
        avgTarget,
        signedDiff,
        avgShortfall,
        underTargetCount,
        underTargetRatio,
        prevAvgCurrent,
        deltaFromPrev,
        roleImportance: avgImp,
        strategicPriority: avgStrat,
        relatedCourseCompletionRate: relCompRate,
        priorityScore,
        breakdown,
        underTargetEmployeeIds: underIds,
        recommendedCourses: recommended,
        dynamicSummary,
      });
    }
  }

  // Competency-level aggregation (radar & ranking)
  const competencyRanking: CompetencyRankingItem[] = COMPETENCY_LIST.map((comp) => {
    const cells = heatmap.filter((c) => c.competency === comp);
    const totalAssessed = cells.reduce((a, c) => a + c.assessedCount, 0);
    const totalUnassessed = cells.reduce((a, c) => a + c.unassessedCount, 0);
    const weightedCur =
      totalAssessed > 0
        ? round1(cells.reduce((a, c) => a + (c.avgCurrent ?? 0) * c.assessedCount, 0) / totalAssessed)
        : 0;
    const weightedTgt =
      totalAssessed > 0
        ? round1(cells.reduce((a, c) => a + c.avgTarget * c.assessedCount, 0) / totalAssessed)
        : 70;
    const weightedSf =
      totalAssessed > 0
        ? round1(cells.reduce((a, c) => a + c.avgShortfall * c.assessedCount, 0) / totalAssessed)
        : 0;
    const underCnt = cells.reduce((a, c) => a + c.underTargetCount, 0);
    const underRatio = totalAssessed > 0 ? round1((underCnt / totalAssessed) * 100) : 0;
    const avgImp = cells.length ? cells.reduce((a, c) => a + c.roleImportance, 0) / cells.length : 3;
    const avgStrat = cells.length ? cells.reduce((a, c) => a + c.strategicPriority, 0) / cells.length : 3;
    const avgCompRate = cells.length ? cells.reduce((a, c) => a + c.relatedCourseCompletionRate, 0) / cells.length : 0;
    const { score } = computePriorityScore(weightedSf, underRatio, avgImp, avgStrat, 100 - avgCompRate, weights);
    const worstCell = [...cells].sort((a, b) => b.priorityScore - a.priorityScore)[0];
    return {
      competency: comp,
      assessedCount: totalAssessed,
      unassessedCount: totalUnassessed,
      avgCurrent: weightedCur,
      avgTarget: weightedTgt,
      avgShortfall: weightedSf,
      underTargetCount: underCnt,
      underTargetRatio: underRatio,
      priorityScore: score,
      topAffectedDept: worstCell?.department ?? "인사",
      recommendedCourses: (coursesByComp.get(comp) ?? []).slice(0, 3),
    };
  }).sort((a, b) => b.priorityScore - a.priorityScore);

  const radarData = COMPETENCY_LIST.map((comp) => {
    const r = competencyRanking.find((x) => x.competency === comp)!;
    return { competency: comp, current: r.avgCurrent, target: r.avgTarget, shortfall: r.avgShortfall };
  });

  // Department summary (weighted average by assessedCount to match orgSummary)
  const departmentSummary: DeptSkillSummary[] = scopedDepts
    .map((dept) => {
      const cells = heatmap.filter((c) => c.department === dept);
      const deptEmps = activeEmployees.filter((e) => e.department === dept);
      const assessedEmps = deptEmps.filter((e) => latestMap.has(e.id)).length;
      const validCells = cells.filter((c) => c.assessedCount > 0);
      const totalPairs = validCells.reduce((a, c) => a + c.assessedCount, 0);
      const avgCur =
        totalPairs > 0
          ? round1(validCells.reduce((a, c) => a + (c.avgCurrent ?? 0) * c.assessedCount, 0) / totalPairs)
          : 0;
      const avgTgt =
        totalPairs > 0
          ? round1(validCells.reduce((a, c) => a + c.avgTarget * c.assessedCount, 0) / totalPairs)
          : 70;
      const avgSf =
        totalPairs > 0
          ? round1(validCells.reduce((a, c) => a + c.avgShortfall * c.assessedCount, 0) / totalPairs)
          : 0;
      const metPairs = validCells.reduce((a, c) => a + (c.assessedCount - c.underTargetCount), 0);
      const fulfillmentRate = totalPairs > 0 ? round1((metPairs / totalPairs) * 100) : 0;
      const needScore = validCells.length
        ? round1(validCells.reduce((a, c) => a + c.priorityScore, 0) / validCells.length)
        : 0;
      const weakest = [...validCells].sort((a, b) => b.avgShortfall - a.avgShortfall)[0];
      const deltaCells = validCells.filter((c) => c.deltaFromPrev !== null);
      const deltaWeight = deltaCells.reduce((a, c) => a + c.assessedCount, 0);
      const deltaFromPrev =
        deltaWeight > 0
          ? round1(deltaCells.reduce((a, c) => a + (c.deltaFromPrev ?? 0) * c.assessedCount, 0) / deltaWeight)
          : null;

      return {
        department: dept,
        totalEmployees: deptEmps.length,
        assessedEmployees: assessedEmps,
        unassessedEmployees: deptEmps.length - assessedEmps,
        avgCurrent: avgCur,
        avgTarget: avgTgt,
        avgShortfall: avgSf,
        fulfillmentRate,
        needScore,
        weakestCompetency: weakest?.competency ?? "업무 자동화",
        weakestGap: weakest?.avgShortfall ?? 0,
        deltaFromPrev,
      };
    })
    .sort((a, b) => b.needScore - a.needScore);

  // Quarterly trend across periods
  const aiComps: CompetencyName[] = ["생성형 AI 활용 능력", "프롬프트 설계", "AI 에이전트 활용", "업무 자동화"];
  const dataComps: CompetencyName[] = ["데이터 분석", "Excel 활용", "데이터 시각화"];
  const leadComps: CompetencyName[] = ["리더십", "커뮤니케이션", "문제 해결"];
  const empIdSet = new Set(activeEmployees.map((e) => e.id));

  const quarterlyTrend: QuarterlySkillPoint[] = periods.map((p) => {
    const pMap = getLatestAssessmentMap(ds.competencyAssessments ?? [], p);
    let empCnt = 0;
    const allVals: number[] = [];
    const aiVals: number[] = [];
    const dataVals: number[] = [];
    const leadVals: number[] = [];
    for (const [eid, asm] of pMap.entries()) {
      if (!empIdSet.has(eid)) continue;
      empCnt++;
      for (const comp of COMPETENCY_LIST) {
        const v = asm.scores[comp];
        if (typeof v !== "number") continue;
        allVals.push(v);
        if (aiComps.includes(comp)) aiVals.push(v);
        if (dataComps.includes(comp)) dataVals.push(v);
        if (leadComps.includes(comp)) leadVals.push(v);
      }
    }
    const mean = (arr: number[]) => (arr.length ? round1(arr.reduce((a, b) => a + b, 0) / arr.length) : 0);
    return {
      period: p,
      assessedEmployees: empCnt,
      overallAvg: mean(allVals),
      aiAvg: mean(aiVals),
      dataAvg: mean(dataVals),
      leadershipAvg: mean(leadVals),
    };
  });

  // Rank distribution
  const scopedRanks = rankFilter === "전체" ? ALL_RANKS : [rankFilter];
  const rankDistribution: RankSkillDistribution[] = scopedRanks.map((rank) => {
    const rEmps = activeEmployees.filter((e) => e.rank === rank);
    let assessedEmps = 0;
    let sumCur = 0;
    let sumTgt = 0;
    let sumSf = 0;
    let totalPairs = 0;
    let metPairs = 0;
    const compSf = new Map<CompetencyName, { sum: number; cnt: number }>();

    for (const emp of rEmps) {
      const a = latestMap.get(emp.id);
      if (!a) continue;
      assessedEmps++;
      for (const comp of COMPETENCY_LIST) {
        const v = a.scores[comp];
        if (typeof v !== "number") continue;
        const tgt = targetMap.get(`${emp.department}::${emp.rank}::${comp}`)?.targetScore ?? 70;
        const sf = Math.max(0, tgt - v);
        sumCur += v;
        sumTgt += tgt;
        sumSf += sf;
        totalPairs++;
        if (v >= tgt) metPairs++;
        const prev = compSf.get(comp) ?? { sum: 0, cnt: 0 };
        compSf.set(comp, { sum: prev.sum + sf, cnt: prev.cnt + 1 });
      }
    }
    let weakest: CompetencyName = "업무 자동화";
    let maxSf = -1;
    for (const [c, stat] of compSf.entries()) {
      const avg = stat.cnt ? stat.sum / stat.cnt : 0;
      if (avg > maxSf) {
        maxSf = avg;
        weakest = c;
      }
    }
    return {
      rank,
      totalEmployees: rEmps.length,
      assessedEmployees: assessedEmps,
      avgCurrent: totalPairs ? round1(sumCur / totalPairs) : 0,
      avgTarget: totalPairs ? round1(sumTgt / totalPairs) : 70,
      avgShortfall: totalPairs ? round1(sumSf / totalPairs) : 0,
      fulfillmentRate: totalPairs ? round1((metPairs / totalPairs) * 100) : 0,
      weakestCompetency: weakest,
    };
  });

  const topPriorities = [...heatmap]
    .filter((c) => c.assessedCount > 0 && c.underTargetCount > 0)
    .sort((a, b) => b.priorityScore - a.priorityScore);

  const assessedEmployeesTotal = activeEmployees.filter((e) => latestMap.has(e.id)).length;
  const totalPairsOrg = heatmap.reduce((a, c) => a + c.assessedCount, 0);
  const metPairsOrg = heatmap.reduce((a, c) => a + (c.assessedCount - c.underTargetCount), 0);
  const orgAvgCur =
    totalPairsOrg > 0
      ? round1(heatmap.reduce((a, c) => a + (c.avgCurrent ?? 0) * c.assessedCount, 0) / totalPairsOrg)
      : 0;
  const orgAvgTgt =
    totalPairsOrg > 0
      ? round1(heatmap.reduce((a, c) => a + c.avgTarget * c.assessedCount, 0) / totalPairsOrg)
      : 70;
  const latestTrend = quarterlyTrend[quarterlyTrend.length - 1];
  const prevTrend = quarterlyTrend.length >= 2 ? quarterlyTrend[quarterlyTrend.length - 2] : null;
  const orgDelta =
    latestTrend && prevTrend ? round1(latestTrend.overallAvg - prevTrend.overallAvg) : null;

  return {
    latestPeriod,
    prevPeriod,
    weights,
    orgSummary: {
      totalEmployees: activeEmployees.length,
      assessedEmployees: assessedEmployeesTotal,
      unassessedEmployees: activeEmployees.length - assessedEmployeesTotal,
      avgCurrent: orgAvgCur,
      avgTarget: orgAvgTgt,
      fulfillmentRate: totalPairsOrg > 0 ? round1((metPairsOrg / totalPairsOrg) * 100) : 0,
      topPriorityCompetency: topPriorities[0]?.competency ?? competencyRanking[0]?.competency ?? "업무 자동화",
      topPriorityDept: topPriorities[0]?.department ?? "인사",
      topPriorityScore: topPriorities[0]?.priorityScore ?? 0,
      deltaFromPrev: orgDelta,
    },
    heatmap,
    radarData,
    competencyRanking,
    departmentSummary,
    quarterlyTrend,
    rankDistribution,
    topPriorities: topPriorities.slice(0, 15),
  };
}

export function analyzeEmployeeSkillProfile(
  ds: LearnOpsDataset,
  employeeId: string
): EmployeeSkillProfile | null {
  const emp = ds.employees.find((e) => e.id === employeeId);
  if (!emp) return null;

  const periods = Array.from(new Set((ds.competencyAssessments ?? []).map((a) => a.period))).sort();
  const latestPeriod = periods[periods.length - 1] ?? "2026-Q4";
  const prevPeriod = periods.length >= 2 ? periods[periods.length - 2] : null;

  const myLatest = getLatestAssessmentMap(ds.competencyAssessments ?? [], latestPeriod).get(emp.id);
  const myPrev = prevPeriod ? getLatestAssessmentMap(ds.competencyAssessments ?? [], prevPeriod).get(emp.id) : undefined;

  const targetMap = new Map(
    (ds.competencyTargets ?? [])
      .filter((t) => t.department === emp.department && t.rank === emp.rank)
      .map((t) => [t.competency, t])
  );

  const items = COMPETENCY_LIST.map((comp) => {
    const t = targetMap.get(comp) ?? { targetScore: 70, importance: 3 };
    const cur = myLatest?.scores?.[comp];
    const hasCur = typeof cur === "number" && Number.isFinite(cur);
    const prev = myPrev?.scores?.[comp];
    const hasPrev = typeof prev === "number" && Number.isFinite(prev);
    const sf = hasCur ? Math.max(0, t.targetScore - cur) : 0;
    return {
      competency: comp,
      current: hasCur ? cur : null,
      target: t.targetScore,
      shortfall: sf,
      metTarget: hasCur ? cur >= t.targetScore : null,
      prevScore: hasPrev ? prev : null,
      delta: hasCur && hasPrev ? round1(cur - prev) : null,
      importance: t.importance,
    };
  });

  const assessedItems = items.filter((i) => i.current !== null);
  const strengths = assessedItems
    .filter((i) => (i.current ?? 0) >= i.target)
    .map((i) => ({
      competency: i.competency,
      current: i.current!,
      target: i.target,
      margin: round1(i.current! - i.target),
    }))
    .sort((a, b) => b.margin - a.margin)
    .slice(0, 4);

  const weaknesses = assessedItems
    .filter((i) => i.shortfall > 0)
    .map((i) => ({
      competency: i.competency,
      current: i.current!,
      target: i.target,
      shortfall: i.shortfall,
    }))
    .sort((a, b) => b.shortfall - a.shortfall)
    .slice(0, 4);

  const completedIds = new Set(
    ds.enrollments.filter((e) => e.employeeId === emp.id && e.completionStatus === "이수").map((e) => e.courseId)
  );
  const completedCourseTitles = ds.courses.filter((c) => completedIds.has(c.id)).map((c) => c.title);

  const weakSet = new Set(weaknesses.map((w) => w.competency));
  const recommendedCourses = ds.courses
    .filter((c) => !completedIds.has(c.id) && c.status !== "종료")
    .map((c) => {
      const matched = (c.linkedCompetencies ?? []).filter((comp) => weakSet.has(comp));
      return {
        course: c,
        matchedCompetencies: matched,
        reason:
          matched.length > 0
            ? `보완 필요 역량(${matched.join(", ")}) 직접 연계`
            : `${emp.department} 직무 역량 보완 권장`,
      };
    })
    .filter((x) => x.matchedCompetencies.length > 0)
    .sort((a, b) => b.matchedCompetencies.length - a.matchedCompetencies.length)
    .slice(0, 5);

  const roadmap = weaknesses.slice(0, 3).map((w, idx) => {
    const matchCourse =
      ds.courses.find(
        (c) => !completedIds.has(c.id) && c.linkedCompetencies?.includes(w.competency) && c.status !== "종료"
      ) ?? ds.courses.find((c) => c.linkedCompetencies?.includes(w.competency));
    return {
      step: idx + 1,
      phase: idx === 0 ? "1단계 (즉시 보완)" : idx === 1 ? "2단계 (실습 심화)" : "3단계 (현업 정착)",
      competency: w.competency,
      targetCourseTitle: matchCourse ? matchCourse.title : `${w.competency} 맞춤형 실습 워크숍 (신규 기획 권장)`,
      goal: `현재 ${w.current}점 → 목표 ${w.target}점 (+${w.shortfall}점 보완)`,
    };
  });

  return {
    employee: emp,
    hasAssessment: Boolean(myLatest && assessedItems.length > 0),
    latestPeriod: myLatest ? latestPeriod : null,
    assessedDate: myLatest?.assessedDate ?? null,
    items,
    strengths,
    weaknesses,
    completedCourseTitles,
    recommendedCourses,
    roadmap,
  };
}

export function buildCoursePresetFromSkillGap(cell: DeptCompetencyCell): CourseBuilderInput {
  const isAi =
    cell.competency.includes("AI") ||
    cell.competency.includes("프롬프트") ||
    cell.competency.includes("자동화");
  const isData =
    cell.competency.includes("데이터") || cell.competency.includes("Excel");
  return {
    topic: `${cell.department} 맞춤형 ${cell.competency} 실무 실습`,
    purpose: `${cell.department} 부서의 '${cell.competency}' 역량 격차(목표 대비 -${cell.avgShortfall}점, 미도달 ${cell.underTargetCount}명)를 현업 중심 실습으로 보완`,
    targetAudience: `${cell.department} 부서 역량 보완 대상자`,
    targetHeadcount: Math.max(15, Math.min(50, cell.underTargetCount || 25)),
    durationHours: 4,
    difficulty: cell.avgShortfall >= 18 ? "초급" : "중급",
    deliveryMode: "블렌디드",
    expectedCompetency: cell.competency,
    priorKnowledge: "기본 업무 문서·데이터 도구 사용 경험",
    category: cell.competency === "업무 자동화" || cell.competency === "AI 에이전트 활용"
      ? "AI 에이전트 실습"
      : isAi
      ? "생성형 AI 활용"
      : isData
      ? "데이터 분석/Excel"
      : cell.competency === "리더십"
      ? "리더십"
      : "직무 역량 강화",
  };
}
