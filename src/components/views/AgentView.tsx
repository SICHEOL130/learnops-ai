"use client";

import React, { useMemo, useState } from "react";
import {
  Bot,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Mail,
  Pencil,
  Search,
  Send,
  ShieldAlert,
  Terminal,
  Users,
  X,
} from "lucide-react";
import { useLearnOps } from "@/context/LearnOpsContext";
import {
  ApprovedReminderBatchResult,
  DraftOverride,
  filterEmployeeDrafts,
} from "@/lib/automation-engine";
import { HRD_TOOL_LABELS, HrdAgentResponse, runHrdAgent } from "@/lib/hrd-agent";
import { ReminderDeliveryStyle } from "@/lib/types";

const SAMPLE_QUERIES = [
  "현재 AI 역량이 가장 부족한 부서는 어디야?",
  "인사팀에 가장 필요한 교육을 추천해 줘.",
  "프롬프트 작성 실습에서 가장 많이 발생하는 실수는 뭐야?",
  "재실습 이후 점수가 얼마나 개선됐어?",
  "만족도는 높은데 실제 업무 적용률이 낮은 교육을 찾아줘.",
  "생성형 AI 교육 전후의 활용률을 비교해 줘.",
  "교육 종료 30일 후 실무 적용률이 가장 높은 부서는 어디야?",
  "AI 활용 역량이 낮고 기존 교육 효과도 낮은 부서를 찾아줘.",
  "교육 만족도는 높지만 실습 점수가 낮은 과정을 분석해 줘.",
  "데이터 분석 역량이 부족한 부서의 맞춤 교육과정을 설계해 줘.",
  "미이수자에게 보낼 안내 메일을 작성해줘.",
  "이번 분기 교육 성과 보고서를 작성해 줘.",
];

const EMP_PAGE_SIZE = 20;

export function AgentView() {
  const {
    dataset,
    recordApprovedAgentEmail,
    saveReport,
    setActiveTab,
    setSelectedCourseIdForFocus,
    setBuilderPreset,
  } = useLearnOps();

  const [query, setQuery] = useState("");
  const [history, setHistory] = useState<HrdAgentResponse[]>([]);
  const [deliveryStyle, setDeliveryStyle] = useState<ReminderDeliveryStyle>("per_course");
  const [selectedCourseDraftId, setSelectedCourseDraftId] = useState<string>("");
  const [selectedEmployeeDraftId, setSelectedEmployeeDraftId] = useState<string>("");
  const [empDraftSearch, setEmpDraftSearch] = useState<string>("");
  const [empDraftPage, setEmpDraftPage] = useState<number>(1);
  // Preserves edits independently for EVERY course (`course:<id>`) and EVERY employee (`emp:<id>`) — no 30-item cap
  const [editedDrafts, setEditedDrafts] = useState<Record<string, DraftOverride>>({});
  const [approvalResults, setApprovalResults] = useState<Record<number, ApprovedReminderBatchResult>>({});
  const [showFullTargetsModal, setShowFullTargetsModal] = useState<boolean>(false);
  const [targetSearch, setTargetSearch] = useState<string>("");
  const [targetCourseFilter, setTargetCourseFilter] = useState<string>("전체");

  const submitQuery = (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    const res = runHrdAgent(trimmed, dataset, { deliveryStyle });
    setHistory((prev) => [res, ...prev]);
    setApprovalResults((prev) => {
      const shifted: Record<number, ApprovedReminderBatchResult> = {};
      for (const [k, v] of Object.entries(prev)) {
        shifted[Number(k) + 1] = v;
      }
      return shifted;
    });
    if (res.emailProposal) {
      setDeliveryStyle(res.emailProposal.deliveryStyle);
      setSelectedCourseDraftId(res.emailProposal.courseDrafts[0]?.courseId ?? "");
      setSelectedEmployeeDraftId(res.emailProposal.employeeDrafts[0]?.employeeId ?? "");
      setEmpDraftSearch("");
      setEmpDraftPage(1);
      setEditedDrafts({});
    }
    setQuery("");
  };

  const latestProposal = history[0]?.emailProposal;

  const filteredEmployeeDrafts = useMemo(() => {
    if (!latestProposal) return [];
    return filterEmployeeDrafts(latestProposal.employeeDrafts, empDraftSearch);
  }, [latestProposal, empDraftSearch]);

  const totalEmpPages = Math.max(1, Math.ceil(filteredEmployeeDrafts.length / EMP_PAGE_SIZE));
  const safeEmpPage = Math.min(empDraftPage, totalEmpPages);
  const pagedEmployeeDrafts = useMemo(() => {
    const start = (safeEmpPage - 1) * EMP_PAGE_SIZE;
    return filteredEmployeeDrafts.slice(start, start + EMP_PAGE_SIZE);
  }, [filteredEmployeeDrafts, safeEmpPage]);

  const openCourseDetail = (courseId: string) => {
    setSelectedCourseIdForFocus(courseId);
    setActiveTab("courses");
  };

  const isKeyEdited = (key: string, defaultSubject: string, defaultBody: string) => {
    const ov = editedDrafts[key];
    if (!ov) return false;
    return (
      (ov.subject !== undefined && ov.subject !== defaultSubject) ||
      (ov.body !== undefined && ov.body !== defaultBody)
    );
  };

  const countEditedInCurrentMode = () => {
    if (!latestProposal) return 0;
    if (deliveryStyle === "per_course") {
      return latestProposal.courseDrafts.filter((cd) =>
        isKeyEdited(`course:${cd.courseId}`, cd.subject, cd.body)
      ).length;
    }
    return latestProposal.employeeDrafts.filter((ed) =>
      isKeyEdited(`emp:${ed.employeeId}`, ed.subject, ed.body)
    ).length;
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Main Agent Console */}
      <div className="lg:col-span-8 space-y-4">
        <div className="bg-white border border-line rounded-lg p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <Bot className="w-5 h-5 text-coral-500" />
              <div>
                <h1 className="text-[15px] font-semibold text-ink-950">AI HRD Agent — 도구 호출 기반 운영 에이전트</h1>
                <p className="text-[11px] text-ink-500">
                  자연어 의도 분류 + 18종 결정론적 분석 도구 실행 (운영·역량·실습·교육 효과 통합 · 외부 LLM 미연동 로컬 무료 엔진)
                </p>
              </div>
            </div>
            <span className="text-[10px] font-medium px-2 py-1 rounded border border-line bg-surface-subtle text-ink-700">
              실행 모드: 규칙 기반 로컬 분석 엔진
            </span>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitQuery(query);
            }}
            className="flex gap-2"
          >
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="예: 미이수자에게 보낼 안내 메일을 작성해줘."
              className="flex-1 text-[13px] border border-line rounded-md px-3 py-2 focus:outline-none focus:border-coral-500"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-coral-500 text-white rounded-md text-[13px] font-medium hover:bg-coral-600 shrink-0"
            >
              <Send className="w-3.5 h-3.5" />실행
            </button>
          </form>

          <div className="flex flex-wrap gap-1.5 mt-3">
            {SAMPLE_QUERIES.map((sq) => (
              <button
                key={sq}
                onClick={() => submitQuery(sq)}
                className="text-[11px] px-2.5 py-1 rounded-md border border-line bg-surface-subtle text-ink-700 hover:border-coral-300 hover:text-coral-700 transition-colors"
              >
                {sq}
              </button>
            ))}
          </div>
        </div>

        {/* Results */}
        {history.length === 0 ? (
          <div className="bg-white border border-line rounded-lg p-10 text-center text-[13px] text-ink-500">
            위 예시 질문을 클릭하거나 운영 질문을 입력하면 필요한 분석 도구를 자동 선택해 실행합니다.
          </div>
        ) : (
          history.map((res, idx) => {
            const prop = res.emailProposal;
            const approved = approvalResults[idx];

            const activeCourseDraft =
              prop?.courseDrafts.find((c) => c.courseId === selectedCourseDraftId) ?? prop?.courseDrafts[0];
            const activeEmpDraft =
              prop?.employeeDrafts.find((e) => e.employeeId === selectedEmployeeDraftId) ??
              filteredEmployeeDrafts[0] ??
              prop?.employeeDrafts[0];

            const editKey =
              deliveryStyle === "per_course" && activeCourseDraft
                ? `course:${activeCourseDraft.courseId}`
                : activeEmpDraft
                ? `emp:${activeEmpDraft.employeeId}`
                : "";
            const defaultSubject =
              (deliveryStyle === "per_course" ? activeCourseDraft?.subject : activeEmpDraft?.subject) ?? "";
            const defaultBody =
              (deliveryStyle === "per_course" ? activeCourseDraft?.body : activeEmpDraft?.body) ?? "";

            const currentSubject = editedDrafts[editKey]?.subject ?? defaultSubject;
            const currentBody = editedDrafts[editKey]?.body ?? defaultBody;
            const editedModeCount = idx === 0 ? countEditedInCurrentMode() : 0;

            return (
              <div key={idx} className="bg-white border border-line rounded-lg overflow-hidden">
                <div className="px-4 py-3 bg-surface-subtle border-b border-line flex items-center justify-between gap-2">
                  <div className="text-[13px] font-semibold text-ink-950">Q. {res.query}</div>
                  <span className={`text-[10px] px-2 py-0.5 rounded font-medium ${res.status === "completed" ? "bg-teal-50 text-teal-700" : "bg-amber-50 text-amber-800"}`}>
                    {res.status === "completed" ? "분석 완료" : "데이터 부족/범위 외"}
                  </span>
                </div>

                <div className="p-4 space-y-4 text-[12px]">
                  {/* Summary & Sample Scope */}
                  {(res.summary || res.sampleScope) && (
                    <div className="bg-surface-subtle border border-line-subtle rounded-md p-3 space-y-1">
                      {res.summary && <div className="text-[12.5px] font-semibold text-ink-950">{res.summary}</div>}
                      {res.sampleScope && <div className="text-[11px] text-ink-500">분석 대상 및 표본 수: {res.sampleScope}</div>}
                    </div>
                  )}

                  {/* Tool Trace */}
                  <div>
                    <div className="text-[11px] font-semibold text-ink-500 flex items-center gap-1.5 mb-1.5">
                      <Terminal className="w-3.5 h-3.5" />실행한 분석 도구 ({res.toolsExecuted.length}개)
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {res.toolsExecuted.map((t, ti) => (
                        <div key={ti} className="px-2.5 py-1.5 rounded border border-line bg-surface-subtle text-[11px]">
                          <span className="font-semibold text-ink-900">{t.label}</span>
                          <span className="text-ink-400 ml-1.5 tabular-nums">{t.durationMs}ms</span>
                          <div className="text-ink-500 mt-0.5">{t.summary}</div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Structured 4 sections */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <Block title="확인된 사실 (Facts)" items={res.facts} tone="neutral" />
                    <Block title="분석 근거 및 사용 데이터" items={res.evidence} tone="neutral" />
                    {res.hypotheses.length > 0 && <Block title="추가 확인 필요 가설" items={res.hypotheses} tone="amber" />}
                    <Block title="권장 조치" items={res.recommendedActions} tone="coral" />
                  </div>

                  {/* Approval gate & Quick Navigation */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-1 border-t border-line-subtle">
                    <div>
                      {res.requiresApproval ? (
                        <span className="inline-flex items-center gap-1 text-coral-700 font-medium">
                          <ShieldAlert className="w-3.5 h-3.5" />담당자 승인 필요 (자동 발송·변경 차단됨)
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-teal-700 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />조회 전용 분석 (승인 불필요)
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {res.suggestedBuilderPreset && (
                        <button
                          type="button"
                          onClick={() => {
                            setBuilderPreset(res.suggestedBuilderPreset!);
                            setActiveTab("course-builder");
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-coral-500 text-white font-medium hover:bg-coral-600"
                        >
                          AI Course Builder에서 설계안 열기 <ExternalLink className="w-3 h-3" />
                        </button>
                      )}
                      {res.targetTab && (
                        <button
                          type="button"
                          onClick={() => {
                            if (res.targetCourseId) setSelectedCourseIdForFocus(res.targetCourseId);
                            setActiveTab(res.targetTab!);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-line bg-white text-ink-800 hover:bg-surface-muted"
                        >
                          관련 분석 화면 이동 <ExternalLink className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Email Proposal Flow (Full-Target Approval + Per-Course / Per-Employee Unrestricted Search & Edit) */}
                  {prop && idx === 0 && (
                    <div className="border border-coral-200 bg-coral-50/40 rounded-lg p-4 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2 text-[13px] font-semibold text-ink-950">
                            <Mail className="w-4 h-4 text-coral-500" />
                            필수교육 미이수 리마인드 안내 초안 (기준일 {prop.referenceDate} · D-{prop.reminderWindowDays} 이내)
                          </div>
                          <div className="text-[11px] text-ink-600 mt-1 tabular-nums">
                            실제 처리 대상: <strong className="text-ink-950">전체 {prop.totalRecordCount}건</strong> (실제 직원{" "}
                            <strong className="text-ink-950">{prop.uniqueEmployeeCount}명</strong> · 복수 과정 미이수 {prop.multiCourseEmployeeCount}명) · 중복 제외 {prop.skippedDuplicateCount}건 · 종료 과정 제외 {prop.excludedEndedCourseCount}건
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {prop.totalRecordCount > 0 && (
                            <button
                              type="button"
                              onClick={() => setShowFullTargetsModal(true)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-line bg-white text-[11px] font-medium text-ink-800 hover:border-coral-400"
                            >
                              <Users className="w-3.5 h-3.5 text-coral-500" />
                              전체 대상자 목록 ({prop.totalRecordCount}건)
                            </button>
                          )}
                        </div>
                      </div>

                      {prop.totalRecordCount === 0 ? (
                        <div className="bg-white border border-line rounded-md p-4 text-[12px] text-ink-700">
                          <strong>승인 및 발송 차단됨:</strong> 현재 기준일·리마인드 조건에서 신규 발송할 유효 대상이 <strong>0건</strong>입니다 (중복 제외 {prop.skippedDuplicateCount}건, 종료 과정 제외 {prop.excludedEndedCourseCount}건).
                        </div>
                      ) : (
                        <>
                          {/* Delivery Style Toggle */}
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="inline-flex border border-line rounded-md overflow-hidden bg-white">
                              <button
                                type="button"
                                onClick={() => setDeliveryStyle("per_course")}
                                className={`px-3 py-1.5 text-[11px] font-medium ${
                                  deliveryStyle === "per_course" ? "bg-ink-950 text-white" : "text-ink-700 hover:bg-surface-muted"
                                }`}
                              >
                                과정별 개별 안내 ({prop.courseDrafts.length}개 과정)
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeliveryStyle("per_employee")}
                                className={`px-3 py-1.5 text-[11px] font-medium ${
                                  deliveryStyle === "per_employee" ? "bg-ink-950 text-white" : "text-ink-700 hover:bg-surface-muted"
                                }`}
                              >
                                개인별 통합 안내 (전체 {prop.employeeDrafts.length}명 · 복수미이수 {prop.multiCourseEmployeeCount}명)
                              </button>
                            </div>

                            {editedModeCount > 0 && (
                              <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white border border-coral-300 text-[11px] font-medium text-coral-700">
                                <Pencil className="w-3 h-3" />
                                사용자 수정 {editedModeCount}건 보존됨 (승인 기록에 반영)
                              </span>
                            )}
                          </div>

                          {/* Course-specific tabs OR Full searchable & paginated employee selector */}
                          {deliveryStyle === "per_course" ? (
                            <div className="space-y-2">
                              <div className="flex flex-wrap gap-1.5">
                                {prop.courseDrafts.map((cd) => {
                                  const active = activeCourseDraft?.courseId === cd.courseId;
                                  const edited = isKeyEdited(`course:${cd.courseId}`, cd.subject, cd.body);
                                  return (
                                    <button
                                      type="button"
                                      key={cd.courseId}
                                      onClick={() => setSelectedCourseDraftId(cd.courseId)}
                                      className={`px-2.5 py-1.5 rounded-md text-[11px] border text-left transition-colors ${
                                        active
                                          ? "bg-white border-coral-500 text-coral-700 font-semibold"
                                          : "bg-white/70 border-line text-ink-700 hover:bg-white"
                                      }`}
                                    >
                                      {cd.courseId} · {cd.courseTitle} ({cd.recordCount}건 · 마감 {cd.deadlineDate})
                                      {edited && <span className="ml-1.5 px-1 py-0.5 rounded bg-coral-100 text-coral-700 text-[9px]">수정됨</span>}
                                    </button>
                                  );
                                })}
                              </div>
                              {activeCourseDraft && (
                                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-white border border-line-subtle rounded px-3 py-2 text-ink-600">
                                  <span>
                                    마감일: <strong>{activeCourseDraft.deadlineDate}</strong> (D-{activeCourseDraft.daysLeft}) · 수료 기준: {activeCourseDraft.completionCriteriaText}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => openCourseDetail(activeCourseDraft.courseId)}
                                    className="inline-flex items-center gap-1 text-coral-600 font-medium hover:underline"
                                  >
                                    과정 상세 이동 <ExternalLink className="w-3 h-3" />
                                  </button>
                                </div>
                              )}
                            </div>
                          ) : (
                            <div className="bg-white border border-line rounded-md p-3 space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="relative flex-1 min-w-[220px]">
                                  <Search className="w-3.5 h-3.5 text-ink-400 absolute left-2.5 top-2" />
                                  <input
                                    value={empDraftSearch}
                                    onChange={(e) => {
                                      setEmpDraftSearch(e.target.value);
                                      setEmpDraftPage(1);
                                    }}
                                    placeholder="직원명 · 사번(예: EMP-1308) · 부서 검색 (전체 대상 조회)"
                                    className="w-full pl-8 pr-3 py-1.5 text-[12px] border border-line rounded bg-surface-subtle focus:bg-white focus:outline-none focus:border-coral-500"
                                  />
                                </div>
                                <div className="text-[11px] text-ink-600 tabular-nums flex items-center gap-2">
                                  <span>
                                    검색 결과 <strong>{filteredEmployeeDrafts.length}</strong> / 전체 {prop.employeeDrafts.length}명
                                  </span>
                                  {totalEmpPages > 1 && (
                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        disabled={safeEmpPage <= 1}
                                        onClick={() => setEmpDraftPage((p) => Math.max(1, p - 1))}
                                        className="p-1 rounded border border-line hover:bg-surface-muted disabled:opacity-40"
                                        aria-label="이전 페이지"
                                      >
                                        <ChevronLeft className="w-3 h-3" />
                                      </button>
                                      <span className="px-1">{safeEmpPage}/{totalEmpPages}</span>
                                      <button
                                        type="button"
                                        disabled={safeEmpPage >= totalEmpPages}
                                        onClick={() => setEmpDraftPage((p) => Math.min(totalEmpPages, p + 1))}
                                        className="p-1 rounded border border-line hover:bg-surface-muted disabled:opacity-40"
                                        aria-label="다음 페이지"
                                      >
                                        <ChevronRight className="w-3 h-3" />
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </div>

                              {filteredEmployeeDrafts.length === 0 ? (
                                <div className="text-[11.5px] text-ink-500 py-3 text-center">
                                  검색 조건(&ldquo;{empDraftSearch}&rdquo;)과 일치하는 미이수 대상자가 없습니다.
                                </div>
                              ) : (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-[168px] overflow-y-auto pr-1">
                                  {pagedEmployeeDrafts.map((ed) => {
                                    const active = activeEmpDraft?.employeeId === ed.employeeId;
                                    const edited = isKeyEdited(`emp:${ed.employeeId}`, ed.subject, ed.body);
                                    return (
                                      <button
                                        type="button"
                                        key={ed.employeeId}
                                        onClick={() => setSelectedEmployeeDraftId(ed.employeeId)}
                                        className={`px-2.5 py-1.5 rounded border text-left text-[11px] flex items-center justify-between gap-2 transition-colors ${
                                          active
                                            ? "bg-coral-50 border-coral-500 text-coral-800 font-semibold"
                                            : "bg-surface-subtle/50 border-line-subtle text-ink-700 hover:bg-white hover:border-line"
                                        }`}
                                      >
                                        <span className="truncate">
                                          {ed.employeeName} <span className="text-ink-400 font-mono text-[10px]">{ed.employeeId}</span> · {ed.department}
                                        </span>
                                        <span className="shrink-0 flex items-center gap-1">
                                          <span className="text-[10px] tabular-nums text-ink-500">{ed.courseCount}건</span>
                                          {edited && <span className="px-1 py-0.5 rounded bg-coral-100 text-coral-700 text-[9px]">수정됨</span>}
                                        </span>
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          )}

                          {/* Editable Subject & Body (Preserved per course / per employee) */}
                          <div className="space-y-1.5">
                            <div className="flex justify-between items-center text-[11px] text-ink-600">
                              <span>
                                편집 대상:{" "}
                                <strong className="text-ink-900">
                                  {deliveryStyle === "per_course"
                                    ? `${activeCourseDraft?.courseId} · ${activeCourseDraft?.courseTitle}`
                                    : `${activeEmpDraft?.employeeName} (${activeEmpDraft?.department} · ${activeEmpDraft?.employeeId})`}
                                </strong>
                              </span>
                              {isKeyEdited(editKey, defaultSubject, defaultBody) && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditedDrafts((prev) => {
                                      const next = { ...prev };
                                      delete next[editKey];
                                      return next;
                                    })
                                  }
                                  className="text-ink-500 hover:text-coral-600 underline"
                                >
                                  기본 초안으로 되돌리기
                                </button>
                              )}
                            </div>
                            <input
                              aria-label="안내문 제목"
                              value={currentSubject}
                              onChange={(e) =>
                                setEditedDrafts((p) => ({
                                  ...p,
                                  [editKey]: { ...p[editKey], subject: e.target.value },
                                }))
                              }
                              className="w-full text-[12px] border border-line rounded bg-white px-2.5 py-1.5 font-medium"
                            />
                            <textarea
                              aria-label="안내문 본문"
                              value={currentBody}
                              onChange={(e) =>
                                setEditedDrafts((p) => ({
                                  ...p,
                                  [editKey]: { ...p[editKey], body: e.target.value },
                                }))
                              }
                              rows={7}
                              className="w-full text-[12px] border border-line rounded bg-white p-2.5"
                            />
                          </div>

                          {/* Compact Preview Table (8 rows clearly labeled as preview, while approval processes ALL) */}
                          <div className="bg-white border border-line rounded-md overflow-hidden">
                            <div className="px-3 py-1.5 bg-surface-subtle border-b border-line flex justify-between items-center text-[11px]">
                              <span className="font-medium text-ink-700">
                                대상자 미리보기 (상위 {prop.previewTargets.length}건 표시 / 승인 시 전체 <strong>{prop.totalRecordCount}건</strong> 일괄 처리)
                              </span>
                              <button
                                type="button"
                                onClick={() => setShowFullTargetsModal(true)}
                                className="text-coral-600 font-medium hover:underline"
                              >
                                전체 {prop.totalRecordCount}건 보기
                              </button>
                            </div>
                            <div className="overflow-x-auto">
                              <table className="w-full text-[11px] text-left">
                                <thead className="border-b border-line text-ink-500">
                                  <tr>
                                    <th className="py-1.5 px-2.5">대상자</th>
                                    <th className="py-1.5 px-2.5">교육과정 / 마감일</th>
                                    <th className="py-1.5 px-2.5">미이수 사유</th>
                                    <th className="py-1.5 px-2.5 text-right">상세</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-line-subtle">
                                  {prop.previewTargets.map((t) => (
                                    <tr key={t.pairKey}>
                                      <td className="py-1.5 px-2.5 font-medium text-ink-900 whitespace-nowrap">
                                        {t.employeeName} <span className="text-ink-400 font-normal">({t.department})</span>
                                      </td>
                                      <td className="py-1.5 px-2.5 text-ink-700">
                                        {t.courseId} · {t.courseTitle} <span className="text-coral-600">({t.deadlineDate})</span>
                                      </td>
                                      <td className="py-1.5 px-2.5 text-ink-500">{t.incompleteReason}</td>
                                      <td className="py-1.5 px-2.5 text-right">
                                        <button
                                          type="button"
                                          onClick={() => openCourseDetail(t.courseId)}
                                          className="text-coral-600 hover:underline"
                                        >
                                          이동
                                        </button>
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>

                          {/* Approval Action Footer */}
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            <span className="text-[11px] text-ink-500">
                              실제 외부 이메일 미전송 · 승인 직전 최신 이수 상태 재검증 후 <strong>전체 {prop.totalRecordCount}건</strong>과 수정 안내문을 시뮬레이션 기록에 저장합니다.
                            </span>
                            {approved ? (
                              <div className={`text-[12px] font-semibold ${approved.ok ? "text-teal-700" : "text-coral-700"}`}>
                                {approved.ok
                                  ? `승인 및 시뮬레이션 완료: 전체 ${approved.processedRecordCount}건 (직원 ${approved.processedUniqueEmployeeCount}명) 처리 · 수정 안내문 ${approved.editedDraftCount}건 반영`
                                  : `차단됨: ${approved.blockedReason}`}
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={!prop.canApprove}
                                onClick={() => {
                                  const allPairKeys = prop.allTargets.map((t) => t.pairKey);
                                  const result = recordApprovedAgentEmail(
                                    allPairKeys,
                                    deliveryStyle,
                                    editedDrafts
                                  );
                                  setApprovalResults((prev) => ({ ...prev, [idx]: result }));
                                }}
                                className="px-3.5 py-1.5 bg-coral-500 text-white rounded-md text-[12px] font-medium hover:bg-coral-600 disabled:opacity-40"
                              >
                                전체 대상({prop.totalRecordCount}건) 승인 및 발송 시뮬레이션
                              </button>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  {/* Report Preview */}
                  {res.reportPreview && (
                    <div className="border border-line rounded-lg p-3 bg-surface-subtle space-y-2">
                      <div className="flex justify-between items-center">
                        <span className="font-semibold text-ink-900">{res.reportPreview.title}</span>
                        <button
                          onClick={() => {
                            saveReport({
                              type: res.reportPreview!.reportType ?? "monthly",
                              title: res.reportPreview!.title,
                              periodLabel: dataset.referenceDate,
                              contentMarkdown: res.reportPreview!.markdown,
                            });
                            setActiveTab("reports");
                          }}
                          className="px-2.5 py-1 bg-ink-950 text-white rounded text-[11px] font-medium"
                        >
                          Reports에 저장·편집
                        </button>
                      </div>
                      <pre className="text-[11px] text-ink-700 whitespace-pre-wrap max-h-48 overflow-y-auto bg-white p-2.5 rounded border border-line-subtle">
                        {res.reportPreview.markdown}
                      </pre>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Right sidebar: 18 Tools Registry */}
      <aside className="lg:col-span-4 space-y-4">
        <div className="bg-white border border-line rounded-lg p-4">
          <h2 className="text-[13px] font-semibold text-ink-950 mb-1">내장 분석 도구 ({Object.keys(HRD_TOOL_LABELS).length}종)</h2>
          <p className="text-[11px] text-ink-500 mb-3">질문 의도에 따라 아래 결정론적 함수가 자동 선택·실행됩니다.</p>
          <div className="space-y-1.5">
            {Object.entries(HRD_TOOL_LABELS).map(([key, label], i) => (
              <div key={key} className="flex items-center justify-between text-[12px] py-1.5 px-2 rounded bg-surface-subtle border border-line-subtle">
                <span className="text-ink-900 font-medium">{i + 1}. {label}</span>
                <span className="text-[10px] font-mono text-ink-400">{key.split("_")[0]}</span>
              </div>
            ))}
          </div>
        </div>
      </aside>

      {/* Full Target List Modal (all 245+ records searchable & inspectable) */}
      {showFullTargetsModal && latestProposal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950/40 p-4">
          <div className="bg-white border border-line rounded-lg w-full max-w-4xl max-h-[85vh] flex flex-col">
            <div className="px-5 py-3.5 border-b border-line flex items-center justify-between">
              <div>
                <h3 className="text-[15px] font-semibold text-ink-950">
                  전체 리마인드 대상자 목록 ({latestProposal.totalRecordCount}건 · 직원 {latestProposal.uniqueEmployeeCount}명)
                </h3>
                <p className="text-[11px] text-ink-500 mt-0.5">
                  종료 과정({latestProposal.excludedEndedCourseCount}건) 및 중복 발송({latestProposal.skippedDuplicateCount}건)은 이미 제외되었습니다.
                </p>
              </div>
              <button onClick={() => setShowFullTargetsModal(false)} className="p-1.5 rounded hover:bg-surface-muted">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="px-5 py-2.5 border-b border-line-subtle bg-surface-subtle flex flex-wrap gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-ink-400 absolute left-2.5 top-2" />
                <input
                  value={targetSearch}
                  onChange={(e) => setTargetSearch(e.target.value)}
                  placeholder="이름·사번·부서 검색"
                  className="w-full pl-8 pr-3 py-1 text-[12px] border border-line rounded bg-white"
                />
              </div>
              <select
                value={targetCourseFilter}
                onChange={(e) => setTargetCourseFilter(e.target.value)}
                className="text-[12px] border border-line rounded px-2.5 py-1 bg-white"
              >
                <option value="전체">전체 진행중 필수과정 ({latestProposal.courseDrafts.length}개)</option>
                {latestProposal.courseDrafts.map((cd) => (
                  <option key={cd.courseId} value={cd.courseId}>
                    {cd.courseId} · {cd.courseTitle} ({cd.recordCount}건)
                  </option>
                ))}
              </select>
            </div>
            <div className="flex-1 overflow-y-auto">
              <table className="w-full text-[11.5px] text-left">
                <thead className="sticky top-0 bg-white border-b border-line text-ink-500">
                  <tr>
                    <th className="py-2 px-3">사번 / 이름</th>
                    <th className="py-2 px-3">부서 / 직급</th>
                    <th className="py-2 px-3">과정명</th>
                    <th className="py-2 px-3">마감일</th>
                    <th className="py-2 px-3">미이수 사유 및 남은 조건</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line-subtle">
                  {latestProposal.allTargets
                    .filter((t) => {
                      if (targetCourseFilter !== "전체" && t.courseId !== targetCourseFilter) return false;
                      if (targetSearch.trim()) {
                        const q = targetSearch.toLowerCase();
                        return (
                          t.employeeName.toLowerCase().includes(q) ||
                          t.employeeId.toLowerCase().includes(q) ||
                          t.department.toLowerCase().includes(q)
                        );
                      }
                      return true;
                    })
                    .map((t) => (
                      <tr key={t.pairKey} className="hover:bg-surface-subtle/50">
                        <td className="py-2 px-3 font-medium text-ink-900 whitespace-nowrap">
                          {t.employeeName} <span className="text-ink-400 font-mono text-[10px]">{t.employeeId}</span>
                        </td>
                        <td className="py-2 px-3 text-ink-600 whitespace-nowrap">{t.department} · {t.rank}</td>
                        <td className="py-2 px-3 text-ink-800">{t.courseId} · {t.courseTitle}</td>
                        <td className="py-2 px-3 text-coral-600 whitespace-nowrap tabular-nums">{t.deadlineDate} (D-{t.daysLeft})</td>
                        <td className="py-2 px-3 text-ink-600">{t.incompleteReason}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Block({ title, items, tone }: { title: string; items: string[]; tone: "neutral" | "amber" | "coral" }) {
  const cls =
    tone === "coral"
      ? "border-coral-200 bg-coral-50/50"
      : tone === "amber"
      ? "border-amber-200 bg-amber-50/50"
      : "border-line-subtle bg-surface-subtle/50";
  return (
    <div className={`border rounded-md p-3 ${cls}`}>
      <div className="text-[11px] font-semibold text-ink-900 mb-1.5">{title}</div>
      <ul className="space-y-1 text-[12px] text-ink-700 list-disc list-inside">
        {items.map((it, i) => (
          <li key={i}>{it}</li>
        ))}
      </ul>
    </div>
  );
}
