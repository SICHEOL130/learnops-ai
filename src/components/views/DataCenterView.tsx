"use client";

import React, { useState } from "react";
import { AlertTriangle, CheckCircle2, Database, Download, RotateCcw, Upload } from "lucide-react";
import { useLearnOps } from "@/context/LearnOpsContext";
import {
  downloadAsCsv,
  downloadAsExcel,
  parseSpreadsheetFile,
  UploadTableType,
  validateUploadedRows,
  ValidationResult,
} from "@/lib/data-validation";

const TABLES: { id: UploadTableType; label: string; desc: string }[] = [
  { id: "employees", label: "임직원 정보", desc: "사번·부서·직급·입사일·역량" },
  { id: "courses", label: "교육과정 정보", desc: "일정·정원·수료 기준·카테고리" },
  { id: "enrollments", label: "교육 신청 내역", desc: "사번×과정 중복·매칭 검증" },
  { id: "attendance", label: "출결 기록", desc: "출석률(0~100)·점수 범위 검증" },
  { id: "completions", label: "교육 이수 내역", desc: "이수 상태·완료일 검증" },
  { id: "surveys", label: "만족도 조사 결과", desc: "1~5점 범위·주관식 의견" },
  { id: "budgets", label: "교육 예산 및 집행", desc: "배정·집행 금액(>=0) 검증" },
  { id: "competencyTargets", label: "직무별 목표 역량 (2.0)", desc: "부서×직급×12역량 목표·중요도" },
  { id: "competencyAssessments", label: "개인별 역량 진단 (2.0)", desc: "분기별 0~100 역량 평가 이력" },
  { id: "practiceSubmissions", label: "AI 실습 제출 (2.0)", desc: "과제 제출 및 자동 Rubric 평가" },
  { id: "followupSurveys", label: "후속 설문·효과 (2.0)", desc: "7/30/90일 시점·종료일 검증" },
];

export function DataCenterView() {
  const { dataset, importValidRows, resetAllData, showToast } = useLearnOps();
  const [selectedTable, setSelectedTable] = useState<UploadTableType>("enrollments");
  const [validation, setValidation] = useState<ValidationResult | null>(null);
  const [fileName, setFileName] = useState<string>("");

  const getRowsForTable = (t: UploadTableType): Record<string, unknown>[] => {
    switch (t) {
      case "employees":
        return dataset.employees as unknown as Record<string, unknown>[];
      case "courses":
        return dataset.courses as unknown as Record<string, unknown>[];
      case "enrollments":
        return dataset.enrollments as unknown as Record<string, unknown>[];
      case "attendance":
        return dataset.enrollments.map((e) => ({
          employeeId: e.employeeId,
          courseId: e.courseId,
          status: e.status,
          attendanceRate: e.attendanceRate,
          score: e.score ?? "",
        }));
      case "completions":
        return dataset.enrollments.map((e) => ({
          employeeId: e.employeeId,
          courseId: e.courseId,
          completionStatus: e.completionStatus,
          completedDate: e.completedDate ?? "",
        }));
      case "surveys":
        return dataset.surveys as unknown as Record<string, unknown>[];
      case "budgets":
        return dataset.courses.map((c) => ({
          courseId: c.id,
          title: c.title,
          budgetAllocated: c.budgetAllocated,
          budgetActual: c.budgetActual,
        }));
      case "competencyTargets":
        return (dataset.competencyTargets ?? []) as unknown as Record<string, unknown>[];
      case "competencyAssessments":
        return (dataset.competencyAssessments ?? []).map((a) => ({
          id: a.id,
          employeeId: a.employeeId,
          period: a.period,
          assessedDate: a.assessedDate,
          source: a.source,
          ...Object.fromEntries(Object.entries(a.scores).map(([k, v]) => [`score_${k}`, v])),
        }));
      case "practiceSubmissions":
        return (dataset.practiceSubmissions ?? []).map((s) => ({
          id: s.id,
          taskId: s.taskId,
          employeeId: s.employeeId,
          courseId: s.courseId,
          attemptNumber: s.attemptNumber,
          submittedAt: s.submittedAt,
          totalScore: s.totalScore,
          submissionText: s.submissionText,
        }));
      case "followupSurveys":
        return (dataset.followupSurveys ?? []).map((f) => ({
          id: f.id,
          courseId: f.courseId,
          employeeId: f.employeeId,
          checkpointDays: f.checkpointDays,
          submittedDate: f.submittedDate,
          appliedToWork: f.appliedToWork,
          applicationScore: f.applicationScore,
          weeklySavedMinutes: f.weeklySavedMinutes ?? 0,
          continuedLearning: f.continuedLearning,
          unappliedReasons: f.unappliedReasons.join(","),
          applicationCase: f.applicationCase ?? "",
        }));
    }
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    try {
      const rows = await parseSpreadsheetFile(file);
      const res = validateUploadedRows(selectedTable, rows, dataset);
      setValidation(res);
      showToast(`파일 검증 완료: 전체 ${res.totalRows}행 중 정상 ${res.validRows.length}행 / 오류 ${res.issues.length}건`);
    } catch {
      showToast("파일을 읽을 수 없습니다. CSV 또는 Excel(.xlsx) 형식을 확인하세요.");
    }
    e.target.value = "";
  };

  const handleLoadDirtySample = () => {
    const dirtyRows: Record<string, unknown>[] = [
      { employeeId: "EMP-1001", courseId: "CRS-032", enrolledDate: "2026-12-20", status: "신청", attendanceRate: 0, score: "", completionStatus: "진행중" },
      { employeeId: "", courseId: "CRS-006", enrolledDate: "2026-12-20", status: "신청", attendanceRate: 0, score: "", completionStatus: "진행중" },
      { employeeId: "EMP-1002", courseId: "CRS-999", enrolledDate: "2026-12-20", status: "신청", attendanceRate: 0, score: "", completionStatus: "진행중" },
      { employeeId: "EMP-1003", courseId: "CRS-006", enrolledDate: "2026-13-45", status: "신청", attendanceRate: 150, score: 120, completionStatus: "이상상태" },
      { employeeId: "EMP-1001", courseId: "CRS-032", enrolledDate: "2026-12-20", status: "신청", attendanceRate: 0, score: "", completionStatus: "진행중" },
    ];
    setSelectedTable("enrollments");
    setFileName("08_dirty_upload_test.csv (내장 오류 검증 샘플)");
    setValidation(validateUploadedRows("enrollments", dirtyRows, dataset));
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-line rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Database className="w-5 h-5 text-coral-500" />
          <div>
            <h1 className="text-[15px] font-semibold text-ink-950">Data Center — 데이터 업로드·검증·관리</h1>
            <p className="text-[11px] text-ink-500">
              11종(기존 7종 + 2.0 역량·실습·교육효과 4종) CSV/Excel 업로드·다운로드, 오류 행 식별 및 정상 행 선택 반영을 지원합니다.
            </p>
          </div>
        </div>
        <button
          onClick={resetAllData}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-line rounded-md text-[12px] text-ink-700 hover:bg-coral-50 hover:text-coral-700"
        >
          <RotateCcw className="w-3.5 h-3.5" />초기 가상 데이터로 복원
        </button>
      </div>

      {/* 7 Tables Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {TABLES.map((t) => {
          const cnt = getRowsForTable(t.id).length;
          const active = selectedTable === t.id;
          return (
            <div
              key={t.id}
              onClick={() => setSelectedTable(t.id)}
              className={`cursor-pointer bg-white border rounded-lg p-3.5 transition-colors ${
                active ? "border-coral-500 bg-coral-50/30" : "border-line hover:border-ink-400"
              }`}
            >
              <div className="flex justify-between items-start">
                <div className="text-[13px] font-semibold text-ink-950">{t.label}</div>
                <span className="text-[12px] font-semibold tabular-nums text-coral-600">{cnt.toLocaleString()}행</span>
              </div>
              <div className="text-[11px] text-ink-500 mt-1">{t.desc}</div>
              <div className="flex gap-1.5 mt-3">
                <button
                  onClick={(e) => { e.stopPropagation(); downloadAsCsv(getRowsForTable(t.id), `LearnOps_${t.id}.csv`); }}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[10px] border border-line rounded bg-white hover:bg-surface-muted"
                >
                  <Download className="w-3 h-3" />CSV
                </button>
                <button
                  onClick={(e) => { e.stopPropagation(); downloadAsExcel(getRowsForTable(t.id), `LearnOps_${t.id}.xlsx`, t.label); }}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[10px] border border-line rounded bg-white hover:bg-surface-muted"
                >
                  <Download className="w-3 h-3" />Excel
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Upload & Validation Box */}
      <div className="bg-white border border-line rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[14px] font-semibold text-ink-950">
              데이터 업로드 및 오류 검증 — 선택 테이블: <span className="text-coral-600">{TABLES.find((t) => t.id === selectedTable)?.label}</span>
            </h2>
            <p className="text-[11px] text-ink-500 mt-0.5">
              필수값 누락, 중복 사번·신청, 미등록 과정, 잘못된 날짜, 출석률/점수 범위 오류, 이수 상태, 부서-과정 매칭 오류를 자동 점검합니다.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={handleLoadDirtySample}
              className="px-3 py-1.5 border border-amber-300 bg-amber-50 text-amber-900 rounded-md text-[12px] font-medium hover:bg-amber-100"
            >
              오류 검증 샘플 테스트
            </button>
            <label className="cursor-pointer inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-ink-950 text-white rounded-md text-[12px] font-medium hover:bg-ink-900">
              <Upload className="w-3.5 h-3.5" />CSV / Excel 업로드
              <input type="file" accept=".csv,.xlsx,.xls" onChange={handleFile} className="hidden" />
            </label>
          </div>
        </div>

        {validation && (
          <div className="border border-line rounded-lg overflow-hidden">
            <div className="px-4 py-3 bg-surface-subtle border-b border-line flex flex-wrap items-center justify-between gap-2">
              <div className="text-[12px]">
                <strong>{fileName}</strong> — 전체 <span className="tabular-nums font-semibold">{validation.totalRows}</span>행 ·{" "}
                <span className="text-teal-700 font-semibold tabular-nums">정상 {validation.validRows.length}행</span> ·{" "}
                <span className="text-coral-600 font-semibold tabular-nums">오류 {validation.issues.length}건</span>
              </div>
              {validation.validRows.length > 0 && (
                <button
                  onClick={() => {
                    importValidRows(validation.table, validation.validRows);
                    setValidation(null);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 bg-coral-500 text-white rounded text-[12px] font-medium hover:bg-coral-600"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />정상 데이터({validation.validRows.length}행)만 반영
                </button>
              )}
            </div>

            {validation.issues.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-[12px] text-left">
                  <thead className="bg-white border-b border-line text-[11px] text-ink-500">
                    <tr>
                      <th className="py-2 px-3 w-16">행</th>
                      <th className="py-2 px-3">필드</th>
                      <th className="py-2 px-3">입력값</th>
                      <th className="py-2 px-3">오류 내용</th>
                      <th className="py-2 px-3">수정 방법</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line-subtle">
                    {validation.issues.map((iss, i) => (
                      <tr key={i} className="bg-coral-50/20">
                        <td className="py-2 px-3 tabular-nums font-medium">{iss.row}행</td>
                        <td className="py-2 px-3 font-mono text-[11px]">{iss.field}</td>
                        <td className="py-2 px-3 text-ink-500">{iss.value || "(빈 값)"}</td>
                        <td className="py-2 px-3 text-coral-700 font-medium flex items-center gap-1">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />{iss.reason}
                        </td>
                        <td className="py-2 px-3 text-ink-700">{iss.fixHint}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-5 text-center text-[12px] text-teal-700">모든 행이 검증 규칙을 통과했습니다.</div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
