"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Award,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Eye,
  FileBarChart2,
  FlaskConical,
  RefreshCw,
  Send,
  ShieldAlert,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useLearnOps } from "@/context/LearnOpsContext";
import { downloadAsExcel } from "@/lib/data-validation";
import {
  getLinkedCoursesForTask,
  resolvePracticeSubmissionContext,
  summarizePracticeLabAnalytics,
} from "@/lib/practice-lab";
import { generateReportMarkdown } from "@/lib/report-generator";
import { PRACTICE_CATEGORIES, PracticeCategory, PracticeSubmission } from "@/lib/types";

export function PracticeLabView() {
  const {
    dataset,
    role,
    currentLearner,
    submitPracticeAttempt,
    reviewPracticeSubmission,
    enrollEmployee,
    saveReport,
    setActiveTab,
    showToast,
  } = useLearnOps();

  const [catFilter, setCatFilter] = useState<PracticeCategory | "전체">("전체");
  const [selectedTaskId, setSelectedTaskId] = useState<string>(dataset.practiceTasks[0]?.id ?? "PRC-01");
  const [selectedCourseOverride, setSelectedCourseOverride] = useState<string>("");
  const [draftText, setDraftText] = useState<string>("");
  const [showReference, setShowReference] = useState<boolean>(false);
  const [latestSubmitted, setLatestSubmitted] = useState<PracticeSubmission | null>(null);

  // Admin mode review state
  const [adminTab, setAdminTab] = useState<"analytics" | "review" | "tasks">("analytics");
  const [reviewSubId, setReviewSubId] = useState<string>("");
  const [adminFeedbackText, setAdminFeedbackText] = useState<string>("");

  const filteredTasks = useMemo(
    () =>
      dataset.practiceTasks.filter((t) => catFilter === "전체" || t.category === catFilter),
    [dataset.practiceTasks, catFilter]
  );

  const selectedTask = useMemo(
    () => dataset.practiceTasks.find((t) => t.id === selectedTaskId) ?? dataset.practiceTasks[0],
    [dataset.practiceTasks, selectedTaskId]
  );

  // Resolve real participating course (supports many-to-many linked new courses & autonomous unenrolled practice)
  const submissionContext = useMemo(() => {
    if (!selectedTask) return null;
    const validOverride =
      selectedCourseOverride &&
      getLinkedCoursesForTask(selectedTask, dataset.courses).some((c) => c.id === selectedCourseOverride)
        ? selectedCourseOverride
        : undefined;
    return resolvePracticeSubmissionContext(dataset, selectedTask.id, currentLearner.id, validOverride);
  }, [dataset, selectedTask, currentLearner.id, selectedCourseOverride]);

  const activeCourseId = submissionContext?.courseId ?? selectedTask?.relatedCourseId ?? "";

  // STRICT RBAC + Course-scoped history: isolate attempts by (employeeId, courseId, taskId)
  const myTaskSubmissions = useMemo(() => {
    if (!selectedTask) return [];
    return dataset.practiceSubmissions
      .filter(
        (s) =>
          s.employeeId === currentLearner.id &&
          s.taskId === selectedTask.id &&
          s.courseId === activeCourseId
      )
      .sort((a, b) => a.attemptNumber - b.attemptNumber);
  }, [dataset.practiceSubmissions, currentLearner.id, selectedTask, activeCourseId]);

  const myOtherCourseTaskSubmissions = useMemo(() => {
    if (!selectedTask) return [];
    return dataset.practiceSubmissions.filter(
      (s) =>
        s.employeeId === currentLearner.id &&
        s.taskId === selectedTask.id &&
        s.courseId !== activeCourseId
    );
  }, [dataset.practiceSubmissions, currentLearner.id, selectedTask, activeCourseId]);

  const myAllSubmissions = useMemo(
    () =>
      dataset.practiceSubmissions
        .filter((s) => s.employeeId === currentLearner.id)
        .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt) || b.attemptNumber - a.attemptNumber),
    [dataset.practiceSubmissions, currentLearner.id]
  );

  const activeResult =
    latestSubmitted &&
    latestSubmitted.taskId === selectedTask?.id &&
    latestSubmitted.employeeId === currentLearner.id &&
    latestSubmitted.courseId === activeCourseId
      ? latestSubmitted
      : myTaskSubmissions[myTaskSubmissions.length - 1] ?? null;

  const firstAttempt = myTaskSubmissions[0] ?? null;
  const latestAttempt = myTaskSubmissions[myTaskSubmissions.length - 1] ?? null;
  const hasRetryComparison = myTaskSubmissions.length >= 2 && firstAttempt && latestAttempt;

  const analytics = useMemo(() => summarizePracticeLabAnalytics(dataset), [dataset]);

  const relatedCourse = useMemo(
    () => dataset.courses.find((c) => c.id === activeCourseId),
    [dataset.courses, activeCourseId]
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTask || !draftText.trim()) {
      showToast("프롬프트 또는 실습 결과물을 입력해 주세요.");
      return;
    }
    const res = submitPracticeAttempt(selectedTask.id, currentLearner.id, draftText, activeCourseId);
    if (res) {
      setLatestSubmitted(res);
    }
  };

  const loadStarterDraft = (quality: "initial" | "improved") => {
    if (!selectedTask) return;
    if (quality === "initial") {
      setDraftText(
        `${selectedTask.title} 관련해서 초안을 작성해 주세요. ${selectedTask.providedMaterial} 내용을 참고해 작성해 주세요.`
      );
    } else {
      setDraftText(selectedTask.referenceAnswer);
    }
  };

  const handleExportAdminExcel = () => {
    const empMap = new Map(dataset.employees.map((e) => [e.id, e]));
    const taskMap = new Map(dataset.practiceTasks.map((t) => [t.id, t]));
      const rows = dataset.practiceSubmissions.map((s) => ({
      제출ID: s.id,
      과제ID: s.taskId,
      과제명: taskMap.get(s.taskId)?.title ?? s.taskId,
      연계과정ID: s.courseId,
      수강구분: s.enrollmentStatusAtSubmit ?? "배정·수강중",
      사번: s.employeeId,
      부서: empMap.get(s.employeeId)?.department ?? "",
      시도차수: s.attemptNumber,
      제출일: s.submittedAt,
      총점: s.totalScore,
      실수태그: s.mistakeTags.join(", "),
      담당자검토완료: s.adminReviewed ? "완료" : "대기",
      역량근거승인: s.adminApprovedForCompetency ? "승인" : "미반영",
    }));
    downloadAsExcel(rows, `LearnOps_AI실습결과_${dataset.referenceDate}.xlsx`, "실습결과");
    showToast(`실습 제출 ${rows.length}건을 Excel로 다운로드했습니다.`);
  };

  const handleGeneratePracticeReport = () => {
    const rep = generateReportMarkdown("practice-lab", dataset);
    saveReport({
      type: "practice-lab",
      title: rep.title,
      periodLabel: rep.periodLabel,
      contentMarkdown: rep.markdown,
    });
    setActiveTab("reports");
  };

  // ──────────────────── LEARNER MODE (Strict Personal Scope) ────────────────────
  if (role === "learner") {
    return (
      <div className="space-y-4">
        <section className="bg-white border border-line rounded-lg p-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <FlaskConical className="w-5 h-5 text-coral-500" />
            <div>
              <h1 className="text-[15px] font-semibold text-ink-950">
                AI Practice Lab — {currentLearner.name}님 전용 실무 실습 공간
              </h1>
              <p className="text-[11.5px] text-ink-500 mt-0.5">
                로컬 규칙 기반 Rubric 평가 엔진(외부 LLM 미연동) · 본인 제출 및 재실습 기록만 안전하게 조회됩니다.
              </p>
            </div>
          </div>
          <div className="text-[11.5px] text-ink-700 bg-surface-subtle border border-line rounded-md px-3 py-1.5 tabular-nums">
            내 제출 기록 <strong>{myAllSubmissions.length}건</strong> · 평균{" "}
            <strong>
              {myAllSubmissions.length
                ? Math.round(
                    (myAllSubmissions.reduce((a, s) => a + s.totalScore, 0) / myAllSubmissions.length) * 10
                  ) / 10
                : 0}
              점
            </strong>
          </div>
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Task Selector */}
          <aside className="lg:col-span-4 bg-white border border-line rounded-lg p-4 space-y-3 h-fit">
            <div className="flex items-center justify-between">
              <h2 className="text-[13px] font-semibold text-ink-950">실습 과제 목록 ({filteredTasks.length}종)</h2>
            </div>
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value as PracticeCategory | "전체")}
              className="w-full text-[12px] border border-line rounded-md px-2.5 py-1.5 bg-white"
            >
              <option value="전체">전체 카테고리 (12개 분야)</option>
              {PRACTICE_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <div className="space-y-1.5 max-h-[560px] overflow-y-auto pr-1">
              {filteredTasks.map((t) => {
                const mine = dataset.practiceSubmissions.filter(
                  (s) => s.employeeId === currentLearner.id && s.taskId === t.id
                );
                const best = mine.length ? Math.max(...mine.map((m) => m.totalScore)) : null;
                const active = selectedTask?.id === t.id;
                const tCtx = resolvePracticeSubmissionContext(dataset, t.id, currentLearner.id);
                const hasEnrolledCourse = tCtx.enrolledLinkedCourses.length > 0;
                return (
                  <button
                    key={t.id}
                    onClick={() => {
                      setSelectedTaskId(t.id);
                      setSelectedCourseOverride("");
                      setShowReference(false);
                      setLatestSubmitted(null);
                    }}
                    className={`w-full text-left p-2.5 rounded-md border transition-colors ${
                      active
                        ? "bg-coral-50 border-coral-500"
                        : "bg-white border-line-subtle hover:bg-surface-subtle"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5 text-[10.5px]">
                      <span className="font-mono text-ink-500 truncate">{t.id} · {t.category}</span>
                      <div className="flex items-center gap-1 shrink-0">
                        {hasEnrolledCourse && (
                          <span className="px-1.5 py-0.5 rounded bg-teal-50 text-teal-800 border border-teal-200 text-[9.5px] font-medium">
                            배정과정({tCtx.courseId})
                          </span>
                        )}
                        <span className="px-1.5 py-0.5 rounded bg-surface-muted text-ink-700">{t.difficulty}</span>
                      </div>
                    </div>
                    <div className="text-[12.5px] font-semibold text-ink-950 mt-1 leading-snug">{t.title}</div>
                    <div className="flex items-center justify-between text-[10.5px] text-ink-500 mt-1">
                      <span>{t.estimatedMinutes}분 · {t.relatedCompetency}</span>
                      {best !== null && (
                        <span className="text-teal-700 font-semibold tabular-nums">최고 {best}점 ({mine.length}회)</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Task Workspace & Evaluation Feedback */}
          <div className="lg:col-span-8 space-y-4">
            {selectedTask && (
              <>
                <div className="bg-white border border-line rounded-lg p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2 pb-2.5 border-b border-line">
                    <div>
                      <div className="text-[11px] font-medium text-coral-600">
                        {selectedTask.id} · {selectedTask.category} · {selectedTask.difficulty} · 예상 {selectedTask.estimatedMinutes}분
                      </div>
                      <h2 className="text-[16px] font-semibold text-ink-950 mt-0.5">{selectedTask.title}</h2>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {submissionContext && submissionContext.linkedCourses.length > 0 && (
                        <div className="flex items-center gap-1.5">
                          <select
                            aria-label="참여 교육과정 선택"
                            value={activeCourseId}
                            onChange={(e) => {
                              setSelectedCourseOverride(e.target.value);
                              setLatestSubmitted(null);
                            }}
                            className="text-[11px] border border-line rounded px-2 py-1.5 bg-white text-ink-800 max-w-[240px]"
                          >
                            {submissionContext.linkedCourses.map((c) => {
                              const enrolled = submissionContext.enrolledLinkedCourses.some((ec) => ec.id === c.id);
                              return (
                                <option key={c.id} value={c.id}>
                                  {c.id} · {c.title.slice(0, 18)} {enrolled ? "(배정·수강중)" : "(미배정)"}
                                </option>
                              );
                            })}
                          </select>
                          <span
                            className={`px-2 py-1 rounded text-[10.5px] font-semibold border ${
                              submissionContext.enrollmentStatusAtSubmit === "배정·수강중"
                                ? "bg-teal-50 text-teal-800 border-teal-200"
                                : "bg-amber-50 text-amber-800 border-amber-200"
                            }`}
                          >
                            {submissionContext.enrollmentStatusAtSubmit}
                          </span>
                        </div>
                      )}
                      {relatedCourse && submissionContext?.enrollmentStatusAtSubmit === "자율실습(미배정)" && (
                        <button
                          onClick={() => enrollEmployee(currentLearner.id, relatedCourse.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-line text-[11px] font-medium text-ink-700 hover:bg-surface-muted"
                        >
                          <BookOpen className="w-3.5 h-3.5 text-coral-500" />
                          연계 과정 신청 ({relatedCourse.id})
                        </button>
                      )}
                    </div>
                  </div>
                  {submissionContext && (
                    <div className="text-[11px] bg-surface-subtle border border-line-subtle rounded px-3 py-2 text-ink-600 flex flex-wrap items-center justify-between gap-2">
                      <span>
                        제출 기록 귀속 과정: <strong className="text-ink-900">{activeCourseId} ({relatedCourse?.title ?? activeCourseId})</strong> ·{" "}
                        {submissionContext.enrollmentStatusAtSubmit === "배정·수강중"
                          ? "해당 교육과정의 정규 실습 성과에 반영됩니다."
                          : "미배정 상태이므로 '자율실습(미배정)'으로 분리 기록되며 정규 과정 참여율 분자에 혼용되지 않습니다."}
                      </span>
                      {myOtherCourseTaskSubmissions.length > 0 && (
                        <span className="text-ink-500">타 과정 제출 이력 {myOtherCourseTaskSubmissions.length}건 분리 보관 중</span>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[12px]">
                    <div className="bg-surface-subtle rounded-md p-3 border border-line-subtle">
                      <div className="font-semibold text-ink-900 mb-1">실습 목적 & 업무 상황</div>
                      <p className="text-ink-700 leading-relaxed">{selectedTask.purpose}</p>
                      <p className="text-ink-600 mt-1.5 leading-relaxed">{selectedTask.scenario}</p>
                    </div>
                    <div className="bg-surface-subtle rounded-md p-3 border border-line-subtle">
                      <div className="font-semibold text-ink-900 mb-1">제공 자료 & 필수 요구사항</div>
                      <div className="text-[11.5px] text-ink-700 bg-white border border-line-subtle rounded p-2 mb-2">
                        {selectedTask.providedMaterial}
                      </div>
                      <ul className="list-disc list-inside text-[11.5px] text-ink-700 space-y-0.5">
                        {selectedTask.requirements.map((r, i) => (
                          <li key={i}>{r}</li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {/* Rubric Table */}
                  <div>
                    <div className="text-[11.5px] font-semibold text-ink-800 mb-1.5">평가 기준 Rubric (총 100점)</div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-1.5 text-[10.5px]">
                      {selectedTask.rubric.map((r) => (
                        <div key={r.id} className="border border-line-subtle rounded p-2 bg-surface-subtle/50">
                          <div className="font-semibold text-ink-900 leading-tight">{r.label}</div>
                          <div className="text-coral-600 font-semibold tabular-nums mt-0.5">{r.maxPoints}점</div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Submission Form */}
                  <form onSubmit={handleSubmit} className="space-y-2.5 pt-2 border-t border-line-subtle">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-[12px] font-semibold text-ink-900">
                        프롬프트 / 실무 설계 결과물 입력 ({myTaskSubmissions.length > 0 ? `${myTaskSubmissions.length + 1}차 재실습` : "1차 최초 제출"})
                      </label>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => loadStarterDraft("initial")}
                          className="text-[11px] px-2 py-1 rounded border border-line text-ink-600 hover:bg-surface-muted"
                        >
                          미흡 초안 예시 채우기
                        </button>
                        <button
                          type="button"
                          onClick={() => loadStarterDraft("improved")}
                          className="text-[11px] px-2 py-1 rounded border border-teal-200 bg-teal-50 text-teal-800 hover:bg-teal-100"
                        >
                          구조화 개선안 예시 채우기
                        </button>
                      </div>
                    </div>
                    <textarea
                      rows={7}
                      value={draftText}
                      onChange={(e) => setDraftText(e.target.value)}
                      placeholder="[역할/목적], [배경], [입력 데이터], [출력 형식], [제약조건], [검증 기준], [보안]을 포함해 작성해 보세요."
                      className="w-full text-[12.5px] border border-line rounded-md p-3 focus:outline-none focus:border-coral-500"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] text-ink-500">
                        ※ 실제 외부 생성형 AI가 아닌 로컬 규칙 기반 Rubric 엔진으로 즉시 평가하며, 의미·사실 정확성은 담당자 검토 대상입니다.
                      </span>
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1.5 px-4 py-2 bg-coral-500 text-white rounded-md text-[12.5px] font-medium hover:bg-coral-600"
                      >
                        <Send className="w-3.5 h-3.5" />
                        {myTaskSubmissions.length > 0 ? "재실습 제출 및 비교 평가" : "제출 및 즉시 평가"}
                      </button>
                    </div>
                  </form>
                </div>

                {/* Evaluation Result & Feedback */}
                {activeResult && (
                  <div className="bg-white border border-line rounded-lg p-4 space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-line">
                      <div>
                        <div className="text-[11px] text-ink-500">
                          {activeResult.courseId} · {activeResult.attemptNumber}차 평가 결과 ({activeResult.submittedAt}) · {activeResult.enrollmentStatusAtSubmit ?? "배정·수강중"}
                        </div>
                        <div className="text-[22px] font-bold tabular-nums text-ink-950">
                          {activeResult.totalScore} <span className="text-[13px] font-normal text-ink-400">/ {activeResult.maxScore}점</span>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5 text-[11px]">
                        {activeResult.needsAdminReview && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-amber-50 border border-amber-200 text-amber-800 font-medium">
                            <ShieldAlert className="w-3.5 h-3.5" />의미·사실 항목 담당자 검토 필요
                          </span>
                        )}
                        {activeResult.flags.piiDetected && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-coral-50 border border-coral-300 text-coral-700 font-semibold">
                            <AlertTriangle className="w-3.5 h-3.5" />개인정보 노출 감지
                          </span>
                        )}
                        {activeResult.flags.contradictory && (
                          <span className="px-2.5 py-1 rounded bg-coral-50 border border-coral-300 text-coral-700 font-semibold">
                            상충 지시 감지
                          </span>
                        )}
                        {activeResult.flags.repetitive && (
                          <span className="px-2.5 py-1 rounded bg-coral-50 border border-coral-300 text-coral-700 font-semibold">
                            반복 입력 감점
                          </span>
                        )}
                      </div>
                    </div>

                    {/* First vs Retry Comparison */}
                    {hasRetryComparison && (
                      <div className="border border-teal-200 bg-teal-50/40 rounded-md p-3 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2 text-[12.5px]">
                          <RefreshCw className="w-4 h-4 text-teal-700" />
                          <span>
                            <strong>최초 제출({firstAttempt.totalScore}점)</strong> →{" "}
                            <strong>최신 재실습({latestAttempt.totalScore}점)</strong>
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded font-semibold tabular-nums text-[12px] ${
                              latestAttempt.totalScore - firstAttempt.totalScore > 0
                                ? "bg-teal-100 text-teal-800"
                                : "bg-amber-100 text-amber-900"
                            }`}
                          >
                            {latestAttempt.totalScore - firstAttempt.totalScore > 0 ? "+" : ""}
                            {latestAttempt.totalScore - firstAttempt.totalScore}점 변화
                          </span>
                        </div>
                        <span className="text-[11px] text-ink-600">총 {myTaskSubmissions.length}회 제출 이력 비교</span>
                      </div>
                    )}

                    {/* Rubric Breakdown */}
                    <div className="overflow-x-auto">
                      <table className="w-full text-[12px] text-left">
                        <thead className="bg-surface-subtle border-y border-line text-[11px] text-ink-500">
                          <tr>
                            <th className="py-2 px-3">평가 항목</th>
                            <th className="py-2 px-3 text-right">점수</th>
                            <th className="py-2 px-3">판정</th>
                            <th className="py-2 px-3">구체적 평가 근거</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line-subtle">
                          {activeResult.itemScores.map((it) => (
                            <tr key={it.rubricId}>
                              <td className="py-2 px-3 font-medium text-ink-900 whitespace-nowrap">
                                {it.label}
                                {it.needsAdminReview && (
                                  <span className="ml-1.5 text-[9.5px] px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                                    담당자 검토
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-3 text-right tabular-nums font-semibold">
                                {it.score} / {it.maxPoints}
                              </td>
                              <td className="py-2 px-3 whitespace-nowrap">
                                <span
                                  className={`px-2 py-0.5 rounded text-[10.5px] font-medium ${
                                    it.met ? "bg-teal-50 text-teal-700" : "bg-coral-50 text-coral-700"
                                  }`}
                                >
                                  {it.met ? "충족" : "보완 필요"}
                                </span>
                              </td>
                              <td className="py-2 px-3 text-ink-600 text-[11.5px]">{it.reason}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Tips & Reference Answer */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[12px]">
                      <div className="border border-coral-200 bg-coral-50/30 rounded-md p-3">
                        <div className="font-semibold text-coral-800 mb-1">구체적 개선 피드백</div>
                        <ul className="list-disc list-inside space-y-1 text-ink-700 text-[11.5px]">
                          {activeResult.improvementTips.length
                            ? activeResult.improvementTips.map((tip, i) => <li key={i}>{tip}</li>)
                            : ["모든 Rubric 기준을 고르게 충족했습니다. 재실습 없이 현업 적용을 시도해 보세요."]}
                        </ul>
                      </div>
                      <div className="border border-line-subtle bg-surface-subtle rounded-md p-3">
                        <div className="font-semibold text-ink-900 mb-1">학습 포인트</div>
                        <ul className="list-disc list-inside space-y-1 text-ink-700 text-[11.5px]">
                          {selectedTask.learningPoints.map((lp, i) => (
                            <li key={i}>{lp}</li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    <div>
                      <button
                        type="button"
                        onClick={() => setShowReference((v) => !v)}
                        className="inline-flex items-center gap-1.5 text-[12px] font-medium text-coral-600 hover:underline"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        {showReference ? "참고 답안(개선 예시) 숨기기" : "참고 답안(개선 예시) 확인하기"}
                      </button>
                      {showReference && (
                        <pre className="mt-2 text-[11.5px] bg-surface-subtle border border-line rounded-md p-3 whitespace-pre-wrap text-ink-800 leading-relaxed">
                          {selectedTask.referenceAnswer}
                        </pre>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ──────────────────── ADMIN MODE (Analytics, Rubric Weaknesses, Review & Competency Evidence) ────────────────────
  const reviewList = dataset.practiceSubmissions.slice(0, 40);
  const selectedReviewSub =
    reviewList.find((s) => s.id === reviewSubId) ?? reviewList[0];
  const empMap = new Map(dataset.employees.map((e) => [e.id, e]));
  const taskMap = new Map(dataset.practiceTasks.map((t) => [t.id, t]));

  return (
    <div className="space-y-5">
      <section className="bg-white border border-line rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <FlaskConical className="w-5 h-5 text-coral-500" />
            <div>
              <h1 className="text-[16px] font-semibold text-ink-950">
                AI Practice Lab — 실무 실습 운영 및 피드백 검토 (관리자 모드)
              </h1>
              <p className="text-[11.5px] text-ink-500 mt-0.5">
                로컬 규칙 기반 Rubric 평가(외부 LLM 미연동) · 실습 점수는 담당자 검토·승인 없이 직무 역량으로 자동 환산되지 않습니다.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={handleExportAdminExcel}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-line text-[12px] font-medium text-ink-700 hover:bg-surface-muted"
            >
              <Download className="w-3.5 h-3.5" />실습 결과 Excel
            </button>
            <button
              onClick={handleGeneratePracticeReport}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-ink-950 text-white text-[12px] font-medium hover:bg-ink-900"
            >
              <FileBarChart2 className="w-3.5 h-3.5" />실습 성과 보고서 생성
            </button>
          </div>
        </div>

        <div className="inline-flex border border-line rounded-md overflow-hidden bg-surface-subtle">
          {(
            [
              ["analytics", "실습 성과·취약점 분석"],
              ["review", `피드백 검토·역량 반영 승인 (대기 ${analytics.pendingAdminReviewCount}건)`],
              ["tasks", `실습 과제 라이브러리 (${dataset.practiceTasks.length}종)`],
            ] as const
          ).map(([id, lbl]) => (
            <button
              key={id}
              onClick={() => setAdminTab(id)}
              className={`px-3.5 py-1.5 text-[12px] font-medium ${
                adminTab === id ? "bg-ink-950 text-white" : "text-ink-700 hover:bg-white"
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </section>

      {adminTab === "analytics" && (
        <>
          <section className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <StatCard
              label="실습 참여율"
              value={`${analytics.participationRate}%`}
              sub={`참여 ${analytics.uniqueParticipants}명 · 배정 ${analytics.enrolledSubmissions}건 / 자율 ${analytics.selfDirectedSubmissions}건`}
              highlight
            />
            <StatCard label="최초 제출 평균" value={`${analytics.avgFirstScore}점`} sub="1차 제출 기준" />
            <StatCard label="재실습 평균 향상" value={`${analytics.avgImprovement > 0 ? "+" : ""}${analytics.avgImprovement}점`} sub={`재실습 평균 ${analytics.avgRetryScore}점`} />
            <StatCard label="재실습 미개선 사례" value={`${analytics.nonImprovingRetryCount}건`} sub="1:1 코칭·보충 검토 대상" danger={analytics.nonImprovingRetryCount > 0} />
            <StatCard label="담당자 검토 대기" value={`${analytics.pendingAdminReviewCount}건`} sub="의미·사실 항목 검수 필요" />
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white border border-line rounded-lg p-4">
              <h2 className="text-[13px] font-semibold text-ink-950">부서별 실습 참여율 (%) 및 평균 점수</h2>
              <p className="text-[11px] text-ink-500 mb-3">부서 임직원 대비 1회 이상 실습 제출 비율</p>
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={analytics.byDepartment}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EEF0F3" />
                  <XAxis dataKey="department" tick={{ fontSize: 10.5 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="participationRate" name="참여율(%)" fill="#1E293B" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="avgScore" name="평균 점수" fill="#E85D3F" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="bg-white border border-line rounded-lg p-4">
              <h2 className="text-[13px] font-semibold text-ink-950">평가 항목별 취약점 (평균 달성률 %)</h2>
              <p className="text-[11px] text-ink-500 mb-3">달성률이 낮은 항목을 우선적으로 강의안·실습 예제에 보강</p>
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={analytics.weakRubricItems} layout="vertical" margin={{ left: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EEF0F3" horizontal={false} />
                  <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11 }} />
                  <YAxis dataKey="label" type="category" width={120} tick={{ fontSize: 10.5 }} />
                  <Tooltip />
                  <Bar dataKey="avgPct" name="평균 달성률(%)" radius={[0, 4, 4, 0]}>
                    {analytics.weakRubricItems.map((w) => (
                      <Cell key={w.rubricId} fill={w.avgPct < 68 ? "#E85D3F" : "#0F766E"} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-5 bg-white border border-line rounded-lg p-4 space-y-2.5">
              <h2 className="text-[13px] font-semibold text-ink-950">반복 발생 실수 유형 Top 6</h2>
              {analytics.topMistakes.map((m) => (
                <div key={m.tag} className="space-y-1">
                  <div className="flex justify-between text-[12px]">
                    <span className="font-medium text-ink-800">{m.tag}</span>
                    <span className="tabular-nums text-coral-600 font-semibold">{m.count}건 ({m.sharePct}%)</span>
                  </div>
                  <div className="w-full h-2 bg-surface-muted rounded overflow-hidden">
                    <div className="h-full bg-coral-500" style={{ width: `${Math.min(100, m.sharePct * 2.5)}%` }} />
                  </div>
                </div>
              ))}
              <div className="pt-2 border-t border-line-subtle space-y-1">
                <div className="text-[12px] font-semibold text-ink-900">교육 콘텐츠 개선 제안</div>
                {analytics.contentImprovementSuggestions.map((s, i) => (
                  <p key={i} className="text-[11.5px] text-ink-600 leading-relaxed">• {s}</p>
                ))}
              </div>
            </div>

            <div className="lg:col-span-7 bg-white border border-line rounded-lg p-4 overflow-x-auto">
              <h2 className="text-[13px] font-semibold text-ink-950 mb-2">과정별 실습 참여율 및 평균 점수</h2>
              <table className="w-full text-[12px] text-left">
                <thead className="border-b border-line text-[11px] text-ink-500">
                  <tr>
                    <th className="py-2 px-2">교육과정</th>
                    <th className="py-2 px-2 text-right">참여/신청</th>
                    <th className="py-2 px-2 text-right">참여율</th>
                    <th className="py-2 px-2 text-right">평균 점수</th>
                    <th className="py-2 px-2 text-right">재실습 개선</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line-subtle">
                  {analytics.byCourse.slice(0, 15).map((c) => (
                    <tr key={c.courseId}>
                      <td className="py-2 px-2 font-medium text-ink-900">{c.courseId} · {c.title}</td>
                      <td className="py-2 px-2 text-right tabular-nums text-ink-600">
                        {c.participants}/{c.enrolled}명
                        {c.selfDirectedParticipants > 0 && (
                          <span className="text-[10px] text-amber-700 ml-1">(+자율 {c.selfDirectedParticipants})</span>
                        )}
                      </td>
                      <td className={`py-2 px-2 text-right tabular-nums font-semibold ${c.participationRate < 35 ? "text-coral-600" : "text-ink-800"}`}>
                        {c.participationRate}%
                      </td>
                      <td className="py-2 px-2 text-right tabular-nums">{c.avgScore}점</td>
                      <td className="py-2 px-2 text-right tabular-nums text-teal-700 font-medium">
                        {c.avgImprovement > 0 ? `+${c.avgImprovement}` : c.avgImprovement}점
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {adminTab === "review" && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 bg-white border border-line rounded-lg p-4 space-y-2 max-h-[580px] overflow-y-auto">
            <h2 className="text-[13px] font-semibold text-ink-950">최근 실습 제출 목록 (클릭하여 검토)</h2>
            {reviewList.map((s) => {
              const emp = empMap.get(s.employeeId);
              const task = taskMap.get(s.taskId);
              const active = selectedReviewSub?.id === s.id;
              return (
                <button
                  key={s.id}
                  onClick={() => {
                    setReviewSubId(s.id);
                    setAdminFeedbackText(s.adminFeedbackOverride ?? "");
                  }}
                  className={`w-full text-left p-2.5 rounded-md border text-[11.5px] ${
                    active ? "bg-coral-50 border-coral-400" : "bg-white border-line-subtle hover:bg-surface-subtle"
                  }`}
                >
                  <div className="flex justify-between">
                    <span className="font-semibold text-ink-900">
                      {emp?.name ?? s.employeeId} ({emp?.department}) · {s.courseId} · {s.attemptNumber}차
                    </span>
                    <span className="font-bold tabular-nums text-coral-600">{s.totalScore}점</span>
                  </div>
                  <div className="text-ink-600 truncate mt-0.5">{task?.title ?? s.taskId}</div>
                  <div className="flex flex-wrap gap-1.5 mt-1 text-[10px]">
                    <span className={`px-1.5 py-0.5 rounded ${s.adminReviewed ? "bg-teal-50 text-teal-700" : "bg-amber-50 text-amber-800"}`}>
                      {s.adminReviewed ? "검토 완료" : "검토 대기"}
                    </span>
                    {s.enrollmentStatusAtSubmit === "자율실습(미배정)" && (
                      <span className="px-1.5 py-0.5 rounded bg-surface-muted text-ink-700">자율실습(미배정)</span>
                    )}
                    {s.adminApprovedForCompetency && (
                      <span className="px-1.5 py-0.5 rounded bg-ink-950 text-white">역량 근거 반영됨</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="lg:col-span-7 bg-white border border-line rounded-lg p-4 space-y-3 h-fit">
            {selectedReviewSub ? (
              <>
                <div className="flex items-start justify-between pb-2.5 border-b border-line">
                  <div>
                    <div className="text-[11px] text-ink-500">{selectedReviewSub.id} · {selectedReviewSub.submittedAt}</div>
                    <h3 className="text-[14px] font-semibold text-ink-950">
                      {taskMap.get(selectedReviewSub.taskId)?.title}
                    </h3>
                    <div className="text-[11.5px] text-ink-600 mt-0.5">
                      제출자: {empMap.get(selectedReviewSub.employeeId)?.name} ({empMap.get(selectedReviewSub.employeeId)?.department}) · 연계 역량:{" "}
                      <strong>{taskMap.get(selectedReviewSub.taskId)?.relatedCompetency}</strong>
                    </div>
                  </div>
                  <span className="text-[18px] font-bold tabular-nums text-ink-950">{selectedReviewSub.totalScore}/100</span>
                </div>

                <div>
                  <div className="text-[11px] font-semibold text-ink-700 mb-1">교육생 제출 원문</div>
                  <pre className="text-[12px] bg-surface-subtle border border-line-subtle rounded p-3 whitespace-pre-wrap text-ink-800 max-h-48 overflow-y-auto">
                    {selectedReviewSub.submissionText}
                  </pre>
                </div>

                <div>
                  <label className="block text-[11.5px] font-semibold text-ink-800 mb-1">담당자 피드백 검토 및 수정</label>
                  <textarea
                    rows={3}
                    value={adminFeedbackText}
                    onChange={(e) => setAdminFeedbackText(e.target.value)}
                    placeholder="규칙 엔진이 판단하기 어려운 의미적 정확성·현업 적합성에 대한 코멘트를 입력하세요."
                    className="w-full text-[12px] border border-line rounded-md p-2.5"
                  />
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    onClick={() => reviewPracticeSubmission(selectedReviewSub.id, adminFeedbackText, false)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-line rounded-md text-[12px] font-medium text-ink-800 hover:bg-surface-muted"
                  >
                    <ClipboardCheck className="w-3.5 h-3.5" />피드백만 저장 (역량 미반영)
                  </button>
                  <button
                    onClick={() => reviewPracticeSubmission(selectedReviewSub.id, adminFeedbackText, true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-coral-500 text-white rounded-md text-[12px] font-medium hover:bg-coral-600"
                  >
                    <Award className="w-3.5 h-3.5" />검토 완료 + 역량 평가 근거로 승인 반영
                  </button>
                </div>
                <p className="text-[11px] text-ink-500">
                  ※ 승인 시에만 Skill Gap Intelligence의 해당 직원 최신 평가({taskMap.get(selectedReviewSub.taskId)?.relatedCompetency})에 근거 가중(30%)으로 반영됩니다.
                </p>
              </>
            ) : (
              <div className="text-[12px] text-ink-500 py-8 text-center">검토할 제출 기록이 없습니다.</div>
            )}
          </div>
        </section>
      )}

      {adminTab === "tasks" && (
        <section className="bg-white border border-line rounded-lg p-4 overflow-x-auto">
          <h2 className="text-[14px] font-semibold text-ink-950 mb-3">
            등록된 실무 실습 과제 ({dataset.practiceTasks.length}종 · 12개 카테고리)
          </h2>
          <table className="w-full text-[12px] text-left">
            <thead className="bg-surface-subtle border-y border-line text-[11px] text-ink-500">
              <tr>
                <th className="py-2 px-2">ID</th>
                <th className="py-2 px-2">과제명</th>
                <th className="py-2 px-2">카테고리</th>
                <th className="py-2 px-2">난이도</th>
                <th className="py-2 px-2">연계 역량</th>
                <th className="py-2 px-2 text-right">제출수</th>
                <th className="py-2 px-2 text-right">1차→최신</th>
                <th className="py-2 px-2 text-right">통과율(70+)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-subtle">
              {analytics.byTask.map((t) => {
                const task = taskMap.get(t.taskId);
                return (
                  <tr key={t.taskId}>
                    <td className="py-2 px-2 font-mono text-ink-500">{t.taskId}</td>
                    <td className="py-2 px-2 font-medium text-ink-900">{t.title}</td>
                    <td className="py-2 px-2 text-ink-600">{t.category}</td>
                    <td className="py-2 px-2">{t.difficulty}</td>
                    <td className="py-2 px-2 text-ink-700">
                      {task?.relatedCompetency}
                      <span className="ml-1 text-[10px] text-ink-400">({t.linkedCourseCount}과정)</span>
                    </td>
                    <td className="py-2 px-2 text-right tabular-nums">{t.attempts}건</td>
                    <td className="py-2 px-2 text-right tabular-nums">
                      {t.avgFirstScore} → <strong className="text-teal-700">{t.avgLatestScore}</strong>
                    </td>
                    <td className="py-2 px-2 text-right tabular-nums font-medium">{t.completionRate}%</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}

function StatCard({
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
