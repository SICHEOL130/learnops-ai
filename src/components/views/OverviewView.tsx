"use client";

import React, { useMemo } from "react";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  RotateCcw,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useLearnOps } from "@/context/LearnOpsContext";
import { computeOverviewMetrics, formatCurrency, formatNumber, formatPct } from "@/lib/analytics";
import { analyzeLearningImpact } from "@/lib/learning-impact";
import { summarizePracticeLabAnalytics } from "@/lib/practice-lab";
import { analyzeSkillGaps } from "@/lib/skill-gap";
import { DeliveryMode, Department, Rank } from "@/lib/types";

const DEPARTMENTS: Department[] = ["경영지원", "인사", "재무", "연구개발", "생산", "안전환경", "IT", "영업", "마케팅"];
const RANKS: Rank[] = ["사원", "선임", "책임", "수석", "팀장"];
const MODES: DeliveryMode[] = ["오프라인", "온라인 실시간", "이러닝", "블렌디드"];
const PIE_COLORS = ["#1E293B", "#E85D3F", "#0F766E", "#475569", "#F59E0B", "#64748B", "#94A3B8", "#CBD5E1"];

export function OverviewView() {
  const { dataset, filters, setFilters, resetFilters, setActiveTab, setSelectedCourseIdForFocus } = useLearnOps();

  const metrics = useMemo(() => computeOverviewMetrics(dataset, filters), [dataset, filters]);
  const skillSummary = useMemo(
    () => analyzeSkillGaps(dataset, { department: filters.department, rank: filters.rank }),
    [dataset, filters.department, filters.rank]
  );
  const practiceSummary = useMemo(
    () =>
      summarizePracticeLabAnalytics(dataset, {
        department: filters.department,
        rank: filters.rank,
        courseId: filters.courseId,
      }),
    [dataset, filters.department, filters.rank, filters.courseId]
  );
  const impactSummary = useMemo(
    () =>
      analyzeLearningImpact(dataset, {
        department: filters.department,
        rank: filters.rank,
        courseId: filters.courseId,
      }),
    [dataset, filters.department, filters.rank, filters.courseId]
  );

  const navigate = (tab: Parameters<typeof setActiveTab>[0], courseId?: string) => {
    setSelectedCourseIdForFocus(courseId ?? null);
    setActiveTab(tab);
  };

  return (
    <div className="space-y-5">
      {/* Compact Header & Filters */}
      <section className="bg-white border border-line rounded-lg p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h1 className="text-[16px] font-semibold text-ink-950">교육 운영 통합 현황</h1>
            <p className="text-[12px] text-ink-500 mt-0.5">
              기준일 {dataset.referenceDate} · 모든 지표와 경보는 현재 필터 및 업로드 데이터에서 실시간 계산됩니다.
            </p>
          </div>
          <button
            onClick={resetFilters}
            className="inline-flex items-center gap-1.5 text-[12px] px-2.5 py-1.5 rounded-md border border-line text-ink-700 hover:bg-surface-muted transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            필터 초기화
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <div>
            <label className="block text-[11px] text-ink-500 mb-1">시작일</label>
            <input
              type="date"
              value={filters.startDate}
              onChange={(e) => setFilters((p) => ({ ...p, startDate: e.target.value }))}
              className="w-full text-[12px] border border-line rounded-md px-2 py-1.5 bg-white text-ink-900"
            />
          </div>
          <div>
            <label className="block text-[11px] text-ink-500 mb-1">종료일</label>
            <input
              type="date"
              value={filters.endDate}
              onChange={(e) => setFilters((p) => ({ ...p, endDate: e.target.value }))}
              className="w-full text-[12px] border border-line rounded-md px-2 py-1.5 bg-white text-ink-900"
            />
          </div>
          <div>
            <label className="block text-[11px] text-ink-500 mb-1">부서</label>
            <select
              value={filters.department}
              onChange={(e) => setFilters((p) => ({ ...p, department: e.target.value as Department | "전체" }))}
              className="w-full text-[12px] border border-line rounded-md px-2 py-1.5 bg-white text-ink-900"
            >
              <option value="전체">전체 부서</option>
              {DEPARTMENTS.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] text-ink-500 mb-1">직급</label>
            <select
              value={filters.rank}
              onChange={(e) => setFilters((p) => ({ ...p, rank: e.target.value as Rank | "전체" }))}
              className="w-full text-[12px] border border-line rounded-md px-2 py-1.5 bg-white text-ink-900"
            >
              <option value="전체">전체 직급</option>
              {RANKS.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] text-ink-500 mb-1">교육 유형</label>
            <select
              value={filters.deliveryMode}
              onChange={(e) => setFilters((p) => ({ ...p, deliveryMode: e.target.value as DeliveryMode | "전체" }))}
              className="w-full text-[12px] border border-line rounded-md px-2 py-1.5 bg-white text-ink-900"
            >
              <option value="전체">전체 유형</option>
              {MODES.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] text-ink-500 mb-1">필수 여부</label>
            <select
              value={filters.mandatory}
              onChange={(e) => setFilters((p) => ({ ...p, mandatory: e.target.value as "전체" | "필수" | "선택" }))}
              className="w-full text-[12px] border border-line rounded-md px-2 py-1.5 bg-white text-ink-900"
            >
              <option value="전체">전체</option>
              <option value="필수">필수교육</option>
              <option value="선택">선택교육</option>
            </select>
          </div>
        </div>
        <div className="mt-2.5 flex items-center gap-2">
          <label className="text-[11px] text-ink-500 shrink-0">특정 과정 필터</label>
          <select
            value={filters.courseId}
            onChange={(e) => setFilters((p) => ({ ...p, courseId: e.target.value }))}
            className="text-[12px] border border-line rounded-md px-2 py-1 bg-white text-ink-900 max-w-md w-full"
          >
            <option value="전체">전체 교육과정 ({dataset.courses.length}개)</option>
            {dataset.courses.map((c) => (
              <option key={c.id} value={c.id}>{c.id} · {c.title}</option>
            ))}
          </select>
        </div>
      </section>

      {/* 10 Clickable KPI Cards */}
      <section className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <KpiCard label="전체 교육 대상자" value={`${formatNumber(metrics.targetEmployees)}명`} sub="필터 기준 인원" onClick={() => navigate("data-center")} />
        <KpiCard label="교육 신청률" value={formatPct(metrics.enrollmentRate)} sub={`유효 신청 ${formatNumber(metrics.activeEnrollments)}건`} onClick={() => navigate("courses")} />
        <KpiCard label="교육 참여율 (출석)" value={formatPct(metrics.attendanceRate)} sub="유효 신청 대비 참석" onClick={() => navigate("courses")} />
        <KpiCard
          label="교육 이수율"
          value={formatPct(metrics.completionRate)}
          delta={metrics.completionDeltaPctPt !== null ? `${metrics.completionDeltaPctPt > 0 ? "+" : ""}${metrics.completionDeltaPctPt}%p (Q3→Q4)` : undefined}
          deltaPositive={(metrics.completionDeltaPctPt ?? 0) >= 0}
          highlight
          onClick={() => navigate("courses")}
        />
        <KpiCard label="미이수 건수" value={`${formatNumber(metrics.incompleteCount)}건`} sub={`실인원 ${formatNumber(metrics.uniqueIncompleteEmployees)}명 · 마감 전 독려`} danger={metrics.incompleteCount > 0} onClick={() => navigate("automation")} />
        <KpiCard label="노쇼 비율" value={formatPct(metrics.noShowRate)} sub={`총 ${formatNumber(metrics.noShowCount)}건`} onClick={() => navigate("agent")} />
        <KpiCard
          label="평균 만족도"
          value={`${metrics.avgSatisfaction.toFixed(2)} / 5.0`}
          delta={metrics.satisfactionDelta !== null ? `${metrics.satisfactionDelta > 0 ? "+" : ""}${metrics.satisfactionDelta}점 (Q3→Q4)` : undefined}
          deltaPositive={(metrics.satisfactionDelta ?? 0) >= 0}
          onClick={() => navigate("surveys")}
        />
        <KpiCard label="예산 집행률" value={formatPct(metrics.budgetExecutionRate)} sub={`${formatCurrency(metrics.budgetActual)} / ${formatCurrency(metrics.budgetAllocated)}`} danger={metrics.budgetExecutionRate > 100} onClick={() => navigate("reports")} />
        <KpiCard label="참석 1건당 교육비" value={formatCurrency(metrics.costPerParticipant)} sub="집행액 ÷ 참석 건수(연인원)" onClick={() => navigate("reports")} />
        <KpiCard label="탐지된 우선 경보" value={`${metrics.alerts.length}건`} sub={`높음 ${metrics.alerts.filter((a) => a.severity === "high").length}건`} danger={metrics.alerts.some((a) => a.severity === "high")} onClick={() => navigate("agent")} />
      </section>

      {/* 2.0 Extended Intelligence Strip (6 Key Metrics: Pre / During / Post Training) */}
      <section className="bg-white border border-line rounded-lg p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
          <div className="text-[12.5px] font-semibold text-ink-950">
            LearnOps AI 2.0 통합 역량 · 실습 · 교육 효과 핵심 지표
          </div>
          <span className="text-[11px] text-ink-500">교육 전(역량) → 교육 중(실습) → 교육 후(실무 적용) 연결 지표</span>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <KpiCard
            label="조직 역량 충족률"
            value={`${skillSummary.orgSummary.fulfillmentRate}%`}
            sub={`평가 참여 ${skillSummary.orgSummary.assessedEmployees}명 기준`}
            onClick={() => navigate("skill-gap")}
          />
          <KpiCard
            label="우선 교육 필요 역량"
            value={skillSummary.orgSummary.topPriorityCompetency}
            sub={`${skillSummary.orgSummary.topPriorityDept} 최우선 (${skillSummary.orgSummary.topPriorityScore}점)`}
            danger
            onClick={() => navigate("skill-gap")}
          />
          <KpiCard
            label="AI 실습 참여율"
            value={`${practiceSummary.participationRate}%`}
            sub={`참여 ${practiceSummary.uniqueParticipants}명 · ${practiceSummary.totalSubmissions}건`}
            onClick={() => navigate("practice-lab")}
          />
          <KpiCard
            label="실습 점수 개선"
            value={`${practiceSummary.avgImprovement > 0 ? "+" : ""}${practiceSummary.avgImprovement}점`}
            sub={`1차 ${practiceSummary.avgFirstScore} → 재실습 ${practiceSummary.avgRetryScore}`}
            onClick={() => navigate("practice-lab")}
          />
          <KpiCard
            label="30일 실무 적용률"
            value={impactSummary.kpi.day30ApplyRate !== null ? `${impactSummary.kpi.day30ApplyRate}%` : "미도래"}
            sub={`실제 30→90 유지율 ${impactSummary.kpi.actualDay90RetentionRate !== null ? `${impactSummary.kpi.actualDay90RetentionRate}%` : "미도래"}`}
            highlight
            onClick={() => navigate("learning-impact")}
          />
          <KpiCard
            label="사전·사후 변화(고유 직원)"
            value={impactSummary.employeeLevelStats.eligible ? `${impactSummary.kpi.prePostEmployeeMeanDiff > 0 ? "+" : ""}${impactSummary.kpi.prePostEmployeeMeanDiff}점` : "표본 부족"}
            sub={`직원 ${impactSummary.kpi.uniqueMatchedEmployees}명 · 기록 ${impactSummary.kpi.matchedPrePostRecords}건`}
            onClick={() => navigate("learning-impact")}
          />
        </div>
      </section>

      {/* Priority Action Queue */}
      <section className="bg-white border border-line rounded-lg">
        <div className="px-4 py-3 border-b border-line flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-coral-500" />
            <h2 className="text-[14px] font-semibold text-ink-950">담당자 우선 확인 업무 ({metrics.alerts.length}건)</h2>
          </div>
          <span className="text-[11px] text-ink-500">실제 데이터 기반 자동 탐지 · 클릭 시 해당 화면 이동</span>
        </div>
        {metrics.alerts.length === 0 ? (
          <div className="p-6 text-center text-[13px] text-ink-500">현재 필터 조건에서 탐지된 이상 징후가 없습니다.</div>
        ) : (
          <div className="divide-y divide-line-subtle max-h-[300px] overflow-y-auto">
            {metrics.alerts.map((a) => (
              <button
                key={a.id}
                onClick={() => navigate(a.targetTab, a.targetCourseId)}
                className="w-full px-4 py-2.5 flex items-start justify-between gap-3 text-left hover:bg-surface-subtle transition-colors"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                        a.severity === "high"
                          ? "bg-coral-50 text-coral-700 border border-coral-200"
                          : a.severity === "medium"
                          ? "bg-amber-50 text-amber-800 border border-amber-200"
                          : "bg-surface-muted text-ink-700 border border-line"
                      }`}
                    >
                      {a.severity === "high" ? "긴급" : a.severity === "medium" ? "주의" : "참고"}
                    </span>
                    <span className="text-[13px] font-medium text-ink-900 truncate">{a.title}</span>
                  </div>
                  <p className="text-[12px] text-ink-500 mt-0.5">{a.description}</p>
                  <p className="text-[11px] text-ink-400 mt-0.5">권장 조치: {a.recommendedAction}</p>
                </div>
                <div className="shrink-0 flex items-center gap-2 pt-0.5">
                  <span className="text-[12px] font-semibold text-ink-900 tabular-nums">{a.metricValue}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-ink-400" />
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Charts Row 1 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ChartCard title="월별 교육 참여 및 이수 추이" subtitle="2026년 7월~12월 (유효 신청 / 참석 / 이수 건수)">
          <ResponsiveContainer width="100%" height={240}>
            <LineChart data={metrics.monthlyTrend}>
              <CartesianGrid strokeDasharray="3 3" stroke="#EEF0F3" />
              <XAxis dataKey="month" tick={{ fontSize: 11, fill: "#6B7280" }} />
              <YAxis tick={{ fontSize: 11, fill: "#6B7280" }} />
              <Tooltip contentStyle={{ fontSize: 12, borderColor: "#E5E7EB", borderRadius: 6 }} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Line type="monotone" dataKey="enrollments" name="신청" stroke="#94A3B8" strokeWidth={2} dot={{ r: 3 }} />
              <Line type="monotone" dataKey="attended" name="참석" stroke="#1E293B" strokeWidth={2} dot={{ r: 3 }} />
              <Line type="monotone" dataKey="completed" name="이수" stroke="#E85D3F" strokeWidth={2.5} dot={{ r: 3.5 }} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="부서별 교육 이수율 (%)" subtitle="부서 간 이수 격차 및 필수 미이수 모니터링">
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={metrics.departmentStats} layout="vertical" margin={{ left: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#EEF0F3" horizontal={false} />
              <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11, fill: "#6B7280" }} />
              <YAxis dataKey="department" type="category" width={58} tick={{ fontSize: 11, fill: "#374151" }} />
              <Tooltip contentStyle={{ fontSize: 12, borderColor: "#E5E7EB", borderRadius: 6 }} />
              <Bar dataKey="completionRate" name="이수율(%)" radius={[0, 4, 4, 0]}>
                {metrics.departmentStats.map((d) => (
                  <Cell key={d.department} fill={d.completionRate < 65 ? "#E85D3F" : "#1E293B"} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      {/* Charts Row 2 */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <ChartCard title="신청 → 참석 → 이수 이탈 퍼널" subtitle="유효 신청 기준 단계별 전환 현황">
          <div className="space-y-3 pt-2">
            {metrics.funnel.map((step, i) => (
              <div key={step.stage}>
                <div className="flex justify-between text-[12px] mb-1">
                  <span className="font-medium text-ink-800">{step.stage}</span>
                  <span className="tabular-nums text-ink-700 font-semibold">
                    {formatNumber(step.count)}건 <span className="text-ink-400 font-normal">({step.rateFromFirst}%)</span>
                  </span>
                </div>
                <div className="w-full h-6 bg-surface-muted rounded overflow-hidden">
                  <div
                    className="h-full transition-all"
                    style={{
                      width: `${Math.max(4, step.rateFromFirst)}%`,
                      backgroundColor: i === 0 ? "#64748B" : i === 1 ? "#1E293B" : "#E85D3F",
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
          <div className="mt-4 pt-3 border-t border-line-subtle text-[11px] text-ink-500">
            노쇼(미참석) {formatNumber(metrics.noShowCount)}건 ({formatPct(metrics.noShowRate)}) · 미이수 {formatNumber(metrics.incompleteCount)}건
          </div>
        </ChartCard>

        <ChartCard title="교육 카테고리별 참여 비중" subtitle="유효 신청 건수 기준">
          <ResponsiveContainer width="100%" height={210}>
            <PieChart>
              <Pie data={metrics.categoryParticipation} dataKey="count" nameKey="category" innerRadius={48} outerRadius={78} paddingAngle={1}>
                {metrics.categoryParticipation.map((entry, idx) => (
                  <Cell key={entry.category} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                ))}
              </Pie>
              <Tooltip contentStyle={{ fontSize: 11, borderColor: "#E5E7EB", borderRadius: 6 }} />
              <Legend wrapperStyle={{ fontSize: 10 }} />
            </PieChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="필수교육 미이수 현황" subtitle="마감일 임박 및 미이수 인원 순">
          {metrics.mandatoryIncompleteByCourse.length === 0 ? (
            <p className="text-[12px] text-ink-500 py-8 text-center">필수교육 미이수 건수가 없습니다.</p>
          ) : (
            <div className="space-y-2.5 pt-1 max-h-[210px] overflow-y-auto">
              {metrics.mandatoryIncompleteByCourse.map((m) => (
                <div key={m.courseId} className="border border-line-subtle rounded-md p-2.5">
                  <div className="flex justify-between gap-2 text-[12px]">
                    <span className="font-medium text-ink-900 truncate">{m.title}</span>
                    <span className="text-coral-600 font-semibold tabular-nums shrink-0">{m.incompleteCount}명</span>
                  </div>
                  <div className="flex justify-between text-[11px] text-ink-500 mt-1">
                    <span>마감 {m.deadlineDate}</span>
                    <span className="tabular-nums">이수율 {m.completionRate}%</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </ChartCard>
      </div>

      {/* Charts Row 3 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ChartCard title="교육과정별 만족도 (하위 10개 과정)" subtitle="5점 척도 평균 — 하락 과정 조기 식별">
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={metrics.courseSatisfaction}>
              <CartesianGrid strokeDasharray="3 3" stroke="#EEF0F3" />
              <XAxis dataKey="shortTitle" tick={{ fontSize: 10, fill: "#6B7280" }} interval={0} angle={-18} textAnchor="end" height={54} />
              <YAxis domain={[0, 5]} tick={{ fontSize: 11, fill: "#6B7280" }} />
              <Tooltip contentStyle={{ fontSize: 12, borderColor: "#E5E7EB", borderRadius: 6 }} />
              <Bar dataKey="avgScore" name="평균 만족도" radius={[4, 4, 0, 0]}>
                {metrics.courseSatisfaction.map((c) => (
                  <Cell key={c.courseId} fill={c.avgScore < 3.2 ? "#E85D3F" : "#1E293B"} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="카테고리별 예산 배정 vs 집행 (만원)" subtitle="배정 대비 실제 집행 비용 비교">
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={metrics.budgetByCategory}>
              <CartesianGrid strokeDasharray="3 3" stroke="#EEF0F3" />
              <XAxis dataKey="category" tick={{ fontSize: 10, fill: "#6B7280" }} interval={0} angle={-18} textAnchor="end" height={54} />
              <YAxis tick={{ fontSize: 11, fill: "#6B7280" }} />
              <Tooltip contentStyle={{ fontSize: 12, borderColor: "#E5E7EB", borderRadius: 6 }} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="allocated" name="배정(만원)" fill="#CBD5E1" radius={[3, 3, 0, 0]} />
              <Bar dataKey="actual" name="집행(만원)" fill="#E85D3F" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>
    </div>
  );
}

function KpiCard({
  label,
  value,
  sub,
  delta,
  deltaPositive,
  danger,
  highlight,
  onClick,
}: {
  label: string;
  value: string;
  sub?: string;
  delta?: string;
  deltaPositive?: boolean;
  danger?: boolean;
  highlight?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`text-left bg-white border rounded-lg p-3.5 transition-colors hover:border-coral-300 ${
        highlight ? "border-ink-900" : "border-line"
      }`}
    >
      <div className="text-[11px] font-medium text-ink-500">{label}</div>
      <div
        className={`text-[20px] font-semibold tracking-tight tabular-nums mt-1 ${
          danger ? "text-coral-600" : "text-ink-950"
        }`}
      >
        {value}
      </div>
      {delta ? (
        <div className={`text-[11px] mt-1 inline-flex items-center gap-0.5 tabular-nums ${deltaPositive ? "text-teal-700" : "text-coral-600"}`}>
          {deltaPositive ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
          {delta}
        </div>
      ) : (
        sub && <div className="text-[11px] text-ink-400 mt-1 truncate">{sub}</div>
      )}
    </button>
  );
}

function ChartCard({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-white border border-line rounded-lg p-4">
      <div className="mb-3">
        <h3 className="text-[13px] font-semibold text-ink-950">{title}</h3>
        <p className="text-[11px] text-ink-500 mt-0.5">{subtitle}</p>
      </div>
      {children}
    </div>
  );
}
