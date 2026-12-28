"use client";

import React, { useMemo, useState } from "react";
import { AlertCircle, BarChart3, MessageSquare } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useLearnOps } from "@/context/LearnOpsContext";
import { analyzeSurveys } from "@/lib/recommendation-and-survey";

export function SurveysView() {
  const { dataset, selectedCourseIdForFocus } = useLearnOps();
  const [courseFilter, setCourseFilter] = useState<string>(selectedCourseIdForFocus ?? "전체");

  const result = useMemo(
    () => analyzeSurveys(dataset.surveys, dataset.courses, dataset.enrollments, courseFilter),
    [dataset.surveys, dataset.courses, dataset.enrollments, courseFilter]
  );

  return (
    <div className="space-y-4">
      <div className="bg-white border border-line rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <BarChart3 className="w-5 h-5 text-coral-500" />
          <div>
            <h1 className="text-[15px] font-semibold text-ink-950">Survey Intelligence — 만족도 및 주관식 분석</h1>
            <p className="text-[11px] text-ink-500">정량 평점과 주관식 7개 영역 자동 분류 결과를 원문 응답 근거와 함께 제공합니다.</p>
          </div>
        </div>
        <select
          value={courseFilter}
          onChange={(e) => setCourseFilter(e.target.value)}
          className="text-[12px] border border-line rounded-md px-2.5 py-1.5 bg-white max-w-sm"
        >
          <option value="전체">전체 교육과정 ({dataset.surveys.length}건)</option>
          {dataset.courses.map((c) => (
            <option key={c.id} value={c.id}>{c.id} · {c.title}</option>
          ))}
        </select>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <MiniStat label="응답 건수" value={`${result.totalResponses}건`} />
        <MiniStat label="전반 만족도" value={`${result.avgOverall} / 5.0`} highlight={result.avgOverall < 3.2} />
        <MiniStat label="실무 활용도" value={`${result.avgUsefulness} / 5.0`} />
        <MiniStat label="강사 전달력" value={`${result.avgInstructor} / 5.0`} />
        <MiniStat label="추천 의향" value={`${result.avgRecommend} / 10`} />
      </div>

      {/* Limitations */}
      {result.dataLimitations.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-2.5 text-[12px] text-amber-900 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div><strong>분석 한계 고지:</strong> {result.dataLimitations.join(" / ")}</div>
        </div>
      )}

      {/* Improvement Suggestions */}
      {result.improvementSuggestions.length > 0 && (
        <div className="bg-coral-50/60 border border-coral-200 rounded-lg p-4">
          <h2 className="text-[13px] font-semibold text-coral-700 mb-2">데이터 근거 기반 개선 제안</h2>
          <ul className="list-disc list-inside text-[12px] text-ink-800 space-y-1">
            {result.improvementSuggestions.map((s, i) => <li key={i}>{s}</li>)}
          </ul>
        </div>
      )}

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-line rounded-lg p-4">
          <h3 className="text-[13px] font-semibold text-ink-950 mb-3">주관식 응답 7개 항목 분류 (전체 vs 부정 3점 이하)</h3>
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={result.categories}>
              <CartesianGrid strokeDasharray="3 3" stroke="#EEF0F3" />
              <XAxis dataKey="category" tick={{ fontSize: 10, fill: "#6B7280" }} interval={0} angle={-15} textAnchor="end" height={50} />
              <YAxis tick={{ fontSize: 11, fill: "#6B7280" }} />
              <Tooltip contentStyle={{ fontSize: 12, borderColor: "#E5E7EB" }} />
              <Bar dataKey="totalCount" name="전체 언급" fill="#CBD5E1" radius={[3, 3, 0, 0]} />
              <Bar dataKey="negativeCount" name="부정(≤3점)" fill="#E85D3F" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="bg-white border border-line rounded-lg p-4">
          <h3 className="text-[13px] font-semibold text-ink-950 mb-3">교육과정별 만족도 비교 (하위 8개)</h3>
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={result.byCourse.slice(0, 8)} layout="vertical" margin={{ left: 10 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#EEF0F3" horizontal={false} />
              <XAxis type="number" domain={[0, 5]} tick={{ fontSize: 11, fill: "#6B7280" }} />
              <YAxis dataKey="title" type="category" width={130} tick={{ fontSize: 10, fill: "#374151" }} tickFormatter={(v: string) => (v.length > 12 ? v.slice(0, 12) + "…" : v)} />
              <Tooltip contentStyle={{ fontSize: 12, borderColor: "#E5E7EB" }} />
              <Bar dataKey="avgOverall" name="평균 만족도" radius={[0, 3, 3, 0]}>
                {result.byCourse.slice(0, 8).map((c) => (
                  <Cell key={c.courseId} fill={c.avgOverall < 3.2 ? "#E85D3F" : "#1E293B"} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Evidence Comments */}
      <div className="bg-white border border-line rounded-lg p-4 space-y-3">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-ink-500" />
          <h3 className="text-[13px] font-semibold text-ink-950">분류 항목별 실제 응답 근거</h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {result.categories.filter((c) => c.totalCount > 0).map((cat) => (
            <div key={cat.category} className="border border-line-subtle rounded-md p-3 bg-surface-subtle/40">
              <div className="flex justify-between items-center text-[12px] mb-2">
                <span className="font-semibold text-ink-900">{cat.category}</span>
                <span className="text-[11px] tabular-nums text-ink-500">
                  전체 {cat.totalCount}건 · <span className={cat.negativeCount > 0 ? "text-coral-600 font-semibold" : ""}>부정 {cat.negativeCount}건</span>
                </span>
              </div>
              <div className="space-y-1.5">
                {cat.sampleComments.slice(0, 2).map((sc, i) => (
                  <div key={i} className="text-[11.5px] bg-white border border-line-subtle rounded p-2 text-ink-700">
                    &ldquo;{sc.comment}&rdquo;
                    <div className="text-[10px] text-ink-400 mt-1">{sc.courseTitle} · {sc.score}점</div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Instructor & Department tables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-line rounded-lg overflow-hidden">
          <div className="px-4 py-2.5 border-b border-line text-[13px] font-semibold">강사별 만족도 비교</div>
          <table className="w-full text-[12px]">
            <thead className="bg-surface-subtle text-[11px] text-ink-500 border-b border-line">
              <tr><th className="py-2 px-3 text-left">강사</th><th className="py-2 px-3 text-right">응답</th><th className="py-2 px-3 text-right">전반</th><th className="py-2 px-3 text-right">전달력</th></tr>
            </thead>
            <tbody className="divide-y divide-line-subtle">
              {result.byInstructor.slice(0, 10).map((ins) => (
                <tr key={ins.instructor}>
                  <td className="py-2 px-3 font-medium text-ink-900">{ins.instructor}</td>
                  <td className="py-2 px-3 text-right tabular-nums">{ins.responses}건</td>
                  <td className={`py-2 px-3 text-right tabular-nums font-medium ${ins.avgOverall < 3.2 ? "text-coral-600" : ""}`}>{ins.avgOverall}</td>
                  <td className="py-2 px-3 text-right tabular-nums">{ins.avgInstructor}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="bg-white border border-line rounded-lg overflow-hidden">
          <div className="px-4 py-2.5 border-b border-line text-[13px] font-semibold">부서별 만족도 및 실무 활용도</div>
          <table className="w-full text-[12px]">
            <thead className="bg-surface-subtle text-[11px] text-ink-500 border-b border-line">
              <tr><th className="py-2 px-3 text-left">부서</th><th className="py-2 px-3 text-right">응답</th><th className="py-2 px-3 text-right">만족도</th><th className="py-2 px-3 text-right">활용도</th></tr>
            </thead>
            <tbody className="divide-y divide-line-subtle">
              {result.byDepartment.map((d) => (
                <tr key={d.department}>
                  <td className="py-2 px-3 font-medium text-ink-900">{d.department}</td>
                  <td className="py-2 px-3 text-right tabular-nums">{d.responses}건</td>
                  <td className="py-2 px-3 text-right tabular-nums">{d.avgOverall}</td>
                  <td className="py-2 px-3 text-right tabular-nums">{d.avgUsefulness}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function MiniStat({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className="bg-white border border-line rounded-lg p-3">
      <div className="text-[11px] text-ink-500">{label}</div>
      <div className={`text-[18px] font-semibold tabular-nums mt-0.5 ${highlight ? "text-coral-600" : "text-ink-950"}`}>{value}</div>
    </div>
  );
}
