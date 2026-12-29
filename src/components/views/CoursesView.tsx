"use client";

import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  Calendar,
  Copy,
  Download,
  List,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useLearnOps } from "@/context/LearnOpsContext";
import { detectScheduleConflicts, formatCurrency } from "@/lib/analytics";
import { downloadAsCsv, downloadAsExcel } from "@/lib/data-validation";
import { getLinkedTasksForCourse } from "@/lib/practice-lab";
import { Course, CourseCategory, DeliveryMode, DifficultyLevel } from "@/lib/types";

const CATEGORIES: CourseCategory[] = [
  "신입사원 온보딩", "생성형 AI 활용", "AI 에이전트 실습", "데이터 분석/Excel",
  "리더십", "직무 역량 강화", "정보보안", "안전 및 윤리",
];

export function CoursesView() {
  const {
    dataset,
    role,
    currentLearner,
    selectedCourseIdForFocus,
    addCourse,
    updateCourse,
    deleteCourse,
    duplicateCourse,
    autoAssignTargets,
    enrollEmployee,
    cancelEnrollment,
    updateAttendance,
    batchCompleteCourseEnrollments,
    generateSimulatedCourseEvaluations,
    submitSurvey,
  } = useLearnOps();

  const [viewMode, setViewMode] = useState<"list" | "calendar">("list");
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState<string>("전체");
  const [showNewModal, setShowNewModal] = useState(false);
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);
  const [activeCourseId, setActiveCourseId] = useState<string | null>(selectedCourseIdForFocus);
  const [simGenPrePost, setSimGenPrePost] = useState(false);
  const [simGenSatisfaction, setSimGenSatisfaction] = useState(false);
  const [surveyModalCourseId, setSurveyModalCourseId] = useState<string | null>(null);
  const [surveyForm, setSurveyForm] = useState({ overall: 4, useful: 4, instructor: 4, recommend: 8, comment: "" });

  const [newCourse, setNewCourse] = useState({
    title: "",
    category: "생성형 AI 활용" as CourseCategory,
    deliveryMode: "오프라인" as DeliveryMode,
    difficulty: "입문" as DifficultyLevel,
    isMandatory: false,
    startDate: "2027-01-15",
    endDate: "2027-01-15",
    startTime: "14:00",
    endTime: "16:00",
    durationHours: 2,
    capacity: 30,
    location: "AI 트레이닝룸 401호",
    instructor: "역량개발팀 강사",
    budgetAllocated: 4000000,
    linkedPracticeTaskIds: [] as string[],
  });

  const conflicts = useMemo(
    () => detectScheduleConflicts(dataset.courses, dataset.enrollments),
    [dataset.courses, dataset.enrollments]
  );

  const filteredCourses = useMemo(() => {
    return dataset.courses.filter((c) => {
      if (catFilter !== "전체" && c.category !== catFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        if (!c.title.toLowerCase().includes(q) && !c.instructor.toLowerCase().includes(q) && !c.id.toLowerCase().includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [dataset.courses, catFilter, search]);

  const activeCourse = activeCourseId ? dataset.courses.find((c) => c.id === activeCourseId) : null;
  const empMap = useMemo(() => new Map(dataset.employees.map((e) => [e.id, e])), [dataset.employees]);

  const handleCreateCourse = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCourse.title.trim()) return;
    const id = `CRS-${String(dataset.courses.length + 1).padStart(3, "0")}`;
    const c: Course = {
      id,
      title: newCourse.title.trim(),
      category: newCourse.category,
      description: `${newCourse.title} (${newCourse.deliveryMode}, ${newCourse.difficulty})`,
      instructor: newCourse.instructor,
      deliveryMode: newCourse.deliveryMode,
      difficulty: newCourse.difficulty,
      isMandatory: newCourse.isMandatory,
      targetDepartments: [],
      targetRanks: [],
      startDate: newCourse.startDate,
      endDate: newCourse.endDate,
      startTime: newCourse.startTime,
      endTime: newCourse.endTime,
      deadlineDate: newCourse.endDate,
      durationHours: Number(newCourse.durationHours),
      capacity: Number(newCourse.capacity),
      location: newCourse.location,
      completionCriteria: { minAttendancePct: 80, minScore: 60, requiresSurvey: true },
      targetSkills: ["생성형AI기초"],
      linkedPracticeTaskIds: [...newCourse.linkedPracticeTaskIds],
      materials: [`${id}_강의안.pdf`],
      budgetAllocated: Number(newCourse.budgetAllocated),
      budgetActual: 0,
      status: "모집중",
    };
    addCourse(c);
    setShowNewModal(false);
    setNewCourse((p) => ({ ...p, title: "", linkedPracticeTaskIds: [] }));
  };

  const exportIncomplete = () => {
    const courseMap = new Map(dataset.courses.map((c) => [c.id, c]));
    const rows = dataset.enrollments
      .filter((e) => e.completionStatus === "미이수")
      .map((e) => ({
        사번: e.employeeId,
        성명: empMap.get(e.employeeId)?.name ?? "",
        부서: empMap.get(e.employeeId)?.department ?? "",
        과정ID: e.courseId,
        과정명: courseMap.get(e.courseId)?.title ?? "",
        필수여부: courseMap.get(e.courseId)?.isMandatory ? "필수" : "선택",
        마감일: courseMap.get(e.courseId)?.deadlineDate ?? "",
        출석률: e.attendanceRate,
        이수상태: e.completionStatus,
      }));
    downloadAsExcel(rows, "LearnOps_미이수자_목록.xlsx", "미이수자");
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="bg-white border border-line rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-4 h-4 text-ink-400 absolute left-2.5 top-2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="과정명·강사·ID 검색"
              className="w-full pl-8 pr-3 py-1.5 text-[12px] border border-line rounded-md bg-white"
            />
          </div>
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="text-[12px] border border-line rounded-md px-2.5 py-1.5 bg-white"
          >
            <option value="전체">전체 카테고리</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <div className="inline-flex border border-line rounded-md overflow-hidden">
            <button
              onClick={() => setViewMode("list")}
              className={`px-2.5 py-1.5 text-[12px] inline-flex items-center gap-1 ${viewMode === "list" ? "bg-ink-950 text-white" : "bg-white text-ink-700"}`}
            >
              <List className="w-3.5 h-3.5" />목록
            </button>
            <button
              onClick={() => setViewMode("calendar")}
              className={`px-2.5 py-1.5 text-[12px] inline-flex items-center gap-1 ${viewMode === "calendar" ? "bg-ink-950 text-white" : "bg-white text-ink-700"}`}
            >
              <Calendar className="w-3.5 h-3.5" />캘린더
            </button>
          </div>
        </div>

        {role === "admin" && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={exportIncomplete}
              className="inline-flex items-center gap-1.5 text-[12px] px-2.5 py-1.5 rounded-md border border-line text-ink-700 hover:bg-surface-muted"
            >
              <Download className="w-3.5 h-3.5" />미이수자 Excel
            </button>
            <button
              onClick={() => downloadAsCsv(dataset.courses as unknown as Record<string, unknown>[], "LearnOps_교육과정.csv")}
              className="inline-flex items-center gap-1.5 text-[12px] px-2.5 py-1.5 rounded-md border border-line text-ink-700 hover:bg-surface-muted"
            >
              <Download className="w-3.5 h-3.5" />과정 CSV
            </button>
            <button
              onClick={() => setShowNewModal(true)}
              className="inline-flex items-center gap-1.5 text-[12px] px-3 py-1.5 rounded-md bg-coral-500 text-white font-medium hover:bg-coral-600"
            >
              <Plus className="w-3.5 h-3.5" />신규 교육과정
            </button>
          </div>
        )}
      </div>

      {/* Admin Schedule Conflict Notice */}
      {role === "admin" && conflicts.length > 0 && (
        <div className="bg-coral-50 border border-coral-200 rounded-lg px-4 py-2.5 text-[12px] text-coral-700 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <strong>교육 일정 충돌 {conflicts.length}건 감지:</strong>{" "}
            {conflicts.map((cf) => `${cf.courseA.title} ↔ ${cf.courseB.title} (${cf.courseA.startDate} ${cf.courseA.startTime}~${cf.courseA.endTime}, 중복 신청 ${cf.sharedEmployeeIds.length}명)`).join(" / ")}
          </div>
        </div>
      )}

      {/* List or Calendar */}
      {viewMode === "calendar" ? (
        <div className="bg-white border border-line rounded-lg p-4 space-y-3">
          <h2 className="text-[14px] font-semibold text-ink-950">교육 일정 캘린더 요약 (월별)</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12", "2027-01"].map((m) => {
              const items = filteredCourses.filter((c) => c.startDate.startsWith(m));
              return (
                <div key={m} className="border border-line rounded-md p-3 bg-surface-subtle/50">
                  <div className="text-[12px] font-semibold text-ink-900 mb-2">{m} ({items.length}건)</div>
                  <div className="space-y-1.5">
                    {items.length === 0 ? (
                      <div className="text-[11px] text-ink-400">일정 없음</div>
                    ) : (
                      items.map((c) => (
                        <button
                          key={c.id}
                          onClick={() => setActiveCourseId(c.id)}
                          className="w-full text-left bg-white border border-line-subtle rounded px-2.5 py-1.5 hover:border-coral-300"
                        >
                          <div className="text-[11px] font-medium text-ink-900 truncate">{c.title}</div>
                          <div className="text-[10px] text-ink-500 mt-0.5">{c.startDate} · {c.startTime}~{c.endTime} · {c.deliveryMode}</div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="bg-white border border-line rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-surface-subtle border-b border-line text-[11px] font-semibold text-ink-500">
                  <th className="py-2.5 px-3">과정 / 카테고리</th>
                  <th className="py-2.5 px-3">일정 / 방식</th>
                  <th className="py-2.5 px-3">상태 / 구분</th>
                  <th className="py-2.5 px-3 text-right">신청 / 정원</th>
                  {role === "admin" ? (
                    <>
                      <th className="py-2.5 px-3 text-right">이수 / 미이수</th>
                      <th className="py-2.5 px-3 text-right">예산 집행</th>
                      <th className="py-2.5 px-3 text-right">관리</th>
                    </>
                  ) : (
                    <>
                      <th className="py-2.5 px-3">내 상태</th>
                      <th className="py-2.5 px-3 text-right">신청 / 설문</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-line-subtle text-[12px]">
                {filteredCourses.map((c) => {
                  const enrs = dataset.enrollments.filter((e) => e.courseId === c.id && e.status !== "취소");
                  const activeCnt = enrs.filter((e) => e.status !== "대기").length;
                  const waitCnt = enrs.filter((e) => e.status === "대기").length;
                  const compCnt = enrs.filter((e) => e.completionStatus === "이수").length;
                  const incCnt = enrs.filter((e) => e.completionStatus === "미이수").length;

                  const myEnr = dataset.enrollments.find(
                    (e) => e.employeeId === currentLearner.id && e.courseId === c.id && e.status !== "취소"
                  );
                  const mySurveyed = dataset.surveys.some(
                    (s) => s.employeeId === currentLearner.id && s.courseId === c.id
                  );

                  return (
                    <tr key={c.id} className="hover:bg-surface-subtle/60">
                      <td className="py-2.5 px-3">
                        <button
                          onClick={() => role === "admin" && setActiveCourseId(c.id)}
                          className={`text-left ${role === "admin" ? "hover:text-coral-600" : ""}`}
                        >
                          <div className="font-medium text-ink-950">{c.title}</div>
                          <div className="text-[11px] text-ink-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                            <span>{c.id} · {c.category} · {c.difficulty} · {c.durationHours}시간</span>
                            {getLinkedTasksForCourse(c, dataset.practiceTasks).length > 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-teal-50 text-teal-800 border border-teal-200 text-[10px]">
                                실습 {getLinkedTasksForCourse(c, dataset.practiceTasks).length}종 연결
                              </span>
                            )}
                          </div>
                        </button>
                      </td>
                      <td className="py-2.5 px-3 text-ink-700 whitespace-nowrap">
                        <div>{c.startDate}</div>
                        <div className="text-[11px] text-ink-400">{c.deliveryMode} · {c.startTime}~{c.endTime}</div>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-medium mr-1 ${c.isMandatory ? "bg-coral-50 text-coral-700 border border-coral-200" : "bg-surface-muted text-ink-600"}`}>
                          {c.isMandatory ? "필수" : "선택"}
                        </span>
                        <span className="inline-block px-1.5 py-0.5 rounded text-[10px] border border-line text-ink-700">
                          {c.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                        <span className={activeCnt > c.capacity ? "text-coral-600 font-semibold" : "text-ink-900"}>
                          {activeCnt} / {c.capacity}
                        </span>
                        {waitCnt > 0 && <div className="text-[10px] text-coral-600">대기 {waitCnt}명</div>}
                      </td>
                      {role === "admin" ? (
                        <>
                          <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                            <span className="text-teal-700">{compCnt}</span> / <span className={incCnt > 0 ? "text-coral-600 font-medium" : "text-ink-400"}>{incCnt}</span>
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                            <div className={c.budgetActual > c.budgetAllocated ? "text-coral-600 font-semibold" : "text-ink-900"}>
                              {formatCurrency(c.budgetActual)}
                            </div>
                            <div className="text-[10px] text-ink-400">/ {formatCurrency(c.budgetAllocated)}</div>
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button title="수강생·출결 관리" onClick={() => setActiveCourseId(c.id)} className="p-1.5 rounded hover:bg-surface-muted text-ink-600">
                                <Users className="w-3.5 h-3.5" />
                              </button>
                              <button title="과정 수정" onClick={() => setEditingCourse(c)} className="p-1.5 rounded hover:bg-surface-muted text-ink-600">
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button title="대상자 자동 배정" onClick={() => autoAssignTargets(c.id)} className="p-1.5 rounded hover:bg-surface-muted text-ink-600">
                                <UserPlus className="w-3.5 h-3.5" />
                              </button>
                              <button title="과정 복제" onClick={() => duplicateCourse(c.id)} className="p-1.5 rounded hover:bg-surface-muted text-ink-600">
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                              <button title="삭제" onClick={() => deleteCourse(c.id)} className="p-1.5 rounded hover:bg-coral-50 text-ink-400 hover:text-coral-600">
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            {myEnr ? (
                              <span className={`px-2 py-0.5 rounded text-[11px] font-medium ${myEnr.completionStatus === "이수" ? "bg-teal-50 text-teal-700" : myEnr.completionStatus === "미이수" ? "bg-coral-50 text-coral-700" : "bg-surface-muted text-ink-700"}`}>
                                {myEnr.status === "대기" ? "대기" : myEnr.completionStatus}
                              </span>
                            ) : (
                              <span className="text-ink-400 text-[11px]">미신청</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex gap-1.5">
                              {!myEnr && c.status !== "종료" && (
                                <button onClick={() => enrollEmployee(currentLearner.id, c.id)} className="px-2.5 py-1 rounded bg-coral-500 text-white text-[11px] font-medium hover:bg-coral-600">
                                  신청
                                </button>
                              )}
                              {myEnr && c.status !== "종료" && myEnr.completionStatus !== "이수" && (
                                <button onClick={() => cancelEnrollment(currentLearner.id, c.id)} className="px-2.5 py-1 rounded border border-line text-ink-700 text-[11px] hover:bg-surface-muted">
                                  취소
                                </button>
                              )}
                              {myEnr && myEnr.status === "참석" && !mySurveyed && (
                                <button onClick={() => setSurveyModalCourseId(c.id)} className="px-2.5 py-1 rounded border border-coral-300 bg-coral-50 text-coral-700 text-[11px] font-medium">
                                  설문 참여
                                </button>
                              )}
                              {mySurveyed && <span className="text-[11px] text-teal-700 py-1">설문 완료</span>}
                            </div>
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Admin Attendance Drawer */}
      {role === "admin" && activeCourse && (
        <div className="fixed inset-0 z-50 flex justify-end bg-ink-950/30">
          <div className="w-full max-w-2xl bg-white h-full border-l border-line flex flex-col">
            <div className="px-5 py-4 border-b border-line flex items-start justify-between">
              <div>
                <div className="text-[11px] text-coral-600 font-medium">{activeCourse.id} · 출결 및 이수 관리</div>
                <h3 className="text-[15px] font-semibold text-ink-950 mt-0.5">{activeCourse.title}</h3>
                <p className="text-[11px] text-ink-500 mt-0.5">
                  수료 기준: 출석 {activeCourse.completionCriteria.minAttendancePct}%↑ · 점수 {activeCourse.completionCriteria.minScore}점↑
                  {activeCourse.completionCriteria.requiresSurvey ? " · 설문 필수" : ""}
                </p>
              </div>
              <button onClick={() => setActiveCourseId(null)} className="p-1.5 rounded hover:bg-surface-muted">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="px-5 py-3 border-b border-line bg-surface-subtle/60 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-[11.5px] text-ink-700">
                  현재 상태: <strong>{activeCourse.status}</strong> · 종료일 {activeCourse.endDate} · 연계 실습{" "}
                  <strong>{getLinkedTasksForCourse(activeCourse, dataset.practiceTasks).length}종</strong>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => batchCompleteCourseEnrollments(activeCourse.id, { markEnded: false })}
                    className="px-2.5 py-1 rounded border border-ink-950 text-ink-950 text-[11px] font-medium hover:bg-white"
                  >
                    전체 출석·이수 처리
                  </button>
                  <button
                    type="button"
                    onClick={() => batchCompleteCourseEnrollments(activeCourse.id, { markEnded: true })}
                    className="px-2.5 py-1 rounded bg-ink-950 text-white text-[11px] font-medium hover:bg-ink-900"
                  >
                    이수 처리 및 과정 종료
                  </button>
                </div>
              </div>

              {/* Explicit opt-in simulated evaluation generator (strictly separated from batch completion!) */}
              <div className="border border-amber-200 bg-amber-50/70 rounded-md p-2.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <span className="text-[11px] font-semibold text-amber-900">
                    데모용 모의 평가 생성 (명시적 선택 시에만 실행 · isSimulated: true)
                  </span>
                  <span className="text-[10px] text-amber-800">
                    기존 직접 입력·업로드 평가는 덮어쓰지 않고 보존됩니다.
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-amber-950">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={simGenPrePost}
                        onChange={(e) => setSimGenPrePost(e.target.checked)}
                      />
                      사전·사후 평가 모의 생성 (기준 54→76점)
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={simGenSatisfaction}
                        onChange={(e) => setSimGenSatisfaction(e.target.checked)}
                      />
                      만족도 설문 모의 생성
                    </label>
                  </div>
                  <button
                    type="button"
                    disabled={!simGenPrePost && !simGenSatisfaction}
                    onClick={() => {
                      generateSimulatedCourseEvaluations(activeCourse.id, {
                        generatePrePost: simGenPrePost,
                        generateSatisfaction: simGenSatisfaction,
                        defaultPreScore: 54,
                        defaultPostScore: 76,
                      });
                      setSimGenPrePost(false);
                      setSimGenSatisfaction(false);
                    }}
                    className="px-2.5 py-1 rounded bg-coral-500 text-white text-[11px] font-medium hover:bg-coral-600 disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    선택한 모의 평가 생성
                  </button>
                </div>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-4">
              <table className="w-full text-[12px] border-collapse">
                <thead>
                  <tr className="border-b border-line text-left text-[11px] text-ink-500">
                    <th className="py-2">임직원</th>
                    <th className="py-2">출석률(%)</th>
                    <th className="py-2">점수</th>
                    <th className="py-2">이수 상태</th>
                    <th className="py-2 text-right">처리</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line-subtle">
                  {dataset.enrollments
                    .filter((e) => e.courseId === activeCourse.id && e.status !== "취소")
                    .slice(0, 60)
                    .map((enr) => {
                      const emp = empMap.get(enr.employeeId);
                      const empPP = dataset.prePostAssessments.find(
                        (p) => p.employeeId === enr.employeeId && p.courseId === activeCourse.id
                      );
                      const ppSourceLabel = empPP
                        ? empPP.dataSource ?? (empPP.isSimulated ? "시드(가상)" : "직접입력")
                        : null;
                      return (
                        <tr key={enr.id}>
                          <td className="py-2">
                            <div className="font-medium text-ink-900">{emp?.name ?? enr.employeeId}</div>
                            <div className="text-[10px] text-ink-400 flex items-center gap-1.5">
                              <span>{emp?.department} · {enr.employeeId}</span>
                              {ppSourceLabel && (
                                <span
                                  className={`px-1 py-0.5 rounded text-[9.5px] font-medium ${
                                    ppSourceLabel === "자동모의생성"
                                      ? "bg-amber-50 text-amber-800 border border-amber-200"
                                      : ppSourceLabel === "직접입력" || ppSourceLabel === "업로드"
                                      ? "bg-teal-50 text-teal-800 border border-teal-200"
                                      : "bg-surface-muted text-ink-600"
                                  }`}
                                >
                                  평가:{ppSourceLabel}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-2 tabular-nums">{enr.attendanceRate}%</td>
                          <td className="py-2 tabular-nums">{enr.score ?? "-"}</td>
                          <td className="py-2">
                            <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${enr.completionStatus === "이수" ? "bg-teal-50 text-teal-700" : "bg-coral-50 text-coral-700"}`}>
                              {enr.completionStatus}
                            </span>
                          </td>
                          <td className="py-2 text-right whitespace-nowrap space-x-1">
                            <button
                              onClick={() => updateAttendance(enr.id, 100, 90)}
                              className="px-2 py-1 rounded border border-line text-[10px] hover:bg-surface-muted"
                            >
                              출석·이수
                            </button>
                            <button
                              onClick={() => updateAttendance(enr.id, 0, null)}
                              className="px-2 py-1 rounded border border-line text-[10px] text-coral-600 hover:bg-coral-50"
                            >
                              노쇼
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* New Course Modal */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950/30 p-4">
          <form onSubmit={handleCreateCourse} className="bg-white border border-line rounded-lg w-full max-w-lg p-5 space-y-3">
            <div className="flex justify-between items-center pb-2 border-b border-line">
              <h3 className="text-[15px] font-semibold">신규 교육과정 등록</h3>
              <button type="button" onClick={() => setShowNewModal(false)}><X className="w-4 h-4 text-ink-500" /></button>
            </div>
            <div>
              <label className="block text-[11px] text-ink-500 mb-1">과정명 *</label>
              <input required value={newCourse.title} onChange={(e) => setNewCourse((p) => ({ ...p, title: e.target.value }))} className="w-full text-[13px] border border-line rounded-md px-3 py-1.5" placeholder="예: AI 업무 자동화 실습 입문" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-ink-500 mb-1">카테고리</label>
                <select value={newCourse.category} onChange={(e) => setNewCourse((p) => ({ ...p, category: e.target.value as CourseCategory }))} className="w-full text-[12px] border border-line rounded-md px-2 py-1.5">
                  {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-ink-500 mb-1">교육 방식</label>
                <select value={newCourse.deliveryMode} onChange={(e) => setNewCourse((p) => ({ ...p, deliveryMode: e.target.value as DeliveryMode }))} className="w-full text-[12px] border border-line rounded-md px-2 py-1.5">
                  <option>오프라인</option><option>온라인 실시간</option><option>이러닝</option><option>블렌디드</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-ink-500 mb-1">시작일</label>
                <input type="date" value={newCourse.startDate} onChange={(e) => setNewCourse((p) => ({ ...p, startDate: e.target.value, endDate: e.target.value }))} className="w-full text-[12px] border border-line rounded-md px-2 py-1.5" />
              </div>
              <div>
                <label className="block text-[11px] text-ink-500 mb-1">정원 (명)</label>
                <input type="number" min={1} value={newCourse.capacity} onChange={(e) => setNewCourse((p) => ({ ...p, capacity: Number(e.target.value) }))} className="w-full text-[12px] border border-line rounded-md px-2 py-1.5" />
              </div>
              <div>
                <label className="block text-[11px] text-ink-500 mb-1">교육 시간</label>
                <input type="number" min={1} step={0.5} value={newCourse.durationHours} onChange={(e) => setNewCourse((p) => ({ ...p, durationHours: Number(e.target.value) }))} className="w-full text-[12px] border border-line rounded-md px-2 py-1.5" />
              </div>
              <div>
                <label className="block text-[11px] text-ink-500 mb-1">배정 예산 (원)</label>
                <input type="number" min={0} step={100000} value={newCourse.budgetAllocated} onChange={(e) => setNewCourse((p) => ({ ...p, budgetAllocated: Number(e.target.value) }))} className="w-full text-[12px] border border-line rounded-md px-2 py-1.5" />
              </div>
            </div>
            <label className="inline-flex items-center gap-2 text-[12px] text-ink-700">
              <input type="checkbox" checked={newCourse.isMandatory} onChange={(e) => setNewCourse((p) => ({ ...p, isMandatory: e.target.checked }))} />
              필수 교육과정으로 지정
            </label>
            <div className="border border-line rounded-md p-2.5 space-y-1.5">
              <div className="text-[11px] font-semibold text-ink-700">
                연계 AI Practice Lab 실습 과제 선택 ({newCourse.linkedPracticeTaskIds.length}종)
              </div>
              <div className="max-h-28 overflow-y-auto grid grid-cols-1 gap-1">
                {dataset.practiceTasks.map((t) => {
                  const checked = newCourse.linkedPracticeTaskIds.includes(t.id);
                  return (
                    <label key={t.id} className="flex items-center gap-2 text-[11px] text-ink-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setNewCourse((p) => ({
                            ...p,
                            linkedPracticeTaskIds: checked
                              ? p.linkedPracticeTaskIds.filter((id) => id !== t.id)
                              : [...p.linkedPracticeTaskIds, t.id],
                          }))
                        }
                      />
                      <span className="truncate">{t.id} · {t.title} ({t.relatedCompetency})</span>
                    </label>
                  );
                })}
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-line">
              <button type="button" onClick={() => setShowNewModal(false)} className="px-3 py-1.5 text-[12px] border border-line rounded-md">취소</button>
              <button type="submit" className="px-4 py-1.5 text-[12px] bg-coral-500 text-white rounded-md font-medium hover:bg-coral-600">등록하기</button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Course Modal */}
      {editingCourse && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950/30 p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateCourse(editingCourse);
              setEditingCourse(null);
            }}
            className="bg-white border border-line rounded-lg w-full max-w-lg p-5 space-y-3"
          >
            <div className="flex justify-between items-center pb-2 border-b border-line">
              <h3 className="text-[15px] font-semibold">교육과정 수정 ({editingCourse.id})</h3>
              <button type="button" onClick={() => setEditingCourse(null)}><X className="w-4 h-4 text-ink-500" /></button>
            </div>
            <div>
              <label className="block text-[11px] text-ink-500 mb-1">과정명</label>
              <input required value={editingCourse.title} onChange={(e) => setEditingCourse((p) => p ? { ...p, title: e.target.value } : p)} className="w-full text-[13px] border border-line rounded-md px-3 py-1.5" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-ink-500 mb-1">상태</label>
                <select value={editingCourse.status} onChange={(e) => setEditingCourse((p) => p ? { ...p, status: e.target.value as Course["status"] } : p)} className="w-full text-[12px] border border-line rounded-md px-2 py-1.5">
                  <option>모집중</option><option>진행중</option><option>종료</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-ink-500 mb-1">이수 마감일</label>
                <input type="date" value={editingCourse.deadlineDate} onChange={(e) => setEditingCourse((p) => p ? { ...p, deadlineDate: e.target.value } : p)} className="w-full text-[12px] border border-line rounded-md px-2 py-1.5" />
              </div>
              <div>
                <label className="block text-[11px] text-ink-500 mb-1">정원 (명)</label>
                <input type="number" min={1} value={editingCourse.capacity} onChange={(e) => setEditingCourse((p) => p ? { ...p, capacity: Number(e.target.value) } : p)} className="w-full text-[12px] border border-line rounded-md px-2 py-1.5" />
              </div>
              <div>
                <label className="block text-[11px] text-ink-500 mb-1">배정 예산 (원)</label>
                <input type="number" min={0} step={100000} value={editingCourse.budgetAllocated} onChange={(e) => setEditingCourse((p) => p ? { ...p, budgetAllocated: Number(e.target.value) } : p)} className="w-full text-[12px] border border-line rounded-md px-2 py-1.5" />
              </div>
            </div>
            <div className="border border-line rounded-md p-2.5 space-y-1.5">
              <div className="text-[11px] font-semibold text-ink-700">
                연계 실습 과제 ({(editingCourse.linkedPracticeTaskIds ?? []).length}종)
              </div>
              <div className="max-h-28 overflow-y-auto grid grid-cols-1 gap-1">
                {dataset.practiceTasks.map((t) => {
                  const curIds = editingCourse.linkedPracticeTaskIds ?? [];
                  const checked = curIds.includes(t.id) || t.relatedCourseId === editingCourse.id;
                  return (
                    <label key={t.id} className="flex items-center gap-2 text-[11px] text-ink-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={t.relatedCourseId === editingCourse.id}
                        onChange={() =>
                          setEditingCourse((p) => {
                            if (!p) return p;
                            const ids = p.linkedPracticeTaskIds ?? [];
                            return {
                              ...p,
                              linkedPracticeTaskIds: ids.includes(t.id)
                                ? ids.filter((id) => id !== t.id)
                                : [...ids, t.id],
                            };
                          })
                        }
                      />
                      <span className="truncate">{t.id} · {t.title}</span>
                    </label>
                  );
                })}
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-line">
              <button type="button" onClick={() => setEditingCourse(null)} className="px-3 py-1.5 text-[12px] border border-line rounded-md">취소</button>
              <button type="submit" className="px-4 py-1.5 text-[12px] bg-coral-500 text-white rounded-md font-medium hover:bg-coral-600">수정 저장</button>
            </div>
          </form>
        </div>
      )}

      {/* Learner Survey Modal */}
      {surveyModalCourseId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950/30 p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitSurvey({
                courseId: surveyModalCourseId,
                employeeId: currentLearner.id,
                department: currentLearner.department,
                submittedDate: dataset.referenceDate,
                overallScore: surveyForm.overall,
                usefulnessScore: surveyForm.useful,
                instructorScore: surveyForm.instructor,
                recommendScore: surveyForm.recommend,
                comment: surveyForm.comment || "실습 구성이 유익했습니다.",
              });
              setSurveyModalCourseId(null);
            }}
            className="bg-white border border-line rounded-lg w-full max-w-md p-5 space-y-3"
          >
            <div className="flex justify-between items-center pb-2 border-b border-line">
              <h3 className="text-[14px] font-semibold">교육 만족도 설문 참여</h3>
              <button type="button" onClick={() => setSurveyModalCourseId(null)}><X className="w-4 h-4 text-ink-500" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-[12px]">
              <label>전반 만족도 (1~5)<input type="number" min={1} max={5} value={surveyForm.overall} onChange={(e) => setSurveyForm((p) => ({ ...p, overall: Number(e.target.value) }))} className="mt-1 w-full border border-line rounded px-2 py-1" /></label>
              <label>실무 활용성 (1~5)<input type="number" min={1} max={5} value={surveyForm.useful} onChange={(e) => setSurveyForm((p) => ({ ...p, useful: Number(e.target.value) }))} className="mt-1 w-full border border-line rounded px-2 py-1" /></label>
              <label>강사 전달력 (1~5)<input type="number" min={1} max={5} value={surveyForm.instructor} onChange={(e) => setSurveyForm((p) => ({ ...p, instructor: Number(e.target.value) }))} className="mt-1 w-full border border-line rounded px-2 py-1" /></label>
              <label>추천 의향 (1~10)<input type="number" min={1} max={10} value={surveyForm.recommend} onChange={(e) => setSurveyForm((p) => ({ ...p, recommend: Number(e.target.value) }))} className="mt-1 w-full border border-line rounded px-2 py-1" /></label>
            </div>
            <div>
              <label className="text-[12px]">주관식 의견</label>
              <textarea value={surveyForm.comment} onChange={(e) => setSurveyForm((p) => ({ ...p, comment: e.target.value }))} rows={3} placeholder="난이도, 실습 비중, 교육 시간 등 의견을 자유롭게 작성해 주세요." className="mt-1 w-full text-[12px] border border-line rounded-md p-2" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setSurveyModalCourseId(null)} className="px-3 py-1.5 text-[12px] border border-line rounded-md">취소</button>
              <button type="submit" className="px-4 py-1.5 text-[12px] bg-coral-500 text-white rounded-md font-medium">제출</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
