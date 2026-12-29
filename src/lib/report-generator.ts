import { computeOverviewMetrics, DEFAULT_FILTERS, formatCurrency, formatPct } from "./analytics";
import { analyzeLearningImpact, runRoiSimulation } from "./learning-impact";
import { summarizePracticeLabAnalytics } from "./practice-lab";
import { analyzeSurveys } from "./recommendation-and-survey";
import { analyzeSkillGaps } from "./skill-gap";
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
    "skill-gap": `조직 역량 진단 및 교육 우선순위 보고서 (${nowLabel})`,
    "practice-lab": `AI 실습 성과 및 학습 개선 보고서 (${nowLabel})`,
    "learning-impact": `교육 효과 및 실무 적용 분석 보고서 (${nowLabel})`,
  };

  // ──────────────────── New v2.0 Reports (3 types) ────────────────────

  if (type === "skill-gap") {
    const sg = analyzeSkillGaps(ds);
    return {
      title: titleMap["skill-gap"],
      periodLabel: `평가 기준: ${sg.latestPeriod} (기준일 ${nowLabel})`,
      markdown: [
        `# ${titleMap["skill-gap"]}`,
        `> **가상 데이터 및 독립 프로젝트 고지:** 본 보고서는 LearnOps AI 2.0의 가상 데이터(임직원 ${sg.orgSummary.totalEmployees}명, 평가 참여 ${sg.orgSummary.assessedEmployees}명, 미참여 ${sg.orgSummary.unassessedEmployees}명)에서 실시간 집계되었습니다. 평가 데이터가 없는 직원은 역량 부족자로 자동 분류하지 않았으며, 인사평가·불이익 목적이 아닌 교육 기획 참고 자료입니다.`,
        ``,
        `## 1. Executive Summary`,
        `- 조직 평균 역량: **${sg.orgSummary.avgCurrent}점** / 목표 **${sg.orgSummary.avgTarget}점** (목표 충족률 **${sg.orgSummary.fulfillmentRate}%**, 전기 대비 ${sg.orgSummary.deltaFromPrev !== null ? `${sg.orgSummary.deltaFromPrev > 0 ? "+" : ""}${sg.orgSummary.deltaFromPrev}점` : "비교 불가"})`,
        `- 최우선 교육 필요 영역: **${sg.orgSummary.topPriorityDept} · ${sg.orgSummary.topPriorityCompetency}** (우선순위 점수 **${sg.orgSummary.topPriorityScore}점**)`,
        `- 평가 미참여자: **${sg.orgSummary.unassessedEmployees}명** (별도 진단 안내 대상 · 부족 인원 분모 제외)`,
        ``,
        `## 2. 교육 우선순위 산출 가중치`,
        `- 목표 대비 부족 점수(${sg.weights.gapScore}) · 미도달 인원 비율(${sg.weights.underTargetRatio}) · 직무 중요도(${sg.weights.roleImportance}) · 조직 전략 우선순위(${sg.weights.strategicPriority}) · 기존 교육 미이수율(${sg.weights.completionDeficit})을 0~100 정규화하여 합산`,
        ``,
        `## 3. 부서별 역량 현황 및 교육 필요도`,
        `| 부서 | 참여/전체 | 평균 역량 | 평균 목표 | 충족률 | 최취약 역량 | 교육 필요도 |`,
        `|---|---:|---:|---:|---:|---|---:|`,
        ...sg.departmentSummary.map(
          (d) =>
            `| ${d.department} | ${d.assessedEmployees}/${d.totalEmployees}명 | ${d.avgCurrent}점 | ${d.avgTarget}점 | ${d.fulfillmentRate}% | ${d.weakestCompetency}(-${d.weakestGap}점) | ${d.needScore} |`
        ),
        ``,
        `## 4. 우선 교육 필요 영역 Top 5 (부서 × 역량)`,
        ...sg.topPriorities.slice(0, 5).map(
          (p, i) => `${i + 1}. **${p.department} · ${p.competency}** (우선순위 ${p.priorityScore}점): ${p.dynamicSummary}`
        ),
        ``,
        `## 5. 분기별 역량 변화 추이`,
        ...sg.quarterlyTrend.map(
          (q) => `- **${q.period}** (참여 ${q.assessedEmployees}명): 전체 ${q.overallAvg}점 · AI 핵심 ${q.aiAvg}점 · 데이터 ${q.dataAvg}점 · 리더십/협업 ${q.leadershipAvg}점`
        ),
        ``,
        `## 6. 후속 실행 제안`,
        `- 최우선 영역(${sg.orgSummary.topPriorityDept} · ${sg.orgSummary.topPriorityCompetency})에 대해 AI Course Builder로 맞춤 실습 과정을 기획하고, 담당자 승인 후 대상자 모의 배정을 진행하세요.`,
      ].join("\n"),
    };
  }

  if (type === "practice-lab") {
    const pl = summarizePracticeLabAnalytics(ds);
    return {
      title: titleMap["practice-lab"],
      periodLabel: `기준일: ${nowLabel} (실습 과제 ${ds.practiceTasks.length}종)`,
      markdown: [
        `# ${titleMap["practice-lab"]}`,
        `> **평가 방식 및 한계 고지:** 본 보고서는 LearnOps AI 2.0 로컬 규칙 기반 Rubric 평가 엔진(외부 LLM 미연동)의 결과입니다. 의미적 타당성·사실 정확성 항목은 담당자 검토가 필요하며, 실습 점수는 관리자 승인 없이 직무 역량으로 자동 환산되지 않습니다.`,
        ``,
        `## 1. Executive Summary`,
        `- 총 실습 제출 **${pl.totalSubmissions}건** / 참여 임직원 **${pl.uniqueParticipants}명** (참여율 **${pl.participationRate}%**)`,
        `- 최초 제출 평균 **${pl.avgFirstScore}점** → 재실습 평균 **${pl.avgRetryScore}점** (동일 과제 재실습 평균 변화 **${pl.avgImprovement > 0 ? "+" : ""}${pl.avgImprovement}점**)`,
        `- 재실습 미개선 사례: **${pl.nonImprovingRetryCount}건** / 담당자 검토 대기: **${pl.pendingAdminReviewCount}건**`,
        ``,
        `## 2. 평가 항목별 취약점 분석`,
        `| 평가 항목 | 평균 달성률 | 미충족 건수 |`,
        `|---|---:|---:|`,
        ...pl.weakRubricItems.map((w) => `| ${w.label} | ${w.avgPct}% | ${w.unmetCount}건 |`),
        ``,
        `## 3. 반복 발생 실수 유형 Top 5`,
        ...pl.topMistakes.slice(0, 5).map((t, i) => `${i + 1}. **${t.tag}**: ${t.count}건 (${t.sharePct}%)`),
        ``,
        `## 4. 부서별 실습 참여 및 점수`,
        `| 부서 | 참여자/전체 | 참여율 | 평균 점수 |`,
        `|---|---:|---:|---:|`,
        ...pl.byDepartment.map(
          (d) => `| ${d.department} | ${d.participants}/${d.totalEmployees}명 | ${d.participationRate}% | ${d.avgScore}점 |`
        ),
        ``,
        `## 5. 교육 콘텐츠 개선 제안`,
        ...(pl.contentImprovementSuggestions.length
          ? pl.contentImprovementSuggestions.map((s) => `- ${s}`)
          : ["- 현재 실습 취약점 경보가 없습니다."]),
      ].join("\n"),
    };
  }

  if (type === "learning-impact") {
    const li = analyzeLearningImpact(ds);
    const es = li.employeeLevelStats;
    const rs = li.recordLevelStats;
    const ret = li.retentionAnalysis;
    const cohort = li.matchedCohortSummary;
    const roi = runRoiSimulation({
      participants: 60,
      trainingCostKrw: 12_000_000,
      hourlyWageKrw: 38_000,
      weeklySavedHoursPerPerson: 1.2,
      applicationRatePct: li.kpi.day30ApplyRate ?? 60,
      durationWeeks: 16,
      attributionRatePct: 50,
    });

    return {
      title: titleMap["learning-impact"],
      periodLabel: `2026-07-01 ~ ${nowLabel} (기준일 ${li.referenceDate})`,
      markdown: [
        `# ${titleMap["learning-impact"]}`,
        `> **가상 데이터 및 해석 한계 고지:** 본 보고서는 LearnOps AI 2.0 가상 데이터(전체 임직원 ${ds.employees.length}명)에서 실시간 산출된 분석 사례입니다. 교육 전후 점수 차이와 실무 적용률은 단일집단 관찰·자기보고 데이터이므로 교육만의 순수 인과 효과로 단정하지 않습니다.`,
        ``,
        `## 1. Executive Summary`,
        `- **사전·사후 표본 분리:** 전체 평가 기록 **${rs.totalRecords}건** 중 사전·사후 대응 기록 **${rs.matchedRecords}건**, 중복 제거 **고유 참여 직원 ${rs.uniqueMatchedEmployees}명**, 분석 대상 과정 **${rs.analyzedCourseCount}개** (사전만 ${rs.preOnlyCount}건 · 사후만 ${rs.postOnlyCount}건 분리 제외)`,
        `- **학습 변화(L2):** 고유 직원 단위(${es.uniqueEmployeeCount}명) 평균 **${es.meanDiff > 0 ? "+" : ""}${es.meanDiff}점** (${es.pValueDisplay}, 95% CI [${es.ci95Low}, ${es.ci95High}], Cohen's d=${es.cohensDz}) / 교육과정별 대응 기록 기준(${rs.matchedRecords}건) 평균 **+${rs.meanDiff}점** (직원 군집 부트스트랩 95% CI [${rs.clusterBootstrapCi95Low}, ${rs.clusterBootstrapCi95High}])`,
        `- **실무 적용률 vs 유지율(L3):** 전체 응답 기준 **7일 ${li.kpi.day7ApplyRate ?? "미도래"}%(${li.timelineSeries[0].appliedCount}/${li.timelineSeries[0].responses}) · 30일 ${li.kpi.day30ApplyRate ?? "미도래"}%(${li.timelineSeries[1].appliedCount}/${li.timelineSeries[1].responses}) · 90일 ${li.kpi.day90ApplyRate ?? "미도래"}%(${li.timelineSeries[2].appliedCount}/${li.timelineSeries[2].responses})** / **실제 30→90일 적용 유지율 ${ret.retentionRate !== null ? `${ret.retentionRate}% (${ret.day90RetainedCount}/${ret.day30AppliedAndDay90Responded}건)` : "미도래"}** (90일 도래 미응답 이탈 ${ret.day90NonResponseCount}건 별도)`,
        `- **시점 통제:** 기준일(${li.referenceDate}) 기준 미도래·종료 전 후속 응답 차단(미도래 ${li.blockedFutureFollowups}건, 종료 전 ${li.blockedBeforeEndFollowups}건)`,
        ``,
        `## 2. Kirkpatrick 4단계 측정 현황`,
        `| 단계 | 현재 측정 가능 데이터 | 측정 요약 | 추가 필요 데이터 |`,
        `|---|---|---|---|`,
        ...li.kirkpatrick.map((k) => `| ${k.level} ${k.name} | ${k.measurableNow} | ${k.measuredSummary} | ${k.additionalDataNeeded} |`),
        ``,
        `## 3. 교육 전후 통계 분석 (분석 단위 분리)`,
        `- **[주 분석 B · 고유 직원 기준 n=${es.uniqueEmployeeCount}명]:** 사전 평균 ${es.preMean}점(중앙값 ${es.preMedian}, SD ${es.preSd}) → 사후 평균 ${es.postMean}점(중앙값 ${es.postMedian}, SD ${es.postSd}) · 평균 변화 **+${es.meanDiff}점** · 95% CI [${es.ci95Low}, ${es.ci95High}] · ${es.recommendedTest} (t=${es.tStat}, df=${es.df}, ${es.pValueDisplay}, d=${es.cohensDz})`,
        `- **[보조 A · 교육과정별 대응 기록 기준 n=${rs.matchedRecords}건]:** 사전 ${rs.preMean}점 → 사후 ${rs.postMean}점 · 평균 변화 **+${rs.meanDiff}점** (SD ${rs.diffSd}) · 직원 군집 부트스트랩 95% CI [${rs.clusterBootstrapCi95Low}, ${rs.clusterBootstrapCi95High}] (동일 직원 반복 관측 포함 — 독립 표본으로 간주하지 않음)`,
        `- 쉬운 해석: ${es.plainLanguageExplanation}`,
        ``,
        `## 4. 시점별 실무 적용률 (전체 응답 vs 동일 표본) 및 실제 유지율`,
        `- **① 전체 응답 기록 기준 적용률:**`,
        ...li.timelineSeries.map(
          (t) => `  - ${t.checkpoint}: **${t.applyRate !== null ? `${t.applyRate}%` : "미도래"}** (${t.appliedCount}/${t.responses}건 · 고유 직원 ${t.uniqueEmployees}명 · 도래 과정 ${t.eligibleCourses}개)`
        ),
        `- **② 7·30·90일 동일 표본 추적 (${cohort.cohortRecordCount}건 · 고유 직원 ${cohort.cohortUniqueEmployees}명):**`,
        ...cohort.timeline.map(
          (t) => `  - ${t.checkpoint}: **${t.applyRate !== null ? `${t.applyRate}%` : "미도래"}** (${t.appliedCount}/${t.responses}건)`
        ),
        `- **③ 실제 30→90일 실무 적용 유지율:** **${ret.retentionRate !== null ? `${ret.retentionRate}%` : "미도래"}** (분자: 90일 계속 적용 ${ret.day90RetainedCount}건 ÷ 분모: 30일 적용 & 90일 응답 ${ret.day30AppliedAndDay90Responded}건 / 90일 미도래 ${ret.day90NotReadyCount}건 · 90일 도래 미응답 이탈 ${ret.day90NonResponseCount}건은 미적용으로 임의 치환하지 않음)`,
        ``,
        `## 5. 교육 효과 매트릭스 분류 (만족도 기준 ${li.satThreshold}점 / 적용률 기준 ${li.applyThreshold}%)`,
        `- 우수 교육과정 (확대 검토): **${li.matrixCounts.excellent}개**`,
        `- 실무 연계 실습 강화 필요 (고만족·저적용): **${li.matrixCounts.needs_practice}개**`,
        `- 콘텐츠·전달 방식 개선 필요 (저만족·고적용): **${li.matrixCounts.needs_delivery}개**`,
        `- 교육과정 전반 재검토 필요: **${li.matrixCounts.needs_redesign}개**`,
        `- 데이터 부족 / 30일 미도래 (별도 분류): **${li.matrixCounts.insufficient_data}개**`,
        ``,
        `## 6. 부서별 전후 변화 (고유 직원 / 대응 기록 분리) 및 30일 실무 적용률`,
        `| 부서 | 고유 직원 | 대응 기록 | 직원 기준 변화 | 30일 적용률 | 30일 응답(분자/분모) |`,
        `|---|---:|---:|---:|---:|---:|`,
        ...li.byDepartment.map(
          (d) =>
            `| ${d.department} | ${d.uniqueEmployees}명 | ${d.matchedRecords}건 | ${d.scoreDelta > 0 ? "+" : ""}${d.scoreDelta}점 | ${d.day30ApplyRate !== null ? `${d.day30ApplyRate}%` : "소표본/미도래"} | ${d.day30AppliedCount}/${d.day30Responses}건 |`
        ),
        ``,
        `## 7. 실무 미적용 원인 분석 및 후속 교육 추천`,
        ...li.unappliedReasons.map(
          (r) => `- **${r.reason}** (${r.count}건 · ${r.sharePct}%): ${r.improvementAction} → 추천: ${r.recommendedCourseTitle}`
        ),
        ``,
        `## 8. 선택형 교육 투자 효과 시뮬레이션 (단일 과정 가정 기반 추정치)`,
        ...roi.scenarios.map(
          (sc) =>
            `- **${sc.scenario}** (적용 ${sc.appliedRatePct}% · 기여 ${sc.attributionPct}% · ${sc.durationWeeks}주≈${sc.durationMonths}개월): 절감 **${sc.totalSavedHours}h**, 추정 비용 절감 **${formatCurrency(sc.estimatedCostSavingsKrw)}**, 순편익 **${formatCurrency(sc.netBenefitKrw)}**, 추정 ROI **${sc.roiPct !== null ? `${sc.roiPct}%` : "N/A"}**, 회수 기간 **${sc.paybackLabel}**${!sc.recoverableWithinDuration && sc.theoreticalExtendedPaybackMonths !== null ? ` *(참고: 효과 지속 가정 시 이론상 ${sc.theoreticalExtendedPaybackMonths}개월)*` : ""}`
        ),
        `- ※ ${roi.disclaimer}`,
        ``,
        `## 9. 분석의 한계 및 데이터 출처 고지`,
        `- 사전·사후 평가 출처 분포: 시드(가상) ${li.simulationSummary.seedPrePost}건 · 직접입력/업로드 ${li.simulationSummary.userEnteredPrePost}건 · 자동모의생성 ${li.simulationSummary.includedAutoSimulatedPrePost}건`,
        ...(li.simulationSummary.notice ? [`- **모의 데이터 포함 안내:** ${li.simulationSummary.notice}`] : []),
        ...li.limitations.map((l) => `- ${l}`),
      ].join("\n"),
    };
  }

  // ──────────────────── Existing v1.0 Reports (5 types — 100% preserved) ────────────────────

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
