"use client";

import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  Calculator,
  CalendarDays,
  CheckCircle2,
  FileBarChart2,
  Info,
  Layers,
  PlusCircle,
  RotateCcw,
  TrendingUp,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from "recharts";
import { useLearnOps } from "@/context/LearnOpsContext";
import { formatCurrency } from "@/lib/analytics";
import {
  analyzeLearningImpact,
  CourseImpactItem,
  MatrixQuadrant,
  RoiSimulationInput,
  runRoiSimulation,
} from "@/lib/learning-impact";
import { generateReportMarkdown } from "@/lib/report-generator";
import { ALL_DEPARTMENTS, ALL_RANKS } from "@/lib/skill-gap";
import { Department, Rank, SimulationFilterMode, UNAPPLIED_REASONS, UnappliedReason } from "@/lib/types";

const QUADRANT_COLOR: Record<MatrixQuadrant, string> = {
  excellent: "#0F766E",
  needs_practice: "#F59E0B",
  needs_delivery: "#2563EB",
  needs_redesign: "#E85D3F",
  insufficient_data: "#94A3B8",
};

export function LearningImpactView() {
  const {
    dataset,
    setDemoReferenceDate,
    createFollowupTargetsForCourse,
    recordFollowupSurvey,
    saveReport,
    setActiveTab,
  } = useLearnOps();

  const [deptFilter, setDeptFilter] = useState<Department | "전체">("전체");
  const [rankFilter, setRankFilter] = useState<Rank | "전체">("전체");
  const [catFilter, setCatFilter] = useState<string>("전체");
  const [satThreshold, setSatThreshold] = useState<number>(3.8);
  const [applyThreshold, setApplyThreshold] = useState<number>(60);
  const [selectedCourseId, setSelectedCourseId] = useState<string>("");
  const [timelineMode, setTimelineMode] = useState<"all" | "cohort">("all");
  const [simulationFilter, setSimulationFilter] = useState<SimulationFilterMode>("all");

  // Follow-up target & survey entry state
  const [fuCourseId, setFuCourseId] = useState<string>(dataset.courses[0]?.id ?? "CRS-004");
  const [fuCheckpoint, setFuCheckpoint] = useState<7 | 30 | 90>(30);
  const [fuEmpId, setFuEmpId] = useState<string>("");
  const [fuApplied, setFuApplied] = useState<boolean>(true);
  const [fuScore, setFuScore] = useState<number>(4);
  const [fuSavedMin, setFuSavedMin] = useState<number>(60);
  const [fuReason, setFuReason] = useState<UnappliedReason>("실습 부족");
  const [fuCase, setFuCase] = useState<string>("교육에서 배운 프롬프트 구조를 주간 보고서 초안에 적용했습니다.");

  // ROI simulator state
  const [roiInput, setRoiInput] = useState<RoiSimulationInput>({
    participants: 60,
    trainingCostKrw: 12_000_000,
    hourlyWageKrw: 38_000,
    weeklySavedHoursPerPerson: 1.2,
    applicationRatePct: 65,
    durationWeeks: 16,
    attributionRatePct: 50,
  });

  const impact = useMemo(
    () =>
      analyzeLearningImpact(dataset, {
        referenceDate: dataset.referenceDate,
        department: deptFilter,
        rank: rankFilter,
        category: catFilter,
        satThreshold,
        applyThreshold,
        simulationFilter,
      }),
    [dataset, deptFilter, rankFilter, catFilter, satThreshold, applyThreshold, simulationFilter]
  );

  const roiResult = useMemo(() => runRoiSimulation(roiInput), [roiInput]);

  // Prioritize attendees of selected follow-up course so newly registered courses work seamlessly
  const fuCandidateEmployees = useMemo(() => {
    const attendeeIds = new Set(
      dataset.enrollments
        .filter((e) => e.courseId === fuCourseId && e.status !== "취소")
        .map((e) => e.employeeId)
    );
    const attendees = dataset.employees.filter((e) => attendeeIds.has(e.id));
    const others = dataset.employees.filter((e) => !attendeeIds.has(e.id)).slice(0, 60);
    return { attendees, combined: [...attendees, ...others] };
  }, [dataset.employees, dataset.enrollments, fuCourseId]);

  const effectiveFuEmpId =
    fuEmpId && fuCandidateEmployees.combined.some((e) => e.id === fuEmpId)
      ? fuEmpId
      : fuCandidateEmployees.combined[0]?.id ?? dataset.employees[0]?.id ?? "";

  const activeTimeline =
    timelineMode === "cohort" ? impact.matchedCohortSummary.timeline : impact.timelineSeries;

  const scatterData = useMemo(
    () =>
      impact.courseImpacts
        .filter((ci) => ci.quadrant !== "insufficient_data" && ci.avgSatisfaction !== null && ci.day30ApplyRate !== null)
        .map((ci) => ({
          courseId: ci.course.id,
          title: ci.course.title,
          x: ci.avgSatisfaction!,
          y: ci.day30ApplyRate!,
          z: Math.max(12, ci.day30Responses),
          quadrant: ci.quadrant,
          quadrantLabel: ci.quadrantLabel,
        })),
    [impact.courseImpacts]
  );

  const insufficientCourses = useMemo(
    () => impact.courseImpacts.filter((ci) => ci.quadrant === "insufficient_data"),
    [impact.courseImpacts]
  );

  const selectedCourseDetail: CourseImpactItem | undefined = useMemo(() => {
    if (selectedCourseId) {
      return impact.courseImpacts.find((ci) => ci.course.id === selectedCourseId);
    }
    return impact.courseImpacts.find((ci) => ci.quadrant === "needs_practice") ?? impact.courseImpacts[0];
  }, [impact.courseImpacts, selectedCourseId]);

  const handleGenerateImpactReport = () => {
    const rep = generateReportMarkdown("learning-impact", dataset);
    saveReport({
      type: "learning-impact",
      title: rep.title,
      periodLabel: rep.periodLabel,
      contentMarkdown: rep.markdown,
    });
    setActiveTab("reports");
  };

  const categories = Array.from(new Set(dataset.courses.map((c) => c.category)));
  const empStat = impact.employeeLevelStats;
  const recStat = impact.recordLevelStats;
  const ret = impact.retentionAnalysis;

  return (
    <div className="space-y-5">
      {/* Header + Filters + Demo Reference Date Switcher */}
      <section className="bg-white border border-line rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <TrendingUp className="w-5 h-5 text-coral-500 shrink-0" />
            <div>
              <h1 className="text-[16px] font-semibold text-ink-950">
                Learning Impact Analytics — 교육 효과 및 실무 적용 분석 (Kirkpatrick 4단계)
              </h1>
              <p className="text-[11.5px] text-ink-500 mt-0.5">
                고유 직원 기준 통계 검정과 대응 기록 기술통계 분리, 전체 응답 vs 동일 표본 추적, 90일 적용률과 실제 유지율(30→90일) 구분 분석을 제공합니다.
              </p>
            </div>
          </div>
          <button
            onClick={handleGenerateImpactReport}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-ink-950 text-white rounded-md text-[12px] font-medium hover:bg-ink-900"
          >
            <FileBarChart2 className="w-3.5 h-3.5" />교육 효과 분석 보고서 생성
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 pt-2 border-t border-line-subtle items-end">
          <div className="md:col-span-2">
            <label className="block text-[10.5px] text-ink-500 mb-1">부서 필터</label>
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value as Department | "전체")}
              className="w-full text-[12px] border border-line rounded-md px-2 py-1.5 bg-white"
            >
              <option value="전체">전체 부서</option>
              {ALL_DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="block text-[10.5px] text-ink-500 mb-1">직급 필터</label>
            <select
              value={rankFilter}
              onChange={(e) => setRankFilter(e.target.value as Rank | "전체")}
              className="w-full text-[12px] border border-line rounded-md px-2 py-1.5 bg-white"
            >
              <option value="전체">전체 직급</option>
              {ALL_RANKS.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="block text-[10.5px] text-ink-500 mb-1">카테고리</label>
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="w-full text-[12px] border border-line rounded-md px-2 py-1.5 bg-white"
            >
              <option value="전체">전체 카테고리</option>
              {categories.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="block text-[10.5px] text-ink-500 mb-1">모의 평가 포함 여부</label>
            <select
              aria-label="모의 평가 포함 여부"
              value={simulationFilter}
              onChange={(e) => setSimulationFilter(e.target.value as SimulationFilterMode)}
              className="w-full text-[12px] border border-line rounded-md px-2 py-1.5 bg-white"
            >
              <option value="all">전체 포함 (시드+직접+자동모의)</option>
              <option value="exclude_auto_simulated">자동 생성 모의 평가 제외</option>
              <option value="user_input_only">직접 입력·업로드만 분석</option>
            </select>
          </div>
          <div className="md:col-span-3">
            <label className="block text-[10.5px] text-ink-500 mb-1 flex items-center gap-1">
              <CalendarDays className="w-3 h-3 text-coral-500" />
              데모 기준일 변경 (+30일/+90일)
            </label>
            <div className="flex gap-1">
              <input
                type="date"
                value={dataset.referenceDate}
                onChange={(e) => setDemoReferenceDate(e.target.value)}
                className="flex-1 min-w-0 text-[11.5px] border border-line rounded-md px-1.5 py-1.5 bg-white"
              />
              <button
                type="button"
                onClick={() => setDemoReferenceDate("2026-12-28")}
                className="px-1.5 py-1 text-[10.5px] rounded border border-line hover:bg-surface-muted shrink-0"
              >
                12/28
              </button>
              <button
                type="button"
                onClick={() => setDemoReferenceDate("2027-02-15")}
                className="px-1.5 py-1 text-[10.5px] rounded border border-coral-300 bg-coral-50 text-coral-700 hover:bg-coral-100 shrink-0"
              >
                2/15
              </button>
            </div>
          </div>
          <div className="md:col-span-1">
            <button
              onClick={() => {
                setDeptFilter("전체");
                setRankFilter("전체");
                setCatFilter("전체");
                setSimulationFilter("all");
              }}
              className="w-full inline-flex items-center justify-center gap-1 py-1.5 border border-line rounded-md text-[11.5px] text-ink-600 hover:bg-surface-muted"
            >
              <RotateCcw className="w-3 h-3" />초기화
            </button>
          </div>
        </div>

        {/* Separated Pre/Post Sample Breakdown Strip */}
        <div className="bg-surface-subtle border border-line-subtle rounded-md px-3 py-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-ink-700">
          <span className="font-semibold text-ink-950">사전·사후 평가 표본 구조 (동적 집계):</span>
          <span>전체 임직원 <strong>{dataset.employees.length}명</strong></span>
          <span>고유 참여 직원 <strong className="text-teal-800">{impact.kpi.uniqueMatchedEmployees}명</strong></span>
          <span>대응 평가 기록 <strong>{impact.kpi.matchedPrePostRecords}건</strong></span>
          <span>분석 대상 과정 <strong>{impact.kpi.analyzedCourseCount}개</strong></span>
          <span>전체 평가 기록 <strong>{impact.kpi.totalPrePostRecords}건</strong> (사전만 {impact.kpi.preOnlyRecords}건 · 사후만 {impact.kpi.postOnlyRecords}건 제외)</span>
          <span className="text-ink-500">
            출처: 시드 {impact.simulationSummary.seedPrePost}건 · 직접입력/업로드 {impact.simulationSummary.userEnteredPrePost}건 · 자동모의 {impact.simulationSummary.includedAutoSimulatedPrePost}건
          </span>
        </div>

        {impact.simulationSummary.notice && (
          <div className="bg-amber-50 border border-amber-200 rounded-md px-3 py-2 text-[11.5px] text-amber-900 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
            <span>{impact.simulationSummary.notice}</span>
          </div>
        )}
      </section>

      {/* 8 Separated Impact KPI Cards (Application Rate vs Retention Rate clearly separated!) */}
      <section className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
        <ImpactKpi label="교육 이수율" value={`${impact.kpi.completionRate}%`} sub="필터 과정 유효 신청 기준" />
        <ImpactKpi label="교육 만족도 (L1)" value={`${impact.kpi.avgSatisfaction}/5.0`} sub="직후 만족도 설문 평균" />
        <ImpactKpi
          label="사전·사후 변화 (고유 직원)"
          value={empStat.eligible ? `${empStat.meanDiff > 0 ? "+" : ""}${empStat.meanDiff}점` : "표본 부족"}
          sub={`고유 직원 ${impact.kpi.uniqueMatchedEmployees}명 · 기록 ${impact.kpi.matchedPrePostRecords}건(+${recStat.meanDiff}점)`}
          highlight
        />
        <ImpactKpi
          label="30일 실무 적용률"
          value={impact.kpi.day30ApplyRate !== null ? `${impact.kpi.day30ApplyRate}%` : "미도래"}
          sub={`전체 응답 ${impact.timelineSeries[1].appliedCount}/${impact.timelineSeries[1].responses}건`}
        />
        <ImpactKpi
          label="90일 실무 적용률"
          value={impact.kpi.day90ApplyRate !== null ? `${impact.kpi.day90ApplyRate}%` : "미도래"}
          sub={`전체 응답 ${impact.timelineSeries[2].appliedCount}/${impact.timelineSeries[2].responses}건 (유지율 아님)`}
        />
        <ImpactKpi
          label="실제 30→90일 유지율"
          value={ret.retentionRate !== null ? `${ret.retentionRate}%` : "미도래"}
          sub={`유지 ${ret.day90RetainedCount}/${ret.day30AppliedAndDay90Responded}건 · 도래 미응답 ${ret.day90NonResponseCount}건 별도`}
          highlight
        />
        <ImpactKpi
          label="후속 설문 응답률 (30일)"
          value={`${impact.kpi.followupResponseRate}%`}
          sub={`30일 도래 참석자 ${impact.kpi.totalAttendedEligible}건 대비`}
        />
        <ImpactKpi label="비용 대비 추정효과" value={impact.kpi.estimatedCostBenefitRatio} sub="가정 기반 추정치(실제 성과 아님)" />
      </section>

      {/* Kirkpatrick 4-Level Framework + Dual Statistical Pre/Post Card (B: Unique Employee vs A: Record Descriptive) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 bg-white border border-line rounded-lg p-4 space-y-2.5">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-coral-500" />
            <h2 className="text-[14px] font-semibold text-ink-950">Kirkpatrick 4단계 평가 체계 (측정 가능 vs 추가 필요)</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-[11.5px] text-left">
              <thead className="bg-surface-subtle border-y border-line text-[11px] text-ink-500">
                <tr>
                  <th className="py-2 px-2.5">단계</th>
                  <th className="py-2 px-2.5">현재 측정 요약</th>
                  <th className="py-2 px-2.5">추가로 필요한 데이터</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-subtle">
                {impact.kirkpatrick.map((k) => (
                  <tr key={k.level}>
                    <td className="py-2 px-2.5 font-semibold text-ink-900 whitespace-nowrap">
                      {k.level} · {k.name}
                    </td>
                    <td className="py-2 px-2.5 text-ink-800">{k.measuredSummary}</td>
                    <td className="py-2 px-2.5 text-ink-500">{k.additionalDataNeeded}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* AI Specific Indicators */}
          <div className="pt-2 border-t border-line-subtle">
            <div className="text-[12px] font-semibold text-ink-900 mb-2">
              AI·데이터 교육 특화 전후 변화 지표 (사전·사후 동일 대응 기록 {impact.aiSpecificMetrics.pairedCount}건 기준)
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
              <MiniMetric label="주간 AI 활용 빈도" value={`${impact.aiSpecificMetrics.avgWeeklyAiFreqBefore} → ${impact.aiSpecificMetrics.avgWeeklyAiFreqAfter}회`} />
              <MiniMetric label="AI 활용 자신감(5점)" value={`${impact.aiSpecificMetrics.avgConfidenceBefore} → ${impact.aiSpecificMetrics.avgConfidenceAfter}`} />
              <MiniMetric label="업무 자동화 경험률" value={`${impact.aiSpecificMetrics.automationExpBeforePct}% → ${impact.aiSpecificMetrics.automationExpAfterPct}%`} />
              <MiniMetric label="반복업무 소요시간" value={`${impact.aiSpecificMetrics.avgTaskMinutesBefore} → ${impact.aiSpecificMetrics.avgTaskMinutesAfter}분`} />
              <MiniMetric label="보고서 작성 시간" value={`${impact.aiSpecificMetrics.avgReportMinutesBefore} → ${impact.aiSpecificMetrics.avgReportMinutesAfter}분`} />
              <MiniMetric label="프롬프트 역량 점수" value={`${impact.aiSpecificMetrics.avgPromptSkillBefore} → ${impact.aiSpecificMetrics.avgPromptSkillAfter}점`} />
              <MiniMetric label="AI 실무 지속 활용률" value={`${impact.aiSpecificMetrics.aiExperienceRate}%`} />
              <MiniMetric label="추가 학습 참여율" value={`${impact.aiSpecificMetrics.continuedLearningRate}%`} />
            </div>
          </div>
        </div>

        {/* Paired Statistical Test Card (Separated B: Unique Employee & A: Record Descriptive) */}
        <div className="lg:col-span-5 bg-white border border-line rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[14px] font-semibold text-ink-950">사전·사후 통계 검정 (반복 관측 보정)</h2>
            <span className="text-[10.5px] px-2 py-0.5 rounded bg-surface-subtle border border-line text-ink-700 shrink-0">
              {empStat.recommendedTest}
            </span>
          </div>

          {empStat.eligible ? (
            <>
              <div className="text-[11px] font-semibold text-teal-800">
                [주 분석 B] 고유 참여 직원 기준 (n = {empStat.uniqueEmployeeCount}명, 직원별 평균 변화량 집계)
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11.5px]">
                <div className="border border-line-subtle rounded p-2.5 bg-surface-subtle/50">
                  <div className="text-ink-500">사전 평균 / 중앙값 / SD</div>
                  <div className="font-semibold tabular-nums text-ink-950 mt-0.5">
                    {empStat.preMean} / {empStat.preMedian} / {empStat.preSd}
                  </div>
                </div>
                <div className="border border-line-subtle rounded p-2.5 bg-surface-subtle/50">
                  <div className="text-ink-500">사후 평균 / 중앙값 / SD</div>
                  <div className="font-semibold tabular-nums text-teal-800 mt-0.5">
                    {empStat.postMean} / {empStat.postMedian} / {empStat.postSd}
                  </div>
                </div>
                <div className="border border-line-subtle rounded p-2.5">
                  <div className="text-ink-500">평균 변화 (95% 신뢰구간)</div>
                  <div className="font-semibold tabular-nums text-coral-600 mt-0.5">
                    {empStat.meanDiff > 0 ? "+" : ""}{empStat.meanDiff}점 [{empStat.ci95Low}, {empStat.ci95High}]
                  </div>
                </div>
                <div className="border border-line-subtle rounded p-2.5">
                  <div className="text-ink-500">t · df · p-value · Cohen&apos;s d</div>
                  <div className="font-semibold tabular-nums text-ink-900 mt-0.5">
                    t={empStat.tStat} (df={empStat.df}) · {empStat.pValueDisplay} · d={empStat.cohensDz}
                  </div>
                </div>
              </div>

              {/* Record-level descriptive summary with cluster bootstrap */}
              <div className="border border-line rounded-md p-2.5 bg-surface-subtle/40 text-[11px] space-y-1">
                <div className="font-semibold text-ink-900">
                  [보조 A] 교육과정별 대응 평가 기록 기준 기술통계 (n = {recStat.matchedRecords}건 · {recStat.analyzedCourseCount}개 과정)
                </div>
                <div className="text-ink-700 tabular-nums">
                  사전 {recStat.preMean}점 → 사후 {recStat.postMean}점 · 평균 변화{" "}
                  <strong>{recStat.meanDiff > 0 ? "+" : ""}{recStat.meanDiff}점</strong> (SD {recStat.diffSd})
                  {recStat.clusterBootstrapCi95Low !== null && (
                    <> · 직원 군집 부트스트랩 95% CI [{recStat.clusterBootstrapCi95Low}, {recStat.clusterBootstrapCi95High}]</>
                  )}
                </div>
                <div className="text-ink-500 text-[10.5px]">
                  ※ 동일 직원의 복수 과정 참여가 포함되어 독립된 {recStat.matchedRecords}명으로 간주하지 않습니다.
                </div>
              </div>

              <div className="bg-teal-50/50 border border-teal-200 rounded-md p-3 text-[11.5px] text-ink-800 leading-relaxed">
                <div className="font-semibold text-teal-900 mb-0.5">HRD 담당자를 위한 쉬운 해석</div>
                {empStat.plainLanguageExplanation}
              </div>
            </>
          ) : (
            <div className="p-4 rounded-md border border-amber-200 bg-amber-50 text-[12px] text-amber-900">
              {empStat.insufficientReason}
            </div>
          )}

          <div className="border border-amber-200 bg-amber-50/50 rounded-md p-2.5 text-[11px] text-amber-900 space-y-1">
            <div className="font-semibold flex items-center gap-1">
              <AlertCircle className="w-3.5 h-3.5" />인과 단정 금지 및 분석 한계
            </div>
            {impact.limitations.slice(0, 3).map((l, i) => (
              <div key={i}>• {l}</div>
            ))}
          </div>
        </div>
      </section>

      {/* Education Effectiveness 2x2 Matrix + Clicked Course Detail */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-8 bg-white border border-line rounded-lg p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[14px] font-semibold text-ink-950">
                교육 효과 매트릭스 (X: 만족도 vs Y: 30일 실무 적용률)
              </h2>
              <p className="text-[11px] text-ink-500">
                데이터 포인트를 클릭하면 우측에 해당 교육과정의 세부 전후 통계·적용률·실제 유지율이 표시됩니다.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <label className="flex items-center gap-1">
                만족도 기준
                <input
                  type="number"
                  step={0.1}
                  min={2}
                  max={4.8}
                  value={satThreshold}
                  onChange={(e) => setSatThreshold(Number(e.target.value))}
                  className="w-14 border border-line rounded px-1.5 py-0.5 tabular-nums"
                />
              </label>
              <label className="flex items-center gap-1">
                적용률 기준(%)
                <input
                  type="number"
                  step={5}
                  min={20}
                  max={90}
                  value={applyThreshold}
                  onChange={(e) => setApplyThreshold(Number(e.target.value))}
                  className="w-14 border border-line rounded px-1.5 py-0.5 tabular-nums"
                />
              </label>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 text-[11px]">
            <QuadBadge label="우수·확대 검토" count={impact.matrixCounts.excellent} color="bg-teal-50 text-teal-800 border-teal-200" />
            <QuadBadge label="실습 강화 필요" count={impact.matrixCounts.needs_practice} color="bg-amber-50 text-amber-800 border-amber-200" />
            <QuadBadge label="전달 개선 필요" count={impact.matrixCounts.needs_delivery} color="bg-blue-50 text-blue-800 border-blue-200" />
            <QuadBadge label="전반 재검토" count={impact.matrixCounts.needs_redesign} color="bg-coral-50 text-coral-800 border-coral-200" />
            <QuadBadge label="데이터 부족/미도래" count={impact.matrixCounts.insufficient_data} color="bg-surface-muted text-ink-600 border-line" />
          </div>

          <ResponsiveContainer width="100%" height={290}>
            <ScatterChart margin={{ top: 12, right: 16, bottom: 8, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#EEF0F3" />
              <XAxis type="number" dataKey="x" name="만족도" domain={[2.0, 5.0]} unit="점" tick={{ fontSize: 11 }} />
              <YAxis type="number" dataKey="y" name="30일 적용률" domain={[0, 100]} unit="%" tick={{ fontSize: 11 }} />
              <ZAxis type="number" dataKey="z" range={[70, 260]} />
              <ReferenceLine x={satThreshold} stroke="#64748B" strokeDasharray="4 4" />
              <ReferenceLine y={applyThreshold} stroke="#64748B" strokeDasharray="4 4" />
              <Tooltip
                cursor={{ strokeDasharray: "3 3" }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const p = payload[0].payload;
                  return (
                    <div className="bg-white border border-line rounded-md p-2.5 shadow-sm text-[11.5px]">
                      <div className="font-semibold text-ink-950">{p.courseId} · {p.title}</div>
                      <div className="text-ink-600 mt-0.5">만족도 {p.x}점 · 30일 적용률 {p.y}%</div>
                      <div className="text-coral-600 font-medium mt-0.5">{p.quadrantLabel} (클릭하여 상세 보기)</div>
                    </div>
                  );
                }}
              />
              <Scatter
                name="교육과정"
                data={scatterData}
                onClick={(point) => {
                  if (point?.courseId) setSelectedCourseId(point.courseId);
                }}
                cursor="pointer"
              >
                {scatterData.map((entry) => (
                  <Cell key={entry.courseId} fill={QUADRANT_COLOR[entry.quadrant as MatrixQuadrant]} />
                ))}
              </Scatter>
            </ScatterChart>
          </ResponsiveContainer>

          {insufficientCourses.length > 0 && (
            <div className="text-[11px] bg-surface-subtle border border-line-subtle rounded p-2.5">
              <span className="font-semibold text-ink-800">별도 분류(데이터 부족 / 30일 미도래 {insufficientCourses.length}개 과정): </span>
              <span className="text-ink-600">
                {insufficientCourses.slice(0, 6).map((c) => `${c.course.id}(${c.availability.day30Ready ? `응답 ${c.day30Responses}건` : "미도래"})`).join(", ")}
                {insufficientCourses.length > 6 ? ` 외 ${insufficientCourses.length - 6}개` : ""}
              </span>
            </div>
          )}
        </div>

        {/* Selected Course Detail Panel (C. Per-Course Analysis) */}
        <aside className="xl:col-span-4 bg-white border border-line rounded-lg p-4 space-y-3 h-fit">
          <div className="flex items-center justify-between pb-2 border-b border-line">
            <div className="text-[12px] font-semibold text-ink-950">선택 교육과정 세부 성과 (분석 기준 C)</div>
            <select
              value={selectedCourseDetail?.course.id ?? ""}
              onChange={(e) => setSelectedCourseId(e.target.value)}
              className="text-[11px] border border-line rounded px-2 py-1 max-w-[180px]"
            >
              {impact.courseImpacts.map((ci) => (
                <option key={ci.course.id} value={ci.course.id}>
                  {ci.course.id} · {ci.course.title.slice(0, 14)}
                </option>
              ))}
            </select>
          </div>
          {selectedCourseDetail && (
            <div className="space-y-2.5 text-[12px]">
              <div className="font-semibold text-ink-950">{selectedCourseDetail.course.title}</div>
              <div className="text-[11px] px-2.5 py-1.5 rounded bg-surface-subtle border border-line">
                분류: <strong>{selectedCourseDetail.quadrantLabel}</strong>
                <div className="text-ink-600 mt-0.5">{selectedCourseDetail.quadrantAction}</div>
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11.5px]">
                <MiniMetric label="만족도 (L1)" value={selectedCourseDetail.avgSatisfaction !== null ? `${selectedCourseDetail.avgSatisfaction} / 5.0` : "N/A"} />
                <MiniMetric
                  label="전후 점수 (과정 동일 참여자)"
                  value={
                    selectedCourseDetail.statTest.eligible
                      ? `${selectedCourseDetail.statTest.meanDiff > 0 ? "+" : ""}${selectedCourseDetail.statTest.meanDiff}점 (n=${selectedCourseDetail.statTest.matchedCount}명)`
                      : selectedCourseDetail.statTest.zeroVariance
                      ? `${selectedCourseDetail.statTest.meanDiff > 0 ? "+" : ""}${selectedCourseDetail.statTest.meanDiff}점 (분산 0 · 검정 불가)`
                      : `표본 부족(${selectedCourseDetail.statTest.matchedCount}명)`
                  }
                />
                <MiniMetric
                  label="7일 / 30일 적용률"
                  value={`${selectedCourseDetail.day7ApplyRate !== null ? `${selectedCourseDetail.day7ApplyRate}% (${selectedCourseDetail.day7AppliedCount}/${selectedCourseDetail.day7Responses})` : "미도래"} / ${selectedCourseDetail.day30ApplyRate !== null ? `${selectedCourseDetail.day30ApplyRate}%` : "미도래"}`}
                />
                <MiniMetric
                  label="90일 적용률 / 30→90 유지율"
                  value={`${selectedCourseDetail.day90ApplyRate !== null ? `${selectedCourseDetail.day90ApplyRate}%` : "미도래"} / ${selectedCourseDetail.actualRetentionRate !== null ? `${selectedCourseDetail.actualRetentionRate}% (${selectedCourseDetail.actualRetentionNumerator}/${selectedCourseDetail.actualRetentionDenominator})` : "표본 없음"}`}
                />
              </div>
              {selectedCourseDetail.decayDetected && (
                <div className="text-[11px] bg-coral-50 border border-coral-200 text-coral-800 rounded p-2">
                  시간 경과 적용률 하락 관찰({selectedCourseDetail.decayBasisNote}): 리프레시 실습·CoP 연계를 권장합니다.
                </div>
              )}
              <div className="text-[11px] text-ink-600">
                과정 참석 {selectedCourseDetail.attendedCount}명 · 사전/사후 동일 참여자 {selectedCourseDetail.statTest.matchedCount}명 (사전만 {selectedCourseDetail.statTest.preOnlyCount}건 · 사후만 {selectedCourseDetail.statTest.postOnlyCount}건 제외)
              </div>
            </div>
          )}
        </aside>
      </section>

      {/* Charts Row: All vs Same-Cohort Timeline Toggle + Dept Comparison + Unapplied Reasons */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-white border border-line rounded-lg p-4 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-[13px] font-semibold text-ink-950">시점별 실무 적용률 (7일 · 30일 · 90일)</h3>
              <p className="text-[11px] text-ink-500">
                {timelineMode === "all"
                  ? "각 시점 전체 유효 응답 기준 실무 적용률"
                  : `7·30·90일 모두 응답한 동일 표본 ${impact.matchedCohortSummary.cohortRecordCount}건(직원 ${impact.matchedCohortSummary.cohortUniqueEmployees}명)`}
              </p>
            </div>
            <div className="inline-flex border border-line rounded overflow-hidden shrink-0 text-[10.5px]">
              <button
                type="button"
                onClick={() => setTimelineMode("all")}
                className={`px-2 py-1 font-medium ${timelineMode === "all" ? "bg-ink-950 text-white" : "bg-white text-ink-700"}`}
              >
                전체 응답
              </button>
              <button
                type="button"
                onClick={() => setTimelineMode("cohort")}
                className={`px-2 py-1 font-medium ${timelineMode === "cohort" ? "bg-coral-500 text-white" : "bg-white text-ink-700"}`}
              >
                동일 표본({impact.matchedCohortSummary.cohortRecordCount})
              </button>
            </div>
          </div>

          <ResponsiveContainer width="100%" height={180}>
            <LineChart data={activeTimeline}>
              <CartesianGrid strokeDasharray="3 3" stroke="#EEF0F3" />
              <XAxis dataKey="checkpoint" tick={{ fontSize: 11 }} />
              <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
              <Tooltip
                formatter={(val) => [`${val}%`, timelineMode === "cohort" ? "동일 표본 적용률" : "전체 응답 적용률"]}
              />
              <Line
                type="monotone"
                dataKey="applyRate"
                name="실무 적용률(%)"
                stroke={timelineMode === "cohort" ? "#0F766E" : "#E85D3F"}
                strokeWidth={2.5}
                dot={{ r: 4 }}
              />
            </LineChart>
          </ResponsiveContainer>

          <div className="grid grid-cols-3 gap-1.5 text-[10.5px] tabular-nums">
            {activeTimeline.map((pt) => (
              <div key={pt.checkpoint} className="border border-line-subtle rounded p-1.5 bg-surface-subtle/50 text-center">
                <div className="text-ink-500">{pt.checkpoint}</div>
                <div className="font-semibold text-ink-950">{pt.applyRate !== null ? `${pt.applyRate}%` : "미도래"}</div>
                <div className="text-ink-500">{pt.appliedCount}/{pt.responses}건</div>
              </div>
            ))}
          </div>

          <p className="text-[10.5px] text-ink-500 leading-snug">
            ※ 전체 응답 기준은 시점별 도래 과정과 응답자 구성이 달라 단순 비교로 효과 감소를 단정할 수 없습니다. 동일 표본({impact.matchedCohortSummary.cohortRecordCount}건) 및 아래 실제 유지율(30→90일)과 함께 해석하세요.
          </p>
        </div>

        <div className="bg-white border border-line rounded-lg p-4">
          <h3 className="text-[13px] font-semibold text-ink-950">부서별 30일 실무 적용률 & 전후 향상</h3>
          <p className="text-[11px] text-ink-500 mb-3">고유 직원 기준 전후 변화(점) · 5건 미만 소표본 부서 적용률 보호</p>
          <ResponsiveContainer width="100%" height={235}>
            <BarChart data={impact.byDepartment}>
              <CartesianGrid strokeDasharray="3 3" stroke="#EEF0F3" />
              <XAxis dataKey="department" tick={{ fontSize: 10 }} />
              <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="day30ApplyRate" name="30일 적용률(%)" fill="#0F766E" radius={[3, 3, 0, 0]} />
              <Bar dataKey="scoreDelta" name="전후 변화(고유직원, 점)" fill="#1E293B" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="bg-white border border-line rounded-lg p-4">
          <h3 className="text-[13px] font-semibold text-ink-950">실무 미적용 원인 분석 & 후속 추천</h3>
          <p className="text-[11px] text-ink-500 mb-2">미적용 응답 사유 집계 및 원인별 개선 방향</p>
          <div className="space-y-2 max-h-[245px] overflow-y-auto pr-1">
            {impact.unappliedReasons.map((r) => (
              <div key={r.reason} className="border border-line-subtle rounded p-2 text-[11px]">
                <div className="flex justify-between font-semibold text-ink-900">
                  <span>{r.reason}</span>
                  <span className="text-coral-600 tabular-nums">{r.count}건 ({r.sharePct}%)</span>
                </div>
                <div className="text-ink-600 mt-0.5">{r.improvementAction}</div>
                <div className="text-teal-700 font-medium mt-0.5">후속 추천: {r.recommendedCourseTitle}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Dedicated Actual Retention (30d -> 90d) & Attrition Breakdown Section */}
      <section className="bg-white border border-line rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[14px] font-semibold text-ink-950">
              실제 실무 적용 유지율(30일 적용 → 90일 계속 적용) 및 미응답·이탈 현황
            </h2>
            <p className="text-[11px] text-ink-500 mt-0.5">{ret.methodologyNote}</p>
          </div>
          <span className="text-[11px] px-2.5 py-1 rounded bg-teal-50 border border-teal-200 text-teal-800 font-semibold tabular-nums">
            실제 30→90일 유지율: {ret.retentionRate !== null ? `${ret.retentionRate}% (${ret.day90RetainedCount}/${ret.day30AppliedAndDay90Responded}건)` : "미도래"}
          </span>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5 text-[11.5px]">
          <MiniMetric label="30일 적용 응답 전체" value={`${ret.day30AppliedTotal}건`} />
          <MiniMetric label="90일 재응답 완료 (유지율 분모)" value={`${ret.day30AppliedAndDay90Responded}건`} />
          <MiniMetric label="90일 계속 적용 유지 (분자)" value={`${ret.day90RetainedCount}건 (중단 ${ret.day90DroppedCount}건)`} />
          <MiniMetric label="90일 시점 미도래 (분모 제외)" value={`${ret.day90NotReadyCount}건`} />
          <MiniMetric label="90일 도래 후 미응답 이탈 (미적용 처리 금지)" value={`${ret.day90NonResponseCount}건`} />
        </div>

        {ret.courseRetention.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-[11.5px] text-left">
              <thead className="bg-surface-subtle border-y border-line text-[11px] text-ink-500">
                <tr>
                  <th className="py-2 px-2.5">교육과정</th>
                  <th className="py-2 px-2.5 text-right">30일 적용</th>
                  <th className="py-2 px-2.5 text-right">90일 응답(분모)</th>
                  <th className="py-2 px-2.5 text-right">90일 유지(분자)</th>
                  <th className="py-2 px-2.5 text-right">90일 미응답/미도래</th>
                  <th className="py-2 px-2.5 text-right">실제 유지율</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-subtle tabular-nums">
                {ret.courseRetention.slice(0, 10).map((cr) => (
                  <tr key={cr.courseId}>
                    <td className="py-1.5 px-2.5 font-medium text-ink-900">{cr.courseId} · {cr.title}</td>
                    <td className="py-1.5 px-2.5 text-right text-ink-700">{cr.day30AppliedCount}건</td>
                    <td className="py-1.5 px-2.5 text-right text-ink-700">{cr.day30AppliedAndDay90Responded}건</td>
                    <td className="py-1.5 px-2.5 text-right text-teal-800 font-semibold">{cr.day90RetainedCount}건</td>
                    <td className="py-1.5 px-2.5 text-right text-ink-500">{cr.day90MissingCount}건</td>
                    <td className="py-1.5 px-2.5 text-right font-semibold">
                      {cr.retentionRate !== null ? `${cr.retentionRate}%` : "미도래/응답없음"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Optional ROI Simulator + Follow-up Target & Input Panel */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* ROI Simulator */}
        <div className="lg:col-span-7 bg-white border border-line rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[14px] font-semibold text-ink-950 flex items-center gap-1.5">
              <Calculator className="w-4 h-4 text-coral-500" />
              선택형 교육 투자 효과(ROI) 시뮬레이터
            </h2>
            <span className="text-[10.5px] px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800">
              가정 기반 추정치 · 실제 기업 성과 아님
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11.5px]">
            <NumInput label="참여 인원(명)" value={roiInput.participants} onChange={(v) => setRoiInput((p) => ({ ...p, participants: v }))} />
            <NumInput label="교육 비용(원)" value={roiInput.trainingCostKrw} onChange={(v) => setRoiInput((p) => ({ ...p, trainingCostKrw: v }))} />
            <NumInput label="시간당 인건비(원)" value={roiInput.hourlyWageKrw} onChange={(v) => setRoiInput((p) => ({ ...p, hourlyWageKrw: v }))} />
            <NumInput label="주간 절감(시간/인)" step={0.1} value={roiInput.weeklySavedHoursPerPerson} onChange={(v) => setRoiInput((p) => ({ ...p, weeklySavedHoursPerPerson: v }))} />
            <NumInput label="실제 적용률(%)" value={roiInput.applicationRatePct} onChange={(v) => setRoiInput((p) => ({ ...p, applicationRatePct: v }))} />
            <NumInput label="지속 기간(주)" value={roiInput.durationWeeks} onChange={(v) => setRoiInput((p) => ({ ...p, durationWeeks: v }))} />
            <NumInput label="교육 기여율(%)" value={roiInput.attributionRatePct} onChange={(v) => setRoiInput((p) => ({ ...p, attributionRatePct: v }))} />
          </div>

          {!roiResult.valid ? (
            <div className="p-3 rounded border border-coral-300 bg-coral-50 text-[11.5px] text-coral-800 space-y-0.5">
              {roiResult.errors.map((err, i) => <div key={i}>• {err}</div>)}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[11.5px] text-left">
                <thead className="bg-surface-subtle border-y border-line text-[11px] text-ink-500">
                  <tr>
                    <th className="py-2 px-2">시나리오</th>
                    <th className="py-2 px-2 text-right">절감 시간</th>
                    <th className="py-2 px-2 text-right">추정 비용 절감</th>
                    <th className="py-2 px-2 text-right">추정 순편익</th>
                    <th className="py-2 px-2 text-right">추정 ROI</th>
                    <th className="py-2 px-2 text-right">회수 기간</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line-subtle tabular-nums">
                  {roiResult.scenarios.map((sc) => (
                    <tr key={sc.scenario} className={sc.scenario === "기준" ? "bg-coral-50/30 font-semibold" : ""}>
                      <td className="py-2 px-2">
                        {sc.scenario} (적용 {sc.appliedRatePct}% · 기여 {sc.attributionPct}% · {sc.durationWeeks}주≈{sc.durationMonths}개월)
                      </td>
                      <td className="py-2 px-2 text-right">{sc.totalSavedHours.toLocaleString()}h</td>
                      <td className="py-2 px-2 text-right">{formatCurrency(sc.estimatedCostSavingsKrw)}</td>
                      <td className={`py-2 px-2 text-right ${sc.netBenefitKrw >= 0 ? "text-teal-700" : "text-coral-600"}`}>
                        {formatCurrency(sc.netBenefitKrw)}
                      </td>
                      <td className="py-2 px-2 text-right">{sc.roiPct !== null ? `${sc.roiPct}%` : "N/A (비용 0원)"}</td>
                      <td className="py-2 px-2 text-right">
                        {sc.recoverableWithinDuration ? (
                          <span className="text-teal-800 font-medium">{sc.paybackLabel}</span>
                        ) : (
                          <div>
                            <div className="text-coral-600 font-medium">{sc.paybackLabel}</div>
                            {sc.theoreticalExtendedPaybackMonths !== null && (
                              <div className="text-[10px] text-ink-500 font-normal">
                                참고(효과 지속 가정 시): {sc.theoreticalExtendedPaybackMonths}개월
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-[10.5px] text-ink-500 flex items-start gap-1">
            <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            {roiResult.disclaimer}
          </p>
        </div>

        {/* Follow-up Target Creation & Manual Entry */}
        <div className="lg:col-span-5 bg-white border border-line rounded-lg p-4 space-y-3 h-fit">
          <h2 className="text-[14px] font-semibold text-ink-950 flex items-center gap-1.5">
            <PlusCircle className="w-4 h-4 text-coral-500" />
            후속 설문 대상자 생성 및 응답 입력
          </h2>
          <div className="grid grid-cols-3 gap-2">
            <select
              aria-label="후속 설문 대상 교육과정"
              value={fuCourseId}
              onChange={(e) => {
                setFuCourseId(e.target.value);
                setFuEmpId("");
              }}
              className="col-span-2 text-[11.5px] border border-line rounded px-2 py-1.5 bg-white"
            >
              {dataset.courses.map((c) => (
                <option key={c.id} value={c.id}>{c.id} · {c.title.slice(0, 18)} ({c.endDate})</option>
              ))}
            </select>
            <select
              aria-label="후속 설문 시점"
              value={fuCheckpoint}
              onChange={(e) => setFuCheckpoint(Number(e.target.value) as 7 | 30 | 90)}
              className="text-[11.5px] border border-line rounded px-2 py-1.5 bg-white"
            >
              <option value={7}>종료 +7일</option>
              <option value={30}>종료 +30일</option>
              <option value={90}>종료 +90일</option>
            </select>
          </div>
          <button
            type="button"
            onClick={() => createFollowupTargetsForCourse(fuCourseId, fuCheckpoint)}
            className="w-full py-1.5 rounded-md border border-ink-950 text-ink-950 text-[12px] font-medium hover:bg-surface-muted"
          >
            선택 과정 +{fuCheckpoint}일 후속 설문 대상자 생성
          </button>

          <div className="pt-2 border-t border-line-subtle space-y-2 text-[11.5px]">
            <div className="font-semibold text-ink-900">
              후속 설문 직접 등록 (과정 수강자 {fuCandidateEmployees.attendees.length}명 우선 표시)
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label="응답 직원 선택"
                value={effectiveFuEmpId}
                onChange={(e) => setFuEmpId(e.target.value)}
                className="text-[11.5px] border border-line rounded px-2 py-1 bg-white"
              >
                {fuCandidateEmployees.combined.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name} ({e.department} · {e.id})
                  </option>
                ))}
              </select>
              <select
                aria-label="실무 적용 여부"
                value={fuApplied ? "yes" : "no"}
                onChange={(e) => setFuApplied(e.target.value === "yes")}
                className="text-[11.5px] border border-line rounded px-2 py-1 bg-white"
              >
                <option value="yes">실무 적용함</option>
                <option value="no">실무 미적용</option>
              </select>
              <label className="flex items-center gap-1.5">
                적용점수(1~5)
                <input type="number" min={1} max={5} value={fuScore} onChange={(e) => setFuScore(Number(e.target.value))} className="w-14 border border-line rounded px-1.5 py-0.5" />
              </label>
              <label className="flex items-center gap-1.5">
                절감(분/주)
                <input type="number" min={0} max={600} value={fuSavedMin} onChange={(e) => setFuSavedMin(Number(e.target.value))} className="w-16 border border-line rounded px-1.5 py-0.5" />
              </label>
            </div>
            {!fuApplied ? (
              <select
                value={fuReason}
                onChange={(e) => setFuReason(e.target.value as UnappliedReason)}
                className="w-full text-[11.5px] border border-line rounded px-2 py-1 bg-white"
              >
                {UNAPPLIED_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
            ) : (
              <input
                value={fuCase}
                onChange={(e) => setFuCase(e.target.value)}
                placeholder="실무 적용 사례 입력"
                className="w-full text-[11.5px] border border-line rounded px-2 py-1.5"
              />
            )}
            <button
              type="button"
              onClick={() =>
                recordFollowupSurvey({
                  courseId: fuCourseId,
                  employeeId: effectiveFuEmpId,
                  checkpointDays: fuCheckpoint,
                  submittedDate: dataset.referenceDate,
                  appliedToWork: fuApplied,
                  applicationScore: fuScore,
                  weeklySavedMinutes: fuApplied ? fuSavedMin : 0,
                  continuedLearning: fuApplied,
                  unappliedReasons: fuApplied ? [] : [fuReason],
                  applicationCase: fuApplied ? fuCase : "",
                })
              }
              className="w-full py-1.5 rounded-md bg-coral-500 text-white text-[12px] font-medium hover:bg-coral-600"
            >
              후속 설문 등록 및 분석 반영
            </button>
          </div>

          {(dataset.followupTargetAssignments ?? []).length > 0 && (
            <div className="pt-2 border-t border-line-subtle space-y-1 max-h-32 overflow-y-auto">
              {(dataset.followupTargetAssignments ?? []).slice(0, 4).map((a) => (
                <div key={a.id} className="text-[10.5px] bg-surface-subtle rounded p-2 border border-line-subtle">
                  <div className="font-medium text-ink-900 flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3 text-teal-600" />
                    {a.courseId} (+{a.checkpointDays}일) · {a.status}
                  </div>
                  <div className="text-ink-500">{a.note}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

function ImpactKpi({ label, value, sub, highlight }: { label: string; value: string; sub: string; highlight?: boolean }) {
  return (
    <div className={`bg-white border rounded-lg p-3 ${highlight ? "border-ink-900" : "border-line"}`}>
      <div className="text-[10.5px] font-medium text-ink-500 truncate">{label}</div>
      <div className="text-[16px] font-semibold tabular-nums text-ink-950 mt-1 truncate">{value}</div>
      <div className="text-[10px] text-ink-400 mt-0.5 truncate" title={sub}>{sub}</div>
    </div>
  );
}

function MiniMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="border border-line-subtle rounded p-2 bg-surface-subtle/40">
      <div className="text-[10px] text-ink-500 truncate">{label}</div>
      <div className="text-[12px] font-semibold tabular-nums text-ink-950 mt-0.5 truncate" title={value}>{value}</div>
    </div>
  );
}

function QuadBadge({ label, count, color }: { label: string; count: number; color: string }) {
  return (
    <div className={`border rounded px-2 py-1.5 flex items-center justify-between ${color}`}>
      <span className="font-medium truncate">{label}</span>
      <span className="font-bold tabular-nums ml-1">{count}</span>
    </div>
  );
}

function NumInput({
  label,
  value,
  step = 1,
  onChange,
}: {
  label: string;
  value: number;
  step?: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="block">
      <span className="block text-[10.5px] text-ink-500 mb-0.5">{label}</span>
      <input
        type="number"
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full border border-line rounded px-2 py-1 text-[12px] tabular-nums bg-white"
      />
    </label>
  );
}
