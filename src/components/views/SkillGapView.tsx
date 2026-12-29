"use client";

import React, { useMemo, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Download,
  FileBarChart2,
  Info,
  RotateCcw,
  Search,
  Sliders,
  Sparkles,
  Target,
  UserCheck,
  Users,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useLearnOps } from "@/context/LearnOpsContext";
import { downloadAsExcel } from "@/lib/data-validation";
import { generateReportMarkdown } from "@/lib/report-generator";
import {
  ALL_DEPARTMENTS,
  ALL_RANKS,
  analyzeEmployeeSkillProfile,
  analyzeSkillGaps,
  buildCoursePresetFromSkillGap,
  DEFAULT_SKILL_GAP_WEIGHTS,
  DeptCompetencyCell,
} from "@/lib/skill-gap";
import { COMPETENCY_LIST, CompetencyName, Department, Rank, SkillGapWeights } from "@/lib/types";

export function SkillGapView() {
  const {
    dataset,
    setActiveTab,
    setBuilderPreset,
    updateSkillGapWeights,
    updateCompetencyTarget,
    approveSkillGapAssignment,
    saveReport,
    showToast,
  } = useLearnOps();

  const [subTab, setSubTab] = useState<"org" | "individual" | "settings">("org");
  const [deptFilter, setDeptFilter] = useState<Department | "전체">("전체");
  const [rankFilter, setRankFilter] = useState<Rank | "전체">("전체");
  const [selectedCellKey, setSelectedCellKey] = useState<string>("");
  const [assignCourseId, setAssignCourseId] = useState<string>("");
  const [showAssignPreview, setShowAssignPreview] = useState(false);

  // Individual profile state
  const [empSearch, setEmpSearch] = useState("");
  const [selectedEmpId, setSelectedEmpId] = useState<string>(() => {
    const hr = dataset.employees.find((e) => e.department === "인사");
    return hr?.id ?? dataset.employees[0]?.id ?? "";
  });

  // Weight editor state
  const [draftWeights, setDraftWeights] = useState<SkillGapWeights>(
    () => dataset.skillGapWeights ?? DEFAULT_SKILL_GAP_WEIGHTS
  );
  // Target editor state
  const [tgtDept, setTgtDept] = useState<Department>("인사");
  const [tgtRank, setTgtRank] = useState<Rank>("선임");
  const [tgtComp, setTgtComp] = useState<CompetencyName>("업무 자동화");

  const analysis = useMemo(
    () => analyzeSkillGaps(dataset, { department: deptFilter, rank: rankFilter }),
    [dataset, deptFilter, rankFilter]
  );

  const selectedCell: DeptCompetencyCell | undefined = useMemo(() => {
    if (selectedCellKey) {
      const found = analysis.heatmap.find((c) => `${c.department}::${c.competency}` === selectedCellKey);
      if (found) return found;
    }
    return analysis.topPriorities[0] ?? analysis.heatmap[0];
  }, [analysis, selectedCellKey]);

  const effectiveAssignCourseId =
    assignCourseId ||
    selectedCell?.recommendedCourses[0]?.id ||
    dataset.courses.find((c) => c.status !== "종료")?.id ||
    dataset.courses[0]?.id ||
    "";

  const filteredEmployees = useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    return dataset.employees
      .filter((e) => e.isActive !== false)
      .filter((e) => {
        if (!q) return true;
        return (
          e.name.toLowerCase().includes(q) ||
          e.id.toLowerCase().includes(q) ||
          e.department.toLowerCase().includes(q) ||
          e.rank.toLowerCase().includes(q)
        );
      })
      .slice(0, 40);
  }, [dataset.employees, empSearch]);

  const empProfile = useMemo(
    () => analyzeEmployeeSkillProfile(dataset, selectedEmpId),
    [dataset, selectedEmpId]
  );

  const currentTargetObj = useMemo(
    () =>
      dataset.competencyTargets.find(
        (t) => t.department === tgtDept && t.rank === tgtRank && t.competency === tgtComp
      ),
    [dataset.competencyTargets, tgtDept, tgtRank, tgtComp]
  );
  const [tgtScoreInput, setTgtScoreInput] = useState<number>(currentTargetObj?.targetScore ?? 80);

  const handleOpenInCourseBuilder = (cell: DeptCompetencyCell) => {
    const preset = buildCoursePresetFromSkillGap(cell);
    setBuilderPreset(preset);
    setActiveTab("course-builder");
    showToast(`'${cell.department} · ${cell.competency}' 기반 교육과정 기획안을 AI Course Builder로 전달했습니다.`);
  };

  const handleExportNeedList = (cell: DeptCompetencyCell) => {
    const empMap = new Map(dataset.employees.map((e) => [e.id, e]));
    const rows = cell.underTargetEmployeeIds.map((id) => {
      const e = empMap.get(id);
      return {
        사번: id,
        성명: e?.name ?? id,
        부서: e?.department ?? cell.department,
        직급: e?.rank ?? "",
        직무: e?.jobRole ?? "",
        보완필요역량: cell.competency,
        부서목표점수: cell.avgTarget,
        우선순위점수: cell.priorityScore,
      };
    });
    if (!rows.length) {
      showToast("목표 미도달 대상자가 0명이어서 다운로드할 명단이 없습니다.");
      return;
    }
    downloadAsExcel(
      rows,
      `LearnOps_역량보완대상_${cell.department}_${cell.competency}.xlsx`,
      "교육필요대상"
    );
    showToast(`${rows.length}명 대상자 명단을 Excel로 다운로드했습니다.`);
  };

  const handleGenerateSkillGapReport = () => {
    const rep = generateReportMarkdown("skill-gap", dataset);
    saveReport({
      type: "skill-gap",
      title: rep.title,
      periodLabel: rep.periodLabel,
      contentMarkdown: rep.markdown,
    });
    setActiveTab("reports");
  };

  const getHeatColor = (cell: DeptCompetencyCell) => {
    if (cell.assessedCount === 0 || cell.signedDiff === null) return "bg-surface-muted text-ink-400";
    if (cell.signedDiff <= -16) return "bg-coral-500 text-white font-semibold";
    if (cell.signedDiff <= -10) return "bg-coral-200 text-coral-900 font-semibold";
    if (cell.signedDiff < 0) return "bg-amber-50 text-amber-900";
    if (cell.signedDiff >= 4) return "bg-teal-100 text-teal-900 font-medium";
    return "bg-teal-50/70 text-teal-800";
  };

  const scopedDepts = deptFilter === "전체" ? ALL_DEPARTMENTS : [deptFilter];

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <section className="bg-white border border-line rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Target className="w-5 h-5 text-coral-500 shrink-0" />
            <div>
              <h1 className="text-[16px] font-semibold text-ink-950">
                Skill Gap Intelligence — 조직 및 개인 역량 격차 분석
              </h1>
              <p className="text-[11.5px] text-ink-500 mt-0.5">
                평가 기준 {analysis.latestPeriod} · 미평가 인원({analysis.orgSummary.unassessedEmployees}명)은 역량 부족자로 자동 분류하지 않으며, 인사평가·불이익이 아닌 교육 기획 용도로만 활용합니다.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleGenerateSkillGapReport}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-line text-[12px] font-medium text-ink-700 hover:bg-surface-muted"
            >
              <FileBarChart2 className="w-3.5 h-3.5 text-coral-500" />역량 분석 보고서 생성
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line-subtle">
          <div className="inline-flex border border-line rounded-md overflow-hidden bg-surface-subtle">
            {(
              [
                ["org", "조직·부서 역량 분석"],
                ["individual", "개인별 역량 프로필"],
                ["settings", "가중치·목표 역량 설정"],
              ] as const
            ).map(([id, lbl]) => (
              <button
                key={id}
                onClick={() => setSubTab(id)}
                className={`px-3.5 py-1.5 text-[12px] font-medium transition-colors ${
                  subTab === id ? "bg-ink-950 text-white" : "text-ink-700 hover:bg-white"
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {subTab === "org" && (
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="부서 필터"
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value as Department | "전체")}
                className="text-[12px] border border-line rounded-md px-2.5 py-1.5 bg-white text-ink-900"
              >
                <option value="전체">전체 부서 (9개)</option>
                {ALL_DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
              <select
                aria-label="직급 필터"
                value={rankFilter}
                onChange={(e) => setRankFilter(e.target.value as Rank | "전체")}
                className="text-[12px] border border-line rounded-md px-2.5 py-1.5 bg-white text-ink-900"
              >
                <option value="전체">전체 직급 (5단계)</option>
                {ALL_RANKS.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
              {(deptFilter !== "전체" || rankFilter !== "전체") && (
                <button
                  onClick={() => {
                    setDeptFilter("전체");
                    setRankFilter("전체");
                  }}
                  className="inline-flex items-center gap-1 text-[11.5px] px-2.5 py-1.5 rounded-md border border-line text-ink-600 hover:bg-surface-muted"
                >
                  <RotateCcw className="w-3 h-3" />초기화
                </button>
              )}
            </div>
          )}
        </div>
      </section>

      {subTab === "org" && (
        <>
          {/* 5 Org Summary KPIs */}
          <section className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <KpiBox
              label="조직 평균 역량"
              value={`${analysis.orgSummary.avgCurrent}점`}
              sub={`목표 평균 ${analysis.orgSummary.avgTarget}점 · 전기 대비 ${
                analysis.orgSummary.deltaFromPrev !== null
                  ? `${analysis.orgSummary.deltaFromPrev > 0 ? "+" : ""}${analysis.orgSummary.deltaFromPrev}점`
                  : "N/A"
              }`}
            />
            <KpiBox
              label="조직 역량 충족률"
              value={`${analysis.orgSummary.fulfillmentRate}%`}
              sub="평가 참여 항목 중 목표 이상 달성 비율"
              highlight
            />
            <KpiBox
              label="평가 참여 / 미참여"
              value={`${analysis.orgSummary.assessedEmployees} / ${analysis.orgSummary.unassessedEmployees}명`}
              sub={`전체 ${analysis.orgSummary.totalEmployees}명 (미참여 부족 분류 제외)`}
            />
            <KpiBox
              label="최우선 필요 영역"
              value={`${analysis.orgSummary.topPriorityDept}`}
              sub={`${analysis.orgSummary.topPriorityCompetency} (${analysis.orgSummary.topPriorityScore}점)`}
              danger
            />
            <KpiBox
              label="승인 모의 배정 이력"
              value={`${(dataset.skillGapAssignments ?? []).length}건`}
              sub="담당자 검토·승인 후 배정 완료"
            />
          </section>

          {/* Heatmap + Selected Cell Action Drawer */}
          <section className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            <div className="xl:col-span-8 bg-white border border-line rounded-lg p-4 overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div>
                  <h2 className="text-[14px] font-semibold text-ink-950">
                    부서 × 12대 역량 격차 Heatmap (현재 − 목표)
                  </h2>
                  <p className="text-[11px] text-ink-500">
                    각 셀을 클릭하면 우선순위 산출 근거, 미도달 대상자, 교육과정 기획 및 모의 배정 패널이 갱신됩니다.
                  </p>
                </div>
                <div className="flex items-center gap-1.5 text-[10px]">
                  <span className="px-1.5 py-0.5 rounded bg-coral-500 text-white">-16↓ 긴급</span>
                  <span className="px-1.5 py-0.5 rounded bg-coral-200 text-coral-900">-10~-15 주의</span>
                  <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-900 border border-amber-200">-1~-9 보완</span>
                  <span className="px-1.5 py-0.5 rounded bg-teal-100 text-teal-900">목표 충족</span>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-[11px] border-collapse">
                  <thead>
                    <tr className="border-b border-line text-ink-500">
                      <th className="py-2 px-2 text-left sticky left-0 bg-white z-10 min-w-[70px]">부서</th>
                      {COMPETENCY_LIST.map((comp) => (
                        <th key={comp} className="py-2 px-1 text-center font-medium min-w-[66px]">
                          <span className="block leading-tight">{comp.replace(" 활용 능력", "").replace(" 활용", "")}</span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line-subtle">
                    {scopedDepts.map((dept) => (
                      <tr key={dept}>
                        <td className="py-1.5 px-2 font-semibold text-ink-900 sticky left-0 bg-white z-10 whitespace-nowrap">
                          {dept}
                        </td>
                        {COMPETENCY_LIST.map((comp) => {
                          const cell = analysis.heatmap.find(
                            (c) => c.department === dept && c.competency === comp
                          );
                          if (!cell) return <td key={comp} className="p-1 text-center">-</td>;
                          const isSel =
                            selectedCell?.department === dept && selectedCell?.competency === comp;
                          return (
                            <td key={comp} className="p-0.5">
                              <button
                                onClick={() => {
                                  setSelectedCellKey(`${dept}::${comp}`);
                                  setAssignCourseId(cell.recommendedCourses[0]?.id ?? "");
                                  setShowAssignPreview(false);
                                }}
                                title={`${dept} · ${comp} | 현재 ${cell.avgCurrent ?? "미평가"} / 목표 ${cell.avgTarget} | 미도달 ${cell.underTargetCount}명(${cell.underTargetRatio}%)`}
                                className={`w-full py-1.5 px-1 rounded text-center tabular-nums transition-all ${getHeatColor(
                                  cell
                                )} ${isSel ? "ring-2 ring-ink-950 ring-offset-1" : "hover:opacity-90"}`}
                              >
                                {cell.signedDiff !== null
                                  ? `${cell.signedDiff > 0 ? "+" : ""}${cell.signedDiff}`
                                  : "N/A"}
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Actionable Detail Panel */}
            <aside className="xl:col-span-4 bg-white border border-line rounded-lg p-4 space-y-3.5 h-fit">
              {selectedCell ? (
                <>
                  <div className="pb-2.5 border-b border-line flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-medium text-coral-600">선택 영역 정밀 분석</div>
                      <h3 className="text-[15px] font-semibold text-ink-950 mt-0.5">
                        {selectedCell.department} · {selectedCell.competency}
                      </h3>
                    </div>
                    <span className="px-2 py-1 rounded bg-ink-950 text-white text-[11px] font-semibold tabular-nums shrink-0">
                      우선순위 {selectedCell.priorityScore}
                    </span>
                  </div>

                  <p className="text-[12px] text-ink-700 leading-relaxed bg-surface-subtle border border-line-subtle rounded-md p-2.5">
                    {selectedCell.dynamicSummary}
                  </p>

                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="border border-line-subtle rounded p-2">
                      <div className="text-[10px] text-ink-500">현재 / 목표</div>
                      <div className="text-[13px] font-semibold tabular-nums text-ink-950 mt-0.5">
                        {selectedCell.avgCurrent ?? "N/A"} / {selectedCell.avgTarget}
                      </div>
                    </div>
                    <div className="border border-line-subtle rounded p-2">
                      <div className="text-[10px] text-ink-500">미도달 인원</div>
                      <div className="text-[13px] font-semibold tabular-nums text-coral-600 mt-0.5">
                        {selectedCell.underTargetCount}명 ({selectedCell.underTargetRatio}%)
                      </div>
                    </div>
                    <div className="border border-line-subtle rounded p-2">
                      <div className="text-[10px] text-ink-500">미평가 제외</div>
                      <div className="text-[13px] font-semibold tabular-nums text-ink-700 mt-0.5">
                        {selectedCell.unassessedCount}명
                      </div>
                    </div>
                  </div>

                  {/* Formula Breakdown */}
                  <div className="border border-line-subtle rounded-md p-2.5 space-y-1 text-[11px]">
                    <div className="font-semibold text-ink-900 flex items-center gap-1">
                      <Info className="w-3.5 h-3.5 text-ink-400" />
                      우선순위 점수 산출 근거 (정규화 0~100)
                    </div>
                    <div className="flex justify-between text-ink-600">
                      <span>부족 점수({selectedCell.breakdown.avgShortfallRaw}점 → {selectedCell.breakdown.normGap})</span>
                      <span className="tabular-nums">비중 {selectedCell.breakdown.normalizedWeights.gapScore}%</span>
                    </div>
                    <div className="flex justify-between text-ink-600">
                      <span>미도달 비율({selectedCell.breakdown.underTargetRatioRaw}%)</span>
                      <span className="tabular-nums">비중 {selectedCell.breakdown.normalizedWeights.underTargetRatio}%</span>
                    </div>
                    <div className="flex justify-between text-ink-600">
                      <span>직무 중요도({selectedCell.breakdown.roleImportanceRaw}/5 → {selectedCell.breakdown.normImportance})</span>
                      <span className="tabular-nums">비중 {selectedCell.breakdown.normalizedWeights.roleImportance}%</span>
                    </div>
                    <div className="flex justify-between text-ink-600">
                      <span>조직 전략 우선({selectedCell.breakdown.strategicPriorityRaw}/5 → {selectedCell.breakdown.normStrategic})</span>
                      <span className="tabular-nums">비중 {selectedCell.breakdown.normalizedWeights.strategicPriority}%</span>
                    </div>
                    <div className="flex justify-between text-ink-600">
                      <span>연계 교육 미이수({selectedCell.breakdown.completionDeficitRaw}%)</span>
                      <span className="tabular-nums">비중 {selectedCell.breakdown.normalizedWeights.completionDeficit}%</span>
                    </div>
                  </div>

                  {/* Follow-up Actions */}
                  <div className="space-y-2 pt-1">
                    <button
                      onClick={() => handleOpenInCourseBuilder(selectedCell)}
                      className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-md bg-coral-500 text-white text-[12px] font-medium hover:bg-coral-600"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      신규 교육과정 기획안 생성 (AI Course Builder)
                    </button>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        onClick={() => handleExportNeedList(selectedCell)}
                        className="inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-md border border-line text-[11.5px] font-medium text-ink-700 hover:bg-surface-muted"
                      >
                        <Download className="w-3.5 h-3.5" />대상자 Excel
                      </button>
                      <button
                        onClick={() => setShowAssignPreview((v) => !v)}
                        className="inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-md border border-line text-[11.5px] font-medium text-ink-700 hover:bg-surface-muted"
                      >
                        <Users className="w-3.5 h-3.5" />배정 미리보기
                      </button>
                    </div>
                  </div>

                  {showAssignPreview && (
                    <div className="border border-coral-200 bg-coral-50/40 rounded-md p-3 space-y-2 text-[11.5px]">
                      <div className="font-semibold text-ink-900">
                        담당자 승인 기반 모의 배정 ({selectedCell.underTargetCount}명)
                      </div>
                      <select
                        value={effectiveAssignCourseId}
                        onChange={(e) => setAssignCourseId(e.target.value)}
                        className="w-full text-[11.5px] border border-line rounded px-2 py-1.5 bg-white"
                      >
                        {dataset.courses.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.id} · {c.title} ({c.status})
                          </option>
                        ))}
                      </select>
                      <p className="text-[11px] text-ink-600">
                        이미 배정·신청된 직원은 자동 제외되며, 승인 클릭 시 Training Management 신청 내역에 즉시 반영됩니다.
                      </p>
                      <button
                        disabled={selectedCell.underTargetEmployeeIds.length === 0}
                        onClick={() => {
                          approveSkillGapAssignment(
                            selectedCell.department,
                            selectedCell.competency,
                            effectiveAssignCourseId,
                            selectedCell.underTargetEmployeeIds
                          );
                          setShowAssignPreview(false);
                        }}
                        className="w-full py-1.5 rounded bg-ink-950 text-white text-[11.5px] font-medium hover:bg-ink-900 disabled:opacity-40"
                      >
                        담당자 승인 후 모의 배정 실행
                      </button>
                    </div>
                  )}

                  {selectedCell.recommendedCourses.length > 0 && (
                    <div className="pt-1 border-t border-line-subtle">
                      <div className="text-[11px] font-semibold text-ink-700 mb-1">기존 연계 추천 과정</div>
                      <div className="space-y-1">
                        {selectedCell.recommendedCourses.map((c) => (
                          <button
                            key={c.id}
                            onClick={() => setActiveTab("courses")}
                            className="w-full flex items-center justify-between text-[11px] px-2 py-1.5 rounded bg-surface-subtle hover:bg-surface-muted text-left"
                          >
                            <span className="truncate text-ink-800">{c.id} · {c.title}</span>
                            <ArrowRight className="w-3 h-3 text-ink-400 shrink-0" />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="text-[12px] text-ink-500 py-8 text-center">선택된 역량 데이터가 없습니다.</div>
              )}
            </aside>
          </section>

          {/* Charts Row 1: Radar & Competency Gap Ranking */}
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <ChartBox title="현재 역량 vs 목표 역량 Radar Chart" subtitle="12대 역량 전사/필터 기준 평균 비교 (0~100점)">
              <ResponsiveContainer width="100%" height={280}>
                <RadarChart data={analysis.radarData}>
                  <PolarGrid stroke="#E5E7EB" />
                  <PolarAngleAxis dataKey="competency" tick={{ fontSize: 10, fill: "#374151" }} />
                  <PolarRadiusAxis domain={[0, 100]} tick={{ fontSize: 10 }} />
                  <Radar name="목표 역량" dataKey="target" stroke="#1E293B" fill="#94A3B8" fillOpacity={0.18} />
                  <Radar name="현재 역량" dataKey="current" stroke="#E85D3F" fill="#E85D3F" fillOpacity={0.28} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Tooltip contentStyle={{ fontSize: 12, borderRadius: 6 }} />
                </RadarChart>
              </ResponsiveContainer>
            </ChartBox>

            <ChartBox title="역량별 교육 우선순위 & 평균 부족 점수" subtitle="정규화 우선순위 점수 내림차순 (음수 부족 점수 방지)">
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={analysis.competencyRanking} layout="vertical" margin={{ left: 16 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EEF0F3" horizontal={false} />
                  <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11, fill: "#6B7280" }} />
                  <YAxis dataKey="competency" type="category" width={108} tick={{ fontSize: 10.5, fill: "#374151" }} />
                  <Tooltip contentStyle={{ fontSize: 12, borderRadius: 6 }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="priorityScore" name="우선순위 점수" fill="#E85D3F" radius={[0, 4, 4, 0]} />
                  <Bar dataKey="avgShortfall" name="평균 부족 점수" fill="#1E293B" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </ChartBox>
          </section>

          {/* Charts Row 2: Department Need + Quarterly Trend + Rank Distribution */}
          <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <ChartBox title="부서별 교육 필요도 비교" subtitle="12대 역량 평균 우선순위 점수 기준">
              <ResponsiveContainer width="100%" height={230}>
                <BarChart data={analysis.departmentSummary}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EEF0F3" />
                  <XAxis dataKey="department" tick={{ fontSize: 10.5, fill: "#374151" }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: "#6B7280" }} />
                  <Tooltip contentStyle={{ fontSize: 12, borderRadius: 6 }} />
                  <Bar dataKey="needScore" name="교육 필요도" radius={[4, 4, 0, 0]}>
                    {analysis.departmentSummary.map((d) => (
                      <Cell key={d.department} fill={d.needScore >= 52 ? "#E85D3F" : "#1E293B"} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </ChartBox>

            <ChartBox title="분기별 역량 변화 추이" subtitle="2026-Q2 → Q3 → Q4 영역별 평균 점수">
              <ResponsiveContainer width="100%" height={230}>
                <LineChart data={analysis.quarterlyTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EEF0F3" />
                  <XAxis dataKey="period" tick={{ fontSize: 11, fill: "#374151" }} />
                  <YAxis domain={[40, 90]} tick={{ fontSize: 11, fill: "#6B7280" }} />
                  <Tooltip contentStyle={{ fontSize: 12, borderRadius: 6 }} />
                  <Legend wrapperStyle={{ fontSize: 10.5 }} />
                  <Line type="monotone" dataKey="overallAvg" name="전체 평균" stroke="#1E293B" strokeWidth={2.2} />
                  <Line type="monotone" dataKey="aiAvg" name="AI 핵심" stroke="#E85D3F" strokeWidth={2.2} />
                  <Line type="monotone" dataKey="dataAvg" name="데이터" stroke="#0F766E" strokeWidth={2} />
                  <Line type="monotone" dataKey="leadershipAvg" name="리더십·협업" stroke="#64748B" strokeWidth={1.8} />
                </LineChart>
              </ResponsiveContainer>
            </ChartBox>

            <ChartBox title="직급별 역량 분포" subtitle="직급별 현재 평균 vs 목표 평균">
              <ResponsiveContainer width="100%" height={230}>
                <BarChart data={analysis.rankDistribution}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EEF0F3" />
                  <XAxis dataKey="rank" tick={{ fontSize: 11, fill: "#374151" }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: "#6B7280" }} />
                  <Tooltip contentStyle={{ fontSize: 12, borderRadius: 6 }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="avgTarget" name="목표 평균" fill="#CBD5E1" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="avgCurrent" name="현재 평균" fill="#0F766E" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </ChartBox>
          </section>
        </>
      )}

      {subTab === "individual" && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Employee Picker */}
          <div className="lg:col-span-4 bg-white border border-line rounded-lg p-4 space-y-3 h-fit">
            <h2 className="text-[14px] font-semibold text-ink-950 flex items-center gap-1.5">
              <UserCheck className="w-4 h-4 text-coral-500" />임직원 선택 (교육 기획 참고용)
            </h2>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-ink-400 absolute left-2.5 top-2.5" />
              <input
                value={empSearch}
                onChange={(e) => setEmpSearch(e.target.value)}
                placeholder="이름 · 사번 · 부서 검색"
                className="w-full pl-8 pr-3 py-1.5 text-[12px] border border-line rounded-md bg-surface-subtle focus:bg-white"
              />
            </div>
            <div className="space-y-1 max-h-[460px] overflow-y-auto pr-1">
              {filteredEmployees.map((e) => (
                <button
                  key={e.id}
                  onClick={() => setSelectedEmpId(e.id)}
                  className={`w-full text-left px-2.5 py-2 rounded-md border text-[12px] flex items-center justify-between ${
                    selectedEmpId === e.id
                      ? "bg-coral-50 border-coral-400 text-coral-800 font-medium"
                      : "bg-white border-line-subtle hover:bg-surface-subtle text-ink-800"
                  }`}
                >
                  <span>
                    {e.name} <span className="text-[10px] font-mono text-ink-400">{e.id}</span>
                  </span>
                  <span className="text-[11px] text-ink-500">{e.department} · {e.rank}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Selected Employee Skill Profile */}
          <div className="lg:col-span-8 space-y-4">
            {empProfile ? (
              <>
                <div className="bg-white border border-line rounded-lg p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-line">
                    <div>
                      <h2 className="text-[15px] font-semibold text-ink-950">
                        {empProfile.employee.name} ({empProfile.employee.department} · {empProfile.employee.rank} · {empProfile.employee.jobRole})
                      </h2>
                      <p className="text-[11.5px] text-ink-500 mt-0.5">
                        {empProfile.hasAssessment
                          ? `최신 진단: ${empProfile.latestPeriod} (${empProfile.assessedDate}) · 기존 이수 과정 ${empProfile.completedCourseTitles.length}개`
                          : "최신 분기 역량 진단 데이터가 없습니다. 미평가 인원은 역량 부족자로 자동 분류하지 않습니다."}
                      </p>
                    </div>
                    <span className="text-[11px] px-2.5 py-1 rounded bg-surface-subtle border border-line text-ink-700">
                      인사평가 미연계 · 학습 지원 전용
                    </span>
                  </div>

                  {!empProfile.hasAssessment ? (
                    <div className="p-6 text-center text-[12.5px] text-ink-600 bg-surface-subtle rounded-md border border-line-subtle">
                      해당 구성원의 최신 평가 기록이 존재하지 않습니다. 진단 참여 안내 또는 Data Center에서 평가 데이터를 업로드해 주세요.
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
                        <ResponsiveContainer width="100%" height={260}>
                          <RadarChart
                            data={empProfile.items.map((i) => ({
                              competency: i.competency.replace(" 활용 능력", ""),
                              current: i.current ?? 0,
                              target: i.target,
                            }))}
                          >
                            <PolarGrid stroke="#E5E7EB" />
                            <PolarAngleAxis dataKey="competency" tick={{ fontSize: 9.5 }} />
                            <PolarRadiusAxis domain={[0, 100]} tick={{ fontSize: 9 }} />
                            <Radar name="직무 목표" dataKey="target" stroke="#1E293B" fill="#94A3B8" fillOpacity={0.18} />
                            <Radar name="현재 보유" dataKey="current" stroke="#E85D3F" fill="#E85D3F" fillOpacity={0.3} />
                            <Legend wrapperStyle={{ fontSize: 11 }} />
                            <Tooltip />
                          </RadarChart>
                        </ResponsiveContainer>

                        <div className="space-y-2.5 text-[12px]">
                          <div className="border border-teal-200 bg-teal-50/40 rounded-md p-3">
                            <div className="font-semibold text-teal-800 mb-1">강점 역량 (목표 충족·초과)</div>
                            {empProfile.strengths.length ? (
                              <ul className="space-y-0.5 text-ink-700">
                                {empProfile.strengths.map((s) => (
                                  <li key={s.competency}>
                                    • {s.competency}: <strong>{s.current}점</strong> (목표 {s.target}점, +{s.margin}점)
                                  </li>
                                ))}
                              </ul>
                            ) : (
                              <div className="text-ink-500">목표 충족 역량 없음</div>
                            )}
                          </div>
                          <div className="border border-coral-200 bg-coral-50/40 rounded-md p-3">
                            <div className="font-semibold text-coral-800 mb-1">우선 보완 필요 역량</div>
                            {empProfile.weaknesses.length ? (
                              <ul className="space-y-0.5 text-ink-700">
                                {empProfile.weaknesses.map((w) => (
                                  <li key={w.competency}>
                                    • {w.competency}: <strong>{w.current}점</strong> (목표 {w.target}점, -{w.shortfall}점)
                                  </li>
                                ))}
                              </ul>
                            ) : (
                              <div className="text-teal-700">모든 평가 역량이 목표 수준을 충족했습니다.</div>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Personal Roadmap */}
                      <div className="pt-2 border-t border-line-subtle">
                        <h3 className="text-[13px] font-semibold text-ink-950 mb-2">개인별 단계적 학습 로드맵</h3>
                        {empProfile.roadmap.length === 0 ? (
                          <div className="text-[12px] text-teal-700">현재 보완 필요 격차가 없어 심화·자율 학습을 권장합니다.</div>
                        ) : (
                          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                            {empProfile.roadmap.map((rm) => (
                              <div key={rm.step} className="border border-line rounded-md p-3 bg-surface-subtle/50">
                                <div className="text-[10.5px] font-semibold text-coral-600">{rm.phase}</div>
                                <div className="text-[12.5px] font-semibold text-ink-950 mt-0.5">{rm.competency}</div>
                                <div className="text-[11px] text-ink-600 mt-1">{rm.goal}</div>
                                <div className="text-[11px] text-ink-800 font-medium mt-1.5 pt-1.5 border-t border-line-subtle">
                                  권장: {rm.targetCourseTitle}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </>
            ) : null}
          </div>
        </section>
      )}

      {subTab === "settings" && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Weight Editor */}
          <div className="bg-white border border-line rounded-lg p-4 space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-line">
              <h2 className="text-[14px] font-semibold text-ink-950 flex items-center gap-1.5">
                <Sliders className="w-4 h-4 text-coral-500" />교육 우선순위 가중치 설정
              </h2>
              <button
                onClick={() => {
                  setDraftWeights(DEFAULT_SKILL_GAP_WEIGHTS);
                  updateSkillGapWeights(DEFAULT_SKILL_GAP_WEIGHTS);
                }}
                className="text-[11px] text-ink-500 hover:text-coral-600 underline"
              >
                초기 가중치 복원
              </button>
            </div>
            <p className="text-[11.5px] text-ink-600">
              입력한 5개 가중치는 합계가 100%가 되도록 자동 정규화되어 모든 부서·역량 우선순위에 즉시 반영됩니다.
            </p>
            {(
              [
                ["gapScore", "목표 대비 부족 점수 (기본 30)"],
                ["underTargetRatio", "목표 미도달 인원 비율 (기본 25)"],
                ["roleImportance", "직무별 역량 중요도 (기본 20)"],
                ["strategicPriority", "조직 전략적 교육 우선순위 (기본 15)"],
                ["completionDeficit", "기존 연계 교육 미이수율 (기본 10)"],
              ] as const
            ).map(([key, label]) => (
              <div key={key} className="space-y-1">
                <div className="flex justify-between text-[12px]">
                  <span className="text-ink-800">{label}</span>
                  <span className="font-semibold tabular-nums text-coral-600">{draftWeights[key]}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={60}
                  value={draftWeights[key]}
                  onChange={(e) => setDraftWeights((p) => ({ ...p, [key]: Number(e.target.value) }))}
                  className="w-full accent-coral-500"
                />
              </div>
            ))}
            <button
              onClick={() => updateSkillGapWeights(draftWeights)}
              className="w-full py-2 rounded-md bg-ink-950 text-white text-[12px] font-medium hover:bg-ink-900"
            >
              가중치 적용 및 전체 순위 재계산
            </button>
          </div>

          {/* Target Competency Editor */}
          <div className="bg-white border border-line rounded-lg p-4 space-y-3 h-fit">
            <h2 className="text-[14px] font-semibold text-ink-950 pb-2 border-b border-line">
              부서·직급별 목표 역량 점수 수정
            </h2>
            <div className="grid grid-cols-3 gap-2">
              <select
                value={tgtDept}
                onChange={(e) => {
                  const d = e.target.value as Department;
                  setTgtDept(d);
                  const f = dataset.competencyTargets.find((t) => t.department === d && t.rank === tgtRank && t.competency === tgtComp);
                  if (f) setTgtScoreInput(f.targetScore);
                }}
                className="text-[12px] border border-line rounded px-2 py-1.5 bg-white"
              >
                {ALL_DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
              <select
                value={tgtRank}
                onChange={(e) => {
                  const r = e.target.value as Rank;
                  setTgtRank(r);
                  const f = dataset.competencyTargets.find((t) => t.department === tgtDept && t.rank === r && t.competency === tgtComp);
                  if (f) setTgtScoreInput(f.targetScore);
                }}
                className="text-[12px] border border-line rounded px-2 py-1.5 bg-white"
              >
                {ALL_RANKS.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
              <select
                value={tgtComp}
                onChange={(e) => {
                  const c = e.target.value as CompetencyName;
                  setTgtComp(c);
                  const f = dataset.competencyTargets.find((t) => t.department === tgtDept && t.rank === tgtRank && t.competency === c);
                  if (f) setTgtScoreInput(f.targetScore);
                }}
                className="text-[12px] border border-line rounded px-2 py-1.5 bg-white"
              >
                {COMPETENCY_LIST.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div className="flex items-center gap-3">
              <label className="text-[12px] text-ink-700 shrink-0">목표 점수 (0~100):</label>
              <input
                type="number"
                min={0}
                max={100}
                value={tgtScoreInput}
                onChange={(e) => setTgtScoreInput(Number(e.target.value))}
                className="w-24 text-[12px] border border-line rounded px-2.5 py-1.5 tabular-nums"
              />
              <button
                onClick={() => updateCompetencyTarget(tgtDept, tgtRank, tgtComp, tgtScoreInput)}
                className="px-3.5 py-1.5 rounded-md bg-coral-500 text-white text-[12px] font-medium hover:bg-coral-600"
              >
                목표 역량 저장
              </button>
            </div>

            {/* Approved Skill Gap Assignments Log */}
            <div className="pt-3 border-t border-line-subtle space-y-1.5">
              <div className="text-[12px] font-semibold text-ink-900">
                승인 완료 모의 배정 이력 ({(dataset.skillGapAssignments ?? []).length}건)
              </div>
              {(dataset.skillGapAssignments ?? []).length === 0 ? (
                <div className="text-[11.5px] text-ink-500">아직 승인된 모의 배정 이력이 없습니다.</div>
              ) : (
                (dataset.skillGapAssignments ?? []).map((log) => (
                  <div key={log.id} className="text-[11px] border border-line-subtle rounded p-2 bg-surface-subtle/60">
                    <div className="font-medium text-ink-900 flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5 text-teal-600" />
                      {log.department} · {log.competency} → {log.courseTitle} ({log.targetEmployeeIds.length}명)
                    </div>
                    <div className="text-ink-500 mt-0.5">{log.createdAt} · {log.note}</div>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

function KpiBox({
  label,
  value,
  sub,
  highlight,
  danger,
}: {
  label: string;
  value: string;
  sub: string;
  highlight?: boolean;
  danger?: boolean;
}) {
  return (
    <div className={`bg-white border rounded-lg p-3.5 ${highlight ? "border-ink-900" : "border-line"}`}>
      <div className="text-[11px] font-medium text-ink-500">{label}</div>
      <div className={`text-[19px] font-semibold tabular-nums mt-1 ${danger ? "text-coral-600" : "text-ink-950"}`}>
        {value}
      </div>
      <div className="text-[10.5px] text-ink-400 mt-1 truncate">{sub}</div>
    </div>
  );
}

function ChartBox({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div className="bg-white border border-line rounded-lg p-4">
      <div className="mb-2.5">
        <h3 className="text-[13px] font-semibold text-ink-950">{title}</h3>
        <p className="text-[11px] text-ink-500 mt-0.5">{subtitle}</p>
      </div>
      {children}
    </div>
  );
}
