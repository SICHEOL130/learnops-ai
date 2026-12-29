"use client";

import React, { useState } from "react";
import { Download, FileBarChart2, Printer, Save } from "lucide-react";
import { useLearnOps } from "@/context/LearnOpsContext";
import { computeOverviewMetrics, DEFAULT_FILTERS } from "@/lib/analytics";
import { downloadAsExcel } from "@/lib/data-validation";
import { generateReportMarkdown } from "@/lib/report-generator";
import { SavedReport } from "@/lib/types";

const REPORT_TYPES: { id: SavedReport["type"]; label: string }[] = [
  { id: "daily", label: "일간 운영 현황" },
  { id: "weekly", label: "주간 운영 보고서" },
  { id: "monthly", label: "월간 성과 보고서" },
  { id: "course", label: "개별 과정 결과" },
  { id: "onboarding", label: "신입사원 온보딩" },
  { id: "skill-gap", label: "조직 역량 진단 (2.0)" },
  { id: "practice-lab", label: "AI 실습 성과 (2.0)" },
  { id: "learning-impact", label: "교육 효과·실무 적용 (2.0)" },
];

export function ReportsView() {
  const { dataset, saveReport, updateSavedReport, showToast } = useLearnOps();
  const [selectedType, setSelectedType] = useState<SavedReport["type"]>("monthly");
  const [selectedCourseId, setSelectedCourseId] = useState<string>(dataset.courses[0]?.id ?? "");
  const [activeReport, setActiveReport] = useState<{ id?: string; title: string; periodLabel: string; markdown: string }>(() => {
    const gen = generateReportMarkdown("monthly", dataset);
    return { title: gen.title, periodLabel: gen.periodLabel, markdown: gen.markdown };
  });

  const generate = (type: SavedReport["type"], cId?: string) => {
    setSelectedType(type);
    const gen = generateReportMarkdown(type, dataset, cId ?? selectedCourseId);
    setActiveReport({ title: gen.title, periodLabel: gen.periodLabel, markdown: gen.markdown });
    showToast(`'${gen.title}' 초안을 최신 데이터로 생성했습니다.`);
  };

  const handleSave = () => {
    if (activeReport.id) {
      updateSavedReport(activeReport.id, activeReport.markdown);
    } else {
      const saved = saveReport({
        type: selectedType,
        title: activeReport.title,
        periodLabel: activeReport.periodLabel,
        contentMarkdown: activeReport.markdown,
      });
      setActiveReport((p) => ({ ...p, id: saved.id }));
    }
  };

  const downloadHtml = () => {
    const escaped = activeReport.markdown
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
    const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${activeReport.title}</title>
<style>body{font-family:'Pretendard','Malgun Gothic',sans-serif;max-width:860px;margin:40px auto;padding:0 24px;color:#111827;line-height:1.6}pre{white-space:pre-wrap;background:#f7f8fa;border:1px solid #e5e7eb;padding:24px;border-radius:8px;font-family:inherit;font-size:13px}</style>
</head><body><h1>${activeReport.title}</h1><p style="color:#6b7280;font-size:12px;">기간: ${activeReport.periodLabel} · LearnOps AI 가상 데이터 기반 자동 생성 보고서</p><pre>${escaped}</pre></body></html>`;
    const blob = new Blob([html], { type: "text/html;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${activeReport.title.replace(/[^\w가-힣]+/g, "_")}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportExcelSummary = () => {
    const m = computeOverviewMetrics(dataset, DEFAULT_FILTERS);
    const rows = m.departmentStats.map((d) => ({
      부서: d.department,
      대상인원: d.employees,
      신청건수: d.enrolled,
      이수건수: d.completed,
      미이수건수: d.incomplete,
      이수율_pct: d.completionRate,
      필수미이수건수: d.mandatoryIncomplete,
    }));
    downloadAsExcel(rows, `LearnOps_보고서_요약_${dataset.referenceDate}.xlsx`, "부서별현황");
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      <div className="lg:col-span-8 space-y-4">
        <div className="bg-white border border-line rounded-lg p-4 space-y-3 no-print">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileBarChart2 className="w-5 h-5 text-coral-500" />
              <div>
                <h1 className="text-[15px] font-semibold text-ink-950">Reports — 교육 운영 보고서 자동 생성</h1>
                <p className="text-[11px] text-ink-500">현재 데이터 변경사항이 즉시 반영되며 본문 직접 수정 및 HTML/Excel/PDF 인쇄가 가능합니다.</p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {REPORT_TYPES.map((rt) => (
              <button
                key={rt.id}
                onClick={() => generate(rt.id)}
                className={`px-3 py-1.5 rounded-md text-[12px] font-medium border transition-colors ${
                  selectedType === rt.id
                    ? "bg-ink-950 text-white border-ink-950"
                    : "bg-white text-ink-700 border-line hover:bg-surface-muted"
                }`}
              >
                {rt.label}
              </button>
            ))}
          </div>

          {selectedType === "course" && (
            <div className="flex items-center gap-2">
              <label className="text-[11px] text-ink-500 shrink-0">대상 과정:</label>
              <select
                value={selectedCourseId}
                onChange={(e) => {
                  setSelectedCourseId(e.target.value);
                  generate("course", e.target.value);
                }}
                className="text-[12px] border border-line rounded px-2 py-1 bg-white max-w-md w-full"
              >
                {dataset.courses.map((c) => <option key={c.id} value={c.id}>{c.id} · {c.title}</option>)}
              </select>
            </div>
          )}

          <div className="flex flex-wrap gap-2 pt-2 border-t border-line-subtle">
            <button onClick={handleSave} className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-coral-500 text-white rounded-md text-[12px] font-medium hover:bg-coral-600">
              <Save className="w-3.5 h-3.5" />이력에 저장
            </button>
            <button onClick={downloadHtml} className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-line rounded-md text-[12px] text-ink-700 hover:bg-surface-muted">
              <Download className="w-3.5 h-3.5" />HTML 저장
            </button>
            <button onClick={exportExcelSummary} className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-line rounded-md text-[12px] text-ink-700 hover:bg-surface-muted">
              <Download className="w-3.5 h-3.5" />Excel 다운로드
            </button>
            <button onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-line rounded-md text-[12px] text-ink-700 hover:bg-surface-muted">
              <Printer className="w-3.5 h-3.5" />PDF 저장 (인쇄)
            </button>
          </div>
        </div>

        {/* Editable Report Surface */}
        <div className="bg-white border border-line rounded-lg p-5 space-y-2">
          <div className="pb-2 border-b border-line flex justify-between items-center">
            <div className="text-[14px] font-semibold text-ink-950">{activeReport.title}</div>
            <div className="text-[11px] text-ink-400">{activeReport.periodLabel}</div>
          </div>
          <textarea
            value={activeReport.markdown}
            onChange={(e) => setActiveReport((p) => ({ ...p, markdown: e.target.value }))}
            rows={26}
            className="w-full text-[12.5px] leading-relaxed font-mono bg-surface-subtle border border-line-subtle rounded-md p-3 focus:outline-none focus:border-coral-400"
          />
        </div>
      </div>

      {/* Saved Report History */}
      <aside className="lg:col-span-4 space-y-4 no-print">
        <div className="bg-white border border-line rounded-lg p-4">
          <h2 className="text-[13px] font-semibold text-ink-950 mb-3">보고서 생성·저장 이력 ({dataset.savedReports.length}건)</h2>
          {dataset.savedReports.length === 0 ? (
            <div className="text-[12px] text-ink-500 py-6 text-center">
              아직 저장된 보고서가 없습니다. 좌측에서 [이력에 저장]을 클릭하세요.
            </div>
          ) : (
            <div className="space-y-2">
              {dataset.savedReports.map((rep) => (
                <button
                  key={rep.id}
                  onClick={() => setActiveReport({ id: rep.id, title: rep.title, periodLabel: rep.periodLabel, markdown: rep.contentMarkdown })}
                  className="w-full text-left border border-line rounded-md p-2.5 hover:border-coral-300 bg-surface-subtle/50"
                >
                  <div className="text-[12px] font-semibold text-ink-900 truncate">{rep.title}</div>
                  <div className="text-[10px] text-ink-500 mt-0.5">{rep.createdAt} · {rep.periodLabel}</div>
                </button>
              ))}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
