import { computeOverviewMetrics, DEFAULT_FILTERS, formatCurrency, formatPct } from "./analytics";
import { analyzeSurveys } from "./recommendation-and-survey";
import { LearnOpsDataset, SavedReport } from "./types";

export function generateReportMarkdown(
  type: SavedReport["type"],
  ds: LearnOpsDataset,
  targetCourseId?: string
): { title: string; periodLabel: string; markdown: string } {
  const m = computeOverviewMetrics(ds, DEFAULT_FILTERS);
  const srv = analyzeSurveys(ds.surveys, ds.courses, ds.enrollments, targetCourseId);
  const nowLabel = ds.referenceDate;

  const titleMap: Record<SavedReport["type"], string> = {
    daily: `일간 교육 운영 현황 보고서 (${nowLabel})`,
    weekly: `주간 교육 운영 보고서 (기준일: ${nowLabel})`,
    monthly: `월간 교육 성과 보고서 (2026년 7월~12월 누적)`,
    course: `개별 교육과정 결과 보고서`,
    onboarding: `신입사원 온보딩 결과 보고서`,
  };

  if (type === "course" && targetCourseId) {
    const c = ds.courses.find((x) => x.id === targetCourseId) ?? ds.courses[0];
    const cEnr = ds.enrollments.filter((e) => e.courseId === c.id && e.status !== "취소");
    const cAtt = cEnr.filter((e) => e.status === "참석").length;
    const cComp = cEnr.filter((e) => e.completionStatus === "이수").length;
    const cNoShow = cEnr.filter((e) => e.status === "미참석(노쇼)").length;
    const cRate = cEnr.length ? ((cComp / cEnr.length) * 100).toFixed(1) : "0.0";
    return {
      title: `[과정 결과] ${c.title}`,
      periodLabel: `${c.startDate} ~ ${c.endDate}`,
      markdown: [
        `# ${c.title} — 결과 보고서`,
        `> **가상 데이터 안내:** 본 보고서는 LearnOps AI의 가상 데이터(기준일 ${nowLabel})에서 자동 생성되었습니다.`,
        ``,
        `## 1. Executive Summary`,
        `- 과정 상태: **${c.status}** | 방식: ${c.deliveryMode} | 강사: ${c.instructor} | 난이도: ${c.difficulty}`,
        `- 신청 **${cEnr.length}명** / 참석 **${cAtt}명** / 이수 **${cComp}명** (이수율 **${cRate}%**, 노쇼 **${cNoShow}명**)`,
        `- 만족도: **${srv.avgOverall} / 5.0** (응답 ${srv.totalResponses}건, 실무 활용도 ${srv.avgUsefulness}, 추천 의향 ${srv.avgRecommend}/10)`,
        `- 예산: 배정 ${formatCurrency(c.budgetAllocated)} / 집행 ${formatCurrency(c.budgetActual)}`,
        ``,
        `## 2. 주관식 설문 분류 및 근거`,
        ...srv.categories.filter((k) => k.totalCount > 0).map(
          (k) => `- **${k.category}**: 전체 ${k.totalCount}건 (부정 ${k.negativeCount}건)` + (k.sampleComments[0] ? ` — 예: "${k.sampleComments[0].comment}"` : "")
        ),
        ``,
        `## 3. 개선 과제 및 후속 조치`,
        ...(srv.improvementSuggestions.length ? srv.improvementSuggestions.map((s) => `- ${s}`) : ["- 특이 부정 요인이 적으며, 차기 차수에서도 현재 실습 구성을 유지합니다."]),
        ...(srv.dataLimitations.length ? [`\n> **분석 한계:** ${srv.dataLimitations.join(" / ")}`] : []),
      ].join("\n"),
    };
  }

  if (type === "onboarding") {
    const newHires = ds.employees.filter((e) => e.isNewHire);
    const onbCourses = ds.courses.filter((c) => c.category === "신입사원 온보딩");
    const onbIds = new Set(onbCourses.map((c) => c.id));
    const nhDone = newHires.filter((nh) =>
      ds.enrollments.some((e) => e.employeeId === nh.id && onbIds.has(e.courseId) && e.completionStatus === "이수")
    ).length;
    const nhPct = newHires.length ? ((nhDone / newHires.length) * 100).toFixed(1) : "0.0";
    return {
      title: titleMap.onboarding,
      periodLabel: `2026년 7월~12월 (기준일 ${nowLabel})`,
      markdown: [
        `# ${titleMap.onboarding}`,
        `> **가상 데이터 안내:** 본 보고서는 LearnOps AI 가상 데이터 기준입니다.`,
        ``,
        `## 1. Executive Summary`,
        `- 최근 입사 신입사원 **${newHires.length}명** 중 온보딩 이수 완료 **${nhDone}명 (${nhPct}%)**, 미이수 **${newHires.length - nhDone}명**`,
        `- 운영 차수: 총 **${onbCourses.length}개 차수** (${onbCourses.map((c) => c.title).join(", ")})`,
        ``,
        `## 2. 부서별 신입사원 미이수 현황`,
        ...Array.from(new Set(newHires.map((e) => e.department))).map((dept) => {
          const dnh = newHires.filter((e) => e.department === dept);
          const dd = dnh.filter((nh) =>
            ds.enrollments.some((e) => e.employeeId === nh.id && onbIds.has(e.courseId) && e.completionStatus === "이수")
          ).length;
          return `- **${dept}**: 대상 ${dnh.length}명 / 이수 ${dd}명 / 미이수 **${dnh.length - dd}명**`;
        }),
        ``,
        `## 3. 권장 조치`,
        `- Automation Center의 **'신규 입사자 온보딩 배정(WF-06)'**을 실행해 미이수 신입사원에게 필수교육을 배정하고 안내 메일을 승인 발송합니다.`,
      ].join("\n"),
    };
  }

  const lowestDept = [...m.departmentStats].sort((a, b) => a.completionRate - b.completionRate)[0];
  const highestDept = [...m.departmentStats].sort((a, b) => b.completionRate - a.completionRate)[0];
  const topAlerts = m.alerts.slice(0, 6);
  const overrunCourses = ds.courses.filter((c) => c.budgetActual > c.budgetAllocated);

  return {
    title: titleMap[type],
    periodLabel: type === "monthly" ? "2026-07-01 ~ 2026-12-28" : `기준일: ${nowLabel}`,
    markdown: [
      `# ${titleMap[type]}`,
      `> **가상 데이터 및 독립 프로젝트 고지:** 본 보고서는 특정 기업의 공식 내부 자료가 아니며, LearnOps AI 가상 데이터(임직원 ${m.targetEmployees}명·과정 ${ds.courses.length}개·신청 ${m.totalEnrollments}건·설문 ${ds.surveys.length}건)로 실시간 집계되었습니다.`,
      ``,
      `## 1. Executive Summary`,
      `- 전체 대상자 **${m.targetEmployees}명**, 유효 신청 **${m.activeEnrollments}건**, 평균 이수율 **${formatPct(m.completionRate)}**, 노쇼율 **${formatPct(m.noShowRate)}**, 평균 만족도 **${m.avgSatisfaction} / 5.0**`,
      `- 교육 예산 집행률 **${formatPct(m.budgetExecutionRate)}** (배정 ${formatCurrency(m.budgetAllocated)} / 집행 ${formatCurrency(m.budgetActual)}, 1인당 교육비 ${formatCurrency(m.costPerParticipant)})`,
      `- 현재 탐지된 운영 경보: 총 **${m.alerts.length}건** (높음 ${m.alerts.filter((a) => a.severity === "high").length}건)`,
      ``,
      `## 2. 주요 교육 성과 지표`,
      `| 지표 | 현재 값 | 비고 |`,
      `|---|---|---|`,
      `| 전체 교육 대상자 | ${m.targetEmployees}명 | 9개 부서 가상 임직원 |`,
      `| 교육 신청률 (인원 기준) | ${formatPct(m.enrollmentRate)} | 1회 이상 신청 임직원 비율 |`,
      `| 교육 참여율 (출석률) | ${formatPct(m.attendanceRate)} | 유효 신청 대비 참석 |`,
      `| 교육 이수율 | ${formatPct(m.completionRate)} | 미이수 ${m.incompleteCount}건 |`,
      `| 노쇼 비율 | ${formatPct(m.noShowRate)} | ${m.noShowCount}건 |`,
      `| 평균 만족도 | ${m.avgSatisfaction} / 5.0 | 응답 ${ds.surveys.length}건 |`,
      `| 예산 집행률 | ${formatPct(m.budgetExecutionRate)} | 1인당 ${formatCurrency(m.costPerParticipant)} |`,
      ``,
      `## 3. 이전 기간 대비 변화 (Q3 → Q4)`,
      `- 이수율 변화: ${m.prevCompletionRate ?? "N/A"}% → **${m.completionDeltaPctPt !== null ? `${m.completionDeltaPctPt > 0 ? "+" : ""}${m.completionDeltaPctPt}%p` : "비교 불가"}**`,
      `- 만족도 변화: ${m.prevSatisfaction ?? "N/A"} → **${m.satisfactionDelta !== null ? `${m.satisfactionDelta > 0 ? "+" : ""}${m.satisfactionDelta}점` : "비교 불가"}**`,
      ``,
      `## 4. 교육과정별 분석 (만족도 하위 과정)`,
      ...m.courseSatisfaction.slice(0, 5).map((c) => `- **${c.title}**: 만족도 ${c.avgScore}점 (응답 ${c.responses}건)`),
      ``,
      `## 5. 부서별 교육 현황`,
      `- 최고 이수율 부서: **${highestDept?.department}** (${highestDept?.completionRate}%)`,
      `- 최저 이수율 부서: **${lowestDept?.department}** (${lowestDept?.completionRate}%, 필수 미이수 ${lowestDept?.mandatoryIncomplete}건)`,
      ...m.departmentStats.map((d) => `  - ${d.department}: 대상 ${d.employees}명 · 이수율 ${d.completionRate}% · 미이수 ${d.incomplete}건 (필수 ${d.mandatoryIncomplete}건)`),
      ``,
      `## 6. 미이수 및 이상 징후`,
      ...topAlerts.map((a) => `- **[${a.severity.toUpperCase()}] ${a.title}:** ${a.description}`),
      ``,
      `## 7. 만족도 분석 요약`,
      ...srv.categories.slice(0, 5).map((c) => `- ${c.category}: 총 ${c.totalCount}건 (부정 ${c.negativeCount}건)`),
      ``,
      `## 8. 교육 예산 현황`,
      `- 예산 초과 과정: **${overrunCourses.length}건**`,
      ...overrunCourses.map((c) => `  - ${c.title}: 배정 ${formatCurrency(c.budgetAllocated)} / 집행 ${formatCurrency(c.budgetActual)} (+${formatCurrency(c.budgetActual - c.budgetAllocated)})`),
      ``,
      `## 9. 우선순위별 개선 과제`,
      `1. 마감 임박(D-3 이내) 필수교육 미이수자 대상 담당자 승인 기반 리마인드 메일 발송 (${lowestDept?.department} 부서 집중 관리)`,
      `2. 만족도 하락 과정의 '실습 부족·난이도·시간 배분' 커리큘럼 개편`,
      `3. 정원 초과 과정 추가 차수 복제 개설 및 일정 충돌 과정 시간 조정`,
      `4. 예산 초과 과정의 대관료·강사비 기준 점검`,
      ``,
      `## 10. 다음 기간 운영 계획`,
      `- 2027년 1월 신규/주니어 AI 리터러시 과정 모집 홍보 및 온보딩 필수교육 자동 배정 점검`,
      `- 반복 노쇼 대상 사전 취소 안내 및 대기자 자동 승격 운영 기준 검토`,
    ].join("\n"),
  };
}
