import {
  AlertItem,
  Course,
  Department,
  Employee,
  Enrollment,
  FilterState,
  LearnOpsDataset,
  SurveyResponse,
} from "./types";

export const DEFAULT_FILTERS: FilterState = {
  startDate: "2026-07-01",
  endDate: "2027-01-31",
  department: "전체",
  rank: "전체",
  courseId: "전체",
  deliveryMode: "전체",
  mandatory: "전체",
};

export function formatNumber(n: number): string {
  return Math.round(n).toLocaleString("ko-KR");
}

export function formatCurrency(n: number): string {
  if (Math.abs(n) >= 100_000_000) {
    return `${(n / 100_000_000).toFixed(2)}억원`;
  }
  if (Math.abs(n) >= 10_000) {
    return `${Math.round(n / 10_000).toLocaleString("ko-KR")}만원`;
  }
  return `${Math.round(n).toLocaleString("ko-KR")}원`;
}

export function formatPct(n: number, digits = 1): string {
  return `${Number.isFinite(n) ? n.toFixed(digits) : "0.0"}%`;
}

export function safeDivPct(num: number, den: number): number {
  if (!den || den <= 0) return 0;
  return Math.round((num / den) * 1000) / 10;
}

export function computeCompletionStatus(
  attendanceRate: number,
  score: number | null,
  course: Course,
  hasSubmittedSurvey: boolean
): "이수" | "미이수" {
  const attOk = attendanceRate >= course.completionCriteria.minAttendancePct;
  const scoreOk = score !== null && score >= course.completionCriteria.minScore;
  const surveyOk = !course.completionCriteria.requiresSurvey || hasSubmittedSurvey;
  return attOk && scoreOk && surveyOk ? "이수" : "미이수";
}

export function filterDataset(ds: LearnOpsDataset, f: FilterState) {
  const empMap = new Map(ds.employees.map((e) => [e.id, e]));
  const employees = ds.employees.filter(
    (e) =>
      (f.department === "전체" || e.department === f.department) &&
      (f.rank === "전체" || e.rank === f.rank)
  );
  const empIds = new Set(employees.map((e) => e.id));

  const courses = ds.courses.filter((c) => {
    if (f.courseId !== "전체" && c.id !== f.courseId) return false;
    if (f.deliveryMode !== "전체" && c.deliveryMode !== f.deliveryMode) return false;
    if (f.mandatory === "필수" && !c.isMandatory) return false;
    if (f.mandatory === "선택" && c.isMandatory) return false;
    if (c.endDate < f.startDate || c.startDate > f.endDate) return false;
    if (f.department !== "전체" && c.targetDepartments.length > 0 && !c.targetDepartments.includes(f.department)) {
      return false;
    }
    return true;
  });
  const courseIds = new Set(courses.map((c) => c.id));

  const enrollments = ds.enrollments.filter(
    (e) => empIds.has(e.employeeId) && courseIds.has(e.courseId)
  );
  const surveys = ds.surveys.filter(
    (s) => empIds.has(s.employeeId) && courseIds.has(s.courseId)
  );

  return { employees, courses, enrollments, surveys, empMap };
}

export interface OverviewMetrics {
  targetEmployees: number;
  totalEnrollments: number;
  activeEnrollments: number; // excludes canceled
  enrollmentRate: number;
  attendanceRate: number;
  completionRate: number;
  incompleteCount: number;
  uniqueIncompleteEmployees: number;
  noShowCount: number;
  noShowRate: number;
  avgSatisfaction: number;
  budgetAllocated: number;
  budgetActual: number;
  budgetExecutionRate: number;
  costPerParticipant: number;
  // Previous period delta (recent 3 months vs prior 3 months)
  prevCompletionRate: number | null;
  completionDeltaPctPt: number | null;
  prevSatisfaction: number | null;
  satisfactionDelta: number | null;
  // Series
  monthlyTrend: {
    month: string;
    enrollments: number;
    attended: number;
    completed: number;
    completionRate: number;
  }[];
  departmentStats: {
    department: Department;
    employees: number;
    enrolled: number;
    completed: number;
    incomplete: number;
    completionRate: number;
    mandatoryIncomplete: number;
  }[];
  courseSatisfaction: {
    courseId: string;
    title: string;
    shortTitle: string;
    avgScore: number;
    responses: number;
  }[];
  mandatoryIncompleteByCourse: {
    courseId: string;
    title: string;
    deadlineDate: string;
    incompleteCount: number;
    completionRate: number;
  }[];
  categoryParticipation: {
    category: string;
    count: number;
  }[];
  budgetByCategory: {
    category: string;
    allocated: number;
    actual: number;
    overrun: boolean;
  }[];
  funnel: {
    stage: string;
    count: number;
    rateFromFirst: number;
  }[];
  alerts: AlertItem[];
}

export function timeToMinutes(t: string): number {
  const [h, m] = t.split(":").map(Number);
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
}

export function detectScheduleConflicts(courses: Course[], enrollments: Enrollment[]) {
  const active = courses.filter((c) => c.status !== "종료" && c.deliveryMode !== "이러닝");
  const enrolledByCourse = new Map<string, Set<string>>();
  for (const e of enrollments) {
    if (e.status === "취소") continue;
    if (!enrolledByCourse.has(e.courseId)) enrolledByCourse.set(e.courseId, new Set());
    enrolledByCourse.get(e.courseId)!.add(e.employeeId);
  }
  const conflicts: {
    courseA: Course;
    courseB: Course;
    sharedEmployeeIds: string[];
  }[] = [];

  for (let i = 0; i < active.length; i++) {
    for (let j = i + 1; j < active.length; j++) {
      const a = active[i];
      const b = active[j];
      const dateOverlap = a.startDate <= b.endDate && b.startDate <= a.endDate;
      if (!dateOverlap) continue;
      const timeOverlap =
        timeToMinutes(a.startTime) < timeToMinutes(b.endTime) &&
        timeToMinutes(b.startTime) < timeToMinutes(a.endTime);
      if (!timeOverlap) continue;
      const setA = enrolledByCourse.get(a.id) ?? new Set();
      const setB = enrolledByCourse.get(b.id) ?? new Set();
      const shared = [...setA].filter((id) => setB.has(id));
      if (shared.length > 0) {
        conflicts.push({ courseA: a, courseB: b, sharedEmployeeIds: shared });
      }
    }
  }
  return conflicts;
}

export function daysBetween(dateA: string, dateB: string): number {
  const a = new Date(dateA + "T00:00:00Z").getTime();
  const b = new Date(dateB + "T00:00:00Z").getTime();
  return Math.round((b - a) / 86_400_000);
}

export function computeOverviewMetrics(ds: LearnOpsDataset, f: FilterState): OverviewMetrics {
  const { employees, courses, enrollments, surveys, empMap } = filterDataset(ds, f);
  const courseMap = new Map(courses.map((c) => [c.id, c]));

  const nonCanceled = enrollments.filter((e) => e.status !== "취소");
  const uniqueEnrolledEmps = new Set(nonCanceled.map((e) => e.employeeId)).size;
  const attended = nonCanceled.filter((e) => e.status === "참석");
  const completed = nonCanceled.filter((e) => e.completionStatus === "이수");
  const incomplete = nonCanceled.filter((e) => e.completionStatus === "미이수");
  const noShows = nonCanceled.filter((e) => e.status === "미참석(노쇼)");

  const avgSatisfaction =
    surveys.length > 0
      ? Math.round((surveys.reduce((acc, s) => acc + s.overallScore, 0) / surveys.length) * 100) / 100
      : 0;

  const budgetAllocated = courses.reduce((acc, c) => acc + c.budgetAllocated, 0);
  const budgetActual = courses.reduce((acc, c) => acc + c.budgetActual, 0);
  const budgetExecutionRate = safeDivPct(budgetActual, budgetAllocated);
  const costPerParticipant = attended.length > 0 ? Math.round(budgetActual / attended.length) : 0;

  // Previous period delta: Q4 (2026-10~12) vs Q3 (2026-07~09)
  const q3CourseIds = new Set(courses.filter((c) => c.startDate >= "2026-07-01" && c.startDate <= "2026-09-30").map((c) => c.id));
  const q4CourseIds = new Set(courses.filter((c) => c.startDate >= "2026-10-01" && c.startDate <= "2026-12-31").map((c) => c.id));
  const q3Enr = nonCanceled.filter((e) => q3CourseIds.has(e.courseId));
  const q4Enr = nonCanceled.filter((e) => q4CourseIds.has(e.courseId));
  const prevCompletionRate = q3Enr.length > 0 ? safeDivPct(q3Enr.filter((e) => e.completionStatus === "이수").length, q3Enr.length) : null;
  const q4CompRate = q4Enr.length > 0 ? safeDivPct(q4Enr.filter((e) => e.completionStatus === "이수").length, q4Enr.length) : null;
  const completionDeltaPctPt = prevCompletionRate !== null && q4CompRate !== null ? Math.round((q4CompRate - prevCompletionRate) * 10) / 10 : null;

  const q3Srv = surveys.filter((s) => s.submittedDate >= "2026-07-01" && s.submittedDate <= "2026-09-30");
  const q4Srv = surveys.filter((s) => s.submittedDate >= "2026-10-01" && s.submittedDate <= "2026-12-31");
  const prevSatisfaction = q3Srv.length > 0 ? Math.round((q3Srv.reduce((a, b) => a + b.overallScore, 0) / q3Srv.length) * 100) / 100 : null;
  const q4Sat = q4Srv.length > 0 ? Math.round((q4Srv.reduce((a, b) => a + b.overallScore, 0) / q4Srv.length) * 100) / 100 : null;
  const satisfactionDelta = prevSatisfaction !== null && q4Sat !== null ? Math.round((q4Sat - prevSatisfaction) * 100) / 100 : null;

  // Monthly trend (2026-07 ~ 2026-12)
  const months = ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"];
  const monthlyTrend = months.map((m) => {
    const mCourseIds = new Set(courses.filter((c) => c.startDate.startsWith(m)).map((c) => c.id));
    const mEnr = nonCanceled.filter((e) => mCourseIds.has(e.courseId));
    const mAtt = mEnr.filter((e) => e.status === "참석").length;
    const mComp = mEnr.filter((e) => e.completionStatus === "이수").length;
    return {
      month: m.slice(5) + "월",
      enrollments: mEnr.length,
      attended: mAtt,
      completed: mComp,
      completionRate: safeDivPct(mComp, mEnr.length),
    };
  });

  // Department stats
  const deptOrder: Department[] = ["경영지원", "인사", "재무", "연구개발", "생산", "안전환경", "IT", "영업", "마케팅"];
  const departmentStats = deptOrder
    .filter((d) => f.department === "전체" || d === f.department)
    .map((dept) => {
      const dEmps = employees.filter((e) => e.department === dept);
      const dEmpIds = new Set(dEmps.map((e) => e.id));
      const dEnr = nonCanceled.filter((e) => dEmpIds.has(e.employeeId));
      const dComp = dEnr.filter((e) => e.completionStatus === "이수").length;
      const dInc = dEnr.filter((e) => e.completionStatus === "미이수").length;
      const dMandInc = dEnr.filter((e) => e.completionStatus === "미이수" && courseMap.get(e.courseId)?.isMandatory).length;
      return {
        department: dept,
        employees: dEmps.length,
        enrolled: dEnr.length,
        completed: dComp,
        incomplete: dInc,
        completionRate: safeDivPct(dComp, dEnr.length),
        mandatoryIncomplete: dMandInc,
      };
    });

  // Course satisfaction (lowest & notable)
  const srvByCourse = new Map<string, SurveyResponse[]>();
  for (const s of surveys) {
    if (!srvByCourse.has(s.courseId)) srvByCourse.set(s.courseId, []);
    srvByCourse.get(s.courseId)!.push(s);
  }
  const courseSatisfaction = courses
    .map((c) => {
      const list = srvByCourse.get(c.id) ?? [];
      if (list.length === 0) return null;
      const avg = Math.round((list.reduce((a, b) => a + b.overallScore, 0) / list.length) * 100) / 100;
      return {
        courseId: c.id,
        title: c.title,
        shortTitle: c.title.length > 14 ? c.title.slice(0, 14) + "…" : c.title,
        avgScore: avg,
        responses: list.length,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((a, b) => a.avgScore - b.avgScore)
    .slice(0, 10);

  // Mandatory incomplete by course
  const mandatoryIncompleteByCourse = courses
    .filter((c) => c.isMandatory)
    .map((c) => {
      const cEnr = nonCanceled.filter((e) => e.courseId === c.id);
      const cInc = cEnr.filter((e) => e.completionStatus === "미이수").length;
      const cComp = cEnr.filter((e) => e.completionStatus === "이수").length;
      return {
        courseId: c.id,
        title: c.title,
        deadlineDate: c.deadlineDate,
        incompleteCount: cInc,
        completionRate: safeDivPct(cComp, cEnr.length),
      };
    })
    .filter((x) => x.incompleteCount > 0)
    .sort((a, b) => b.incompleteCount - a.incompleteCount);

  // Category participation
  const catMap = new Map<string, number>();
  for (const e of nonCanceled) {
    const c = courseMap.get(e.courseId);
    if (!c) continue;
    catMap.set(c.category, (catMap.get(c.category) ?? 0) + 1);
  }
  const categoryParticipation = [...catMap.entries()]
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count);

  // Budget by category
  const bMap = new Map<string, { allocated: number; actual: number }>();
  for (const c of courses) {
    const prev = bMap.get(c.category) ?? { allocated: 0, actual: 0 };
    bMap.set(c.category, { allocated: prev.allocated + c.budgetAllocated, actual: prev.actual + c.budgetActual });
  }
  const budgetByCategory = [...bMap.entries()].map(([category, v]) => ({
    category,
    allocated: Math.round(v.allocated / 10_000),
    actual: Math.round(v.actual / 10_000),
    overrun: v.actual > v.allocated,
  }));

  // Funnel
  const first = nonCanceled.length || 1;
  const funnel = [
    { stage: "신청", count: nonCanceled.length, rateFromFirst: 100 },
    { stage: "참석", count: attended.length, rateFromFirst: safeDivPct(attended.length, first) },
    { stage: "이수", count: completed.length, rateFromFirst: safeDivPct(completed.length, first) },
  ];

  // Dynamic Priority Alerts (computed from live data!)
  const alerts: AlertItem[] = [];

  // 1. Mandatory deadline within 3 days
  for (const m of mandatoryIncompleteByCourse) {
    const dLeft = daysBetween(ds.referenceDate, m.deadlineDate);
    if (dLeft >= 0 && dLeft <= 3) {
      alerts.push({
        id: `alt-ddl-${m.courseId}`,
        severity: "high",
        type: "mandatory_deadline",
        title: `마감 D-${dLeft} 필수교육 미이수자 발생`,
        description: `${m.title} — 미이수 ${m.incompleteCount}명 (이수율 ${m.completionRate}%)`,
        metricValue: `${m.incompleteCount}명 미이수`,
        targetTab: "automation",
        targetCourseId: m.courseId,
        recommendedAction: "미이수자 리마인드 워크플로우에서 대상자 확인 및 안내 메일 승인 발송",
      });
    }
  }

  // 2. Satisfaction drop (< 3.2)
  for (const s of courseSatisfaction) {
    if (s.avgScore < 3.2 && s.responses >= 5) {
      alerts.push({
        id: `alt-sat-${s.courseId}`,
        severity: "high",
        type: "low_satisfaction",
        title: `만족도 하락 경고 (${s.avgScore} / 5.0)`,
        description: `${s.title} (응답 ${s.responses}건) — 주관식 불만 원인 점검 필요`,
        metricValue: `${s.avgScore}점`,
        targetTab: "surveys",
        targetCourseId: s.courseId,
        recommendedAction: "Survey Intelligence에서 난이도·실습 부족·시간 배분 불만 근거 확인",
      });
    }
  }

  // 3. Over capacity
  for (const c of courses) {
    const activeCount = nonCanceled.filter((e) => e.courseId === c.id && e.status !== "대기").length;
    const waitCount = nonCanceled.filter((e) => e.courseId === c.id && e.status === "대기").length;
    if (activeCount > c.capacity || waitCount > 0) {
      alerts.push({
        id: `alt-cap-${c.id}`,
        severity: activeCount > c.capacity ? "high" : "medium",
        type: "over_capacity",
        title: `정원 초과 / 대기자 발생`,
        description: `${c.title} — 정원 ${c.capacity}명, 신청 ${activeCount}명, 대기 ${waitCount}명`,
        metricValue: `+${Math.max(0, activeCount - c.capacity)}명 / 대기 ${waitCount}`,
        targetTab: "courses",
        targetCourseId: c.id,
        recommendedAction: "추가 차수 개설(과정 복제) 또는 강의실 정원 증설 검토",
      });
    }
  }

  // 4. Schedule conflicts
  const conflicts = detectScheduleConflicts(courses, enrollments);
  for (const cf of conflicts) {
    alerts.push({
      id: `alt-cnf-${cf.courseA.id}-${cf.courseB.id}`,
      severity: "high",
      type: "schedule_conflict",
      title: `교육 일정 충돌 감지 (${cf.sharedEmployeeIds.length}명 중복)`,
      description: `${cf.courseA.title} ↔ ${cf.courseB.title} (${cf.courseA.startDate} ${cf.courseA.startTime}~${cf.courseA.endTime})`,
      metricValue: `${cf.sharedEmployeeIds.length}명 중복`,
      targetTab: "courses",
      targetCourseId: cf.courseA.id,
      recommendedAction: "두 과정 중 1개 차수 일정 변경 또는 중복 신청자 개별 안내",
    });
  }

  // 5. Budget overrun
  for (const c of courses) {
    if (c.budgetActual > c.budgetAllocated) {
      const over = c.budgetActual - c.budgetAllocated;
      const pct = safeDivPct(c.budgetActual, c.budgetAllocated);
      alerts.push({
        id: `alt-bgt-${c.id}`,
        severity: "medium",
        type: "budget_overrun",
        title: `교육 예산 초과 집행 (${pct}%)`,
        description: `${c.title} — 배정 ${formatCurrency(c.budgetAllocated)} 대비 집행 ${formatCurrency(c.budgetActual)}`,
        metricValue: `+${formatCurrency(over)}`,
        targetTab: "reports",
        targetCourseId: c.id,
        recommendedAction: "대관료·강사비 집행 내역 점검 및 잔여 과정 예산 재배정",
      });
    }
  }

  // 6. Low enrollment rate on recruiting courses (< 35%)
  for (const c of courses) {
    if (c.status === "모집중") {
      const cnt = nonCanceled.filter((e) => e.courseId === c.id).length;
      const rate = safeDivPct(cnt, c.capacity);
      if (rate < 35) {
        alerts.push({
          id: `alt-lowenr-${c.id}`,
          severity: "medium",
          type: "low_enrollment",
          title: `신청률 저조 과정 (${rate}%)`,
          description: `${c.title} — 정원 ${c.capacity}명 중 ${cnt}명 신청`,
          metricValue: `${rate}%`,
          targetTab: "courses",
          targetCourseId: c.id,
          recommendedAction: "대상 부서 추가 홍보 및 교육 안내 자동화 실행",
        });
      }
    }
  }

  // 7. Low survey response rate (< 25%) on ended courses
  for (const c of courses) {
    if (c.status === "종료") {
      const attCnt = nonCanceled.filter((e) => e.courseId === c.id && e.status === "참석").length;
      const srvCnt = (srvByCourse.get(c.id) ?? []).length;
      const sRate = safeDivPct(srvCnt, attCnt);
      if (attCnt >= 20 && sRate < 25) {
        alerts.push({
          id: `alt-lowsrv-${c.id}`,
          severity: "low",
          type: "low_survey_rate",
          title: `설문 응답률 저조 (${sRate}%)`,
          description: `${c.title} — 참석 ${attCnt}명 중 응답 ${srvCnt}건`,
          metricValue: `${sRate}%`,
          targetTab: "surveys",
          targetCourseId: c.id,
          recommendedAction: "미응답 참석자 대상 설문 리마인드 발송 검토",
        });
      }
    }
  }

  // 8. Repeat no-shows (>= 3 times)
  const nsByEmp = new Map<string, number>();
  for (const e of noShows) {
    nsByEmp.set(e.employeeId, (nsByEmp.get(e.employeeId) ?? 0) + 1);
  }
  const repeatEmps = [...nsByEmp.entries()].filter(([, cnt]) => cnt >= 3);
  if (repeatEmps.length > 0) {
    alerts.push({
      id: "alt-repeat-noshow",
      severity: "medium",
      type: "repeat_noshow",
      title: `반복 노쇼(3회 이상) 인원 탐지`,
      description: `총 ${repeatEmps.length}명 확인 (예: ${repeatEmps.slice(0, 3).map(([id, c]) => `${empMap.get(id)?.name ?? id}(${c}회)`).join(", ")})`,
      metricValue: `${repeatEmps.length}명`,
      targetTab: "agent",
      recommendedAction: "AI 에이전트에서 반복 노쇼 패턴 조회 및 사전 취소 정책 안내",
    });
  }

  // 9. New hire mandatory gaps
  const newHires = employees.filter((e) => e.isNewHire);
  const onboardingIds = new Set(courses.filter((c) => c.category === "신입사원 온보딩").map((c) => c.id));
  const gapNewHires = newHires.filter((nh) => {
    const done = nonCanceled.some((e) => e.employeeId === nh.id && onboardingIds.has(e.courseId) && e.completionStatus === "이수");
    return !done;
  });
  if (gapNewHires.length > 0) {
    alerts.push({
      id: "alt-newhire-gap",
      severity: "medium",
      type: "new_hire_gap",
      title: `신입사원 온보딩 필수 미이수 (${gapNewHires.length}명)`,
      description: `최근 입사자 ${newHires.length}명 중 온보딩 미이수 인원 확인`,
      metricValue: `${gapNewHires.length}명`,
      targetTab: "automation",
      recommendedAction: "신규 입사자 온보딩 배정 워크플로우 실행 및 일정 안내",
    });
  }

  const sevRank = { high: 0, medium: 1, low: 2 };
  alerts.sort((a, b) => sevRank[a.severity] - sevRank[b.severity]);

  return {
    targetEmployees: employees.length,
    totalEnrollments: enrollments.length,
    activeEnrollments: nonCanceled.length,
    enrollmentRate: safeDivPct(uniqueEnrolledEmps, employees.length),
    attendanceRate: safeDivPct(attended.length, nonCanceled.length),
    completionRate: safeDivPct(completed.length, nonCanceled.length),
    incompleteCount: incomplete.length,
    uniqueIncompleteEmployees: new Set(incomplete.map((e) => e.employeeId)).size,
    noShowCount: noShows.length,
    noShowRate: safeDivPct(noShows.length, nonCanceled.length),
    avgSatisfaction,
    budgetAllocated,
    budgetActual,
    budgetExecutionRate,
    costPerParticipant,
    prevCompletionRate,
    completionDeltaPctPt,
    prevSatisfaction,
    satisfactionDelta,
    monthlyTrend,
    departmentStats,
    courseSatisfaction,
    mandatoryIncompleteByCourse,
    categoryParticipation,
    budgetByCategory,
    funnel,
    alerts,
  };
}
