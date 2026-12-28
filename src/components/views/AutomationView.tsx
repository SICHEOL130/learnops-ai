"use client";

import React, { useState } from "react";
import { ArrowRight, CheckCircle2, ChevronDown, ChevronUp, Play, RotateCcw, Search, Settings2, Workflow, XCircle } from "lucide-react";
import { useLearnOps } from "@/context/LearnOpsContext";

export function AutomationView() {
  const { dataset, toggleWorkflow, updateWorkflowRule, runWorkflowTest, approveAutomationLog, retryFailedLogStep } =
    useLearnOps();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [ruleDraft, setRuleDraft] = useState("");
  const [approvalDraft, setApprovalDraft] = useState(true);
  const [windowDraft, setWindowDraft] = useState<number>(7);
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);
  const [dispatchFilterEditedOnly, setDispatchFilterEditedOnly] = useState<boolean>(false);
  const [dispatchSearch, setDispatchSearch] = useState<string>("");

  return (
    <div className="space-y-4">
      <div className="bg-white border border-line rounded-lg p-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Workflow className="w-5 h-5 text-coral-500" />
          <div>
            <h1 className="text-[15px] font-semibold text-ink-950">Automation Center — 반복 업무 자동화</h1>
            <p className="text-[11px] text-ink-500">
              6종 워크플로우가 각 업무별 실제 대상자 판정 엔진으로 동작합니다. (로컬 시뮬레이션 · 브라우저 종료 시 자동 스케줄 미실행)
            </p>
          </div>
        </div>
        <span className="text-[11px] px-2.5 py-1 rounded border border-line bg-surface-subtle text-ink-700 tabular-nums">
          누적 중복 방지 키: <strong>{dataset.sentNotificationKeys.length}건</strong>
        </span>
      </div>

      {/* 6 Visual Workflow Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {dataset.workflows.map((wf) => {
          const isEditing = editingId === wf.id;
          return (
            <div key={wf.id} className="bg-white border border-line rounded-lg p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-mono text-ink-400">{wf.id}</span>
                    <h2 className="text-[14px] font-semibold text-ink-950">{wf.name}</h2>
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                      wf.lastStatus === "정상" ? "bg-teal-50 text-teal-700" :
                      wf.lastStatus === "승인대기" ? "bg-amber-50 text-amber-800" :
                      wf.lastStatus === "실패" ? "bg-coral-50 text-coral-700" : "bg-surface-muted text-ink-600"
                    }`}>
                      {wf.lastStatus}
                    </span>
                  </div>
                  <p className="text-[12px] text-ink-500 mt-1">{wf.description}</p>
                </div>

                <label className="inline-flex items-center cursor-pointer shrink-0">
                  <input type="checkbox" checked={wf.enabled} onChange={() => toggleWorkflow(wf.id)} className="sr-only peer" />
                  <div className="w-9 h-5 bg-line rounded-full peer peer-checked:bg-coral-500 relative transition-colors">
                    <div className={`w-3.5 h-3.5 bg-white rounded-full absolute top-[3px] transition-transform ${wf.enabled ? "translate-x-[19px]" : "translate-x-[3px]"}`} />
                  </div>
                </label>
              </div>

              {/* Visual Node Flow */}
              <div className="flex flex-wrap items-center gap-1.5 p-2.5 bg-surface-subtle border border-line-subtle rounded-md">
                {wf.steps.map((step, si) => (
                  <React.Fragment key={step}>
                    <div className="px-2 py-1 bg-white border border-line rounded text-[11px] font-medium text-ink-800">
                      {si + 1}. {step}
                    </div>
                    {si < wf.steps.length - 1 && <ArrowRight className="w-3 h-3 text-ink-400 shrink-0" />}
                  </React.Fragment>
                ))}
              </div>

              {isEditing ? (
                <div className="border border-line rounded-md p-3 bg-surface-subtle space-y-2 text-[12px]">
                  <input value={ruleDraft} onChange={(e) => setRuleDraft(e.target.value)} className="w-full border border-line rounded px-2 py-1 bg-white" />
                  {wf.id === "WF-02" && (
                    <div className="flex items-center gap-2">
                      <label className="text-[11px] text-ink-600">리마인드 기간 (마감 D-N일 이내):</label>
                      <input
                        type="number"
                        min={1}
                        max={60}
                        value={windowDraft}
                        onChange={(e) => setWindowDraft(Number(e.target.value))}
                        className="w-20 border border-line rounded px-2 py-1 bg-white tabular-nums"
                      />
                    </div>
                  )}
                  <label className="inline-flex items-center gap-2">
                    <input type="checkbox" checked={approvalDraft} onChange={(e) => setApprovalDraft(e.target.checked)} />
                    발송·실행 전 담당자 승인 필수
                  </label>
                  <div className="flex justify-end gap-2">
                    <button onClick={() => setEditingId(null)} className="px-2.5 py-1 border border-line rounded bg-white text-[11px]">취소</button>
                    <button
                      onClick={() => {
                        updateWorkflowRule(wf.id, ruleDraft, approvalDraft, wf.id === "WF-02" ? windowDraft : undefined);
                        setEditingId(null);
                      }}
                      className="px-2.5 py-1 bg-ink-950 text-white rounded text-[11px]"
                    >
                      저장
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-500">
                  <div>
                    조건: <span className="text-ink-800 font-medium">{wf.scheduleRule}</span>
                    {wf.id === "WF-02" && <span className="ml-1.5 text-coral-700 font-medium">(마감 D-{wf.reminderWindowDays ?? 7} 이내)</span>}
                    {" "}· 승인 {wf.requiresApproval ? "필수" : "자동"}
                    {wf.lastRunAt && <span className="ml-2">· 최근 실행 {wf.lastRunAt}</span>}
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      onClick={() => {
                        setEditingId(wf.id);
                        setRuleDraft(wf.scheduleRule);
                        setApprovalDraft(wf.requiresApproval);
                        setWindowDraft(wf.reminderWindowDays ?? 7);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 border border-line rounded text-ink-700 hover:bg-surface-muted"
                    >
                      <Settings2 className="w-3 h-3" />조건 수정
                    </button>
                    <button
                      disabled={!wf.enabled}
                      onClick={() => runWorkflowTest(wf.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-coral-500 text-white rounded font-medium hover:bg-coral-600 disabled:opacity-40"
                    >
                      <Play className="w-3 h-3" />테스트 실행
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Execution Logs & Human-in-the-loop Approval */}
      <section className="bg-white border border-line rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-line flex justify-between items-center">
          <h2 className="text-[14px] font-semibold text-ink-950">실행 이력 및 담당자 승인 큐 ({dataset.automationLogs.length}건)</h2>
          <span className="text-[11px] text-ink-500">승인 직전 최신 상태 재검증 · 전체 대상 처리 · 단계별 실제 재실행</span>
        </div>
        <div className="divide-y divide-line-subtle">
          {dataset.automationLogs.map((log) => (
            <div key={log.id} className="p-4 space-y-2 text-[12px]">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                      log.status === "완료(시뮬레이션)" ? "bg-teal-50 text-teal-700" :
                      log.status === "승인대기" ? "bg-amber-50 text-amber-800 border border-amber-200" :
                      log.status === "실패" ? "bg-coral-50 text-coral-700 border border-coral-200" : "bg-surface-muted text-ink-600"
                    }`}>
                      {log.status}
                    </span>
                    <span className="font-semibold text-ink-950">{log.workflowName}</span>
                    <span className="text-[11px] text-ink-400">{log.executedAt}</span>
                  </div>
                  <p className="text-ink-700 mt-1">{log.messagePreview}</p>
                  <p className="text-[11px] text-ink-500 mt-0.5 tabular-nums">
                    대상 기록 <strong>{log.targetCount}건</strong>
                    {log.uniqueEmployeeCount !== undefined && <> (실제 직원 <strong>{log.uniqueEmployeeCount}명</strong>)</>}
                    {" "}· 중복 제외 <strong>{log.skippedDuplicateCount}건</strong>
                    {log.reverifiedExcludedCount ? <> · 재검증 제외 <strong>{log.reverifiedExcludedCount}건</strong></> : null}
                    {" "}· {log.note}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {log.status === "승인대기" && (
                    <>
                      <button
                        onClick={() => approveAutomationLog(log.id, "approve")}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-coral-500 text-white rounded text-[11px] font-medium hover:bg-coral-600"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />전체 대상 승인·시뮬레이션
                      </button>
                      <button
                        onClick={() => approveAutomationLog(log.id, "reject")}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-line rounded text-[11px] text-ink-700 hover:bg-surface-muted"
                      >
                        <XCircle className="w-3.5 h-3.5" />반려
                      </button>
                    </>
                  )}
                  {log.status === "실패" && (
                    <button
                      onClick={() => retryFailedLogStep(log.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-ink-950 text-white rounded text-[11px] font-medium"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />실패 단계 실제 재시도
                    </button>
                  )}
                </div>
              </div>

              {log.stepResults && log.stepResults.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 pt-1">
                  {log.stepResults.map((sr, si) => (
                    <div key={si} className="text-[11px] px-2.5 py-1.5 rounded bg-surface-subtle border border-line-subtle">
                      <div className="flex justify-between items-center">
                        <span className="font-medium text-ink-800">{si + 1}. {sr.step}</span>
                        <span className={`text-[10px] font-medium ${sr.status === "완료" ? "text-teal-700" : sr.status === "실패" ? "text-coral-600" : "text-amber-700"}`}>
                          {sr.status}
                        </span>
                      </div>
                      <div className="text-ink-500 mt-0.5 truncate" title={sr.detail}>{sr.detail}</div>
                    </div>
                  ))}
                </div>
              )}

              {log.approvedDispatches && log.approvedDispatches.length > 0 && (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setExpandedLogId((prev) => (prev === log.id ? null : log.id));
                      setDispatchFilterEditedOnly(false);
                      setDispatchSearch("");
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-coral-700 hover:underline"
                  >
                    {expandedLogId === log.id ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    승인된 발송 안내문 기록 확인 ({log.approvedDispatches.length}종 · 사용자 수정 {log.editedDraftCount ?? 0}건)
                  </button>

                  {expandedLogId === log.id && (
                    <div className="mt-2 border border-line rounded-md bg-surface-subtle p-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="relative flex-1 min-w-[180px]">
                          <Search className="w-3.5 h-3.5 text-ink-400 absolute left-2 top-1.5" />
                          <input
                            value={dispatchSearch}
                            onChange={(e) => setDispatchSearch(e.target.value)}
                            placeholder="대상·제목·본문 검색"
                            className="w-full pl-7 pr-2.5 py-1 text-[11px] border border-line rounded bg-white"
                          />
                        </div>
                        <label className="inline-flex items-center gap-1.5 text-[11px] text-ink-700">
                          <input
                            type="checkbox"
                            checked={dispatchFilterEditedOnly}
                            onChange={(e) => setDispatchFilterEditedOnly(e.target.checked)}
                          />
                          사용자 수정 안내문만 보기 ({log.editedDraftCount ?? 0}건)
                        </label>
                      </div>

                      <div className="space-y-2 max-h-72 overflow-y-auto">
                        {log.approvedDispatches
                          .filter((d) => {
                            if (dispatchFilterEditedOnly && !d.isEdited) return false;
                            if (dispatchSearch.trim()) {
                              const q = dispatchSearch.toLowerCase();
                              return (
                                d.scopeLabel.toLowerCase().includes(q) ||
                                d.subject.toLowerCase().includes(q) ||
                                d.body.toLowerCase().includes(q)
                              );
                            }
                            return true;
                          })
                          .slice(0, 50)
                          .map((d) => (
                            <div key={d.scopeKey} className="bg-white border border-line-subtle rounded p-2.5 text-[11px] space-y-1">
                              <div className="flex flex-wrap items-center justify-between gap-1">
                                <span className="font-semibold text-ink-950">{d.scopeLabel}</span>
                                <div className="flex items-center gap-1.5">
                                  <span className="text-ink-500 tabular-nums">{d.recordCount}건 / {d.uniqueEmployeeCount}명</span>
                                  {d.isEdited && (
                                    <span className="px-1.5 py-0.5 rounded bg-coral-50 text-coral-700 border border-coral-200 text-[10px] font-medium">
                                      사용자 수정 반영됨
                                    </span>
                                  )}
                                </div>
                              </div>
                              <div className="font-medium text-ink-900">제목: {d.subject}</div>
                              <pre className="text-[11px] text-ink-600 whitespace-pre-wrap bg-surface-subtle/60 p-2 rounded border border-line-subtle">
                                {d.body}
                              </pre>
                            </div>
                          ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
