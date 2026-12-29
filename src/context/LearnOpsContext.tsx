"use client";

import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import seedData from "@/data/seed-dataset.json";
import { computeCompletionStatus, daysBetween, DEFAULT_FILTERS } from "@/lib/analytics";
import {
  ApprovedReminderBatchResult,
  buildApprovedReminderDispatch,
  DraftOverride,
  evaluateWorkflowRun,
  retryAutomationFailedStep,
  reverifyAndApproveMandatoryBatch,
} from "@/lib/automation-engine";
import { CourseBuilderInput } from "@/lib/course-builder";
import { applyValidRows, UploadTableType } from "@/lib/data-validation";
import { buildPracticeSubmissionRecord } from "@/lib/practice-lab";
import {
  AppTab,
  AutomationLog,
  CompetencyName,
  Course,
  Department,
  Employee,
  Enrollment,
  FilterState,
  FollowupSurvey,
  FollowupTargetAssignment,
  LearnOpsDataset,
  PracticeSubmission,
  PrePostAssessment,
  Rank,
  ReminderDeliveryStyle,
  SavedReport,
  SkillGapAssignmentLog,
  SkillGapWeights,
  SurveyResponse,
  UserRole,
} from "@/lib/types";

const STORAGE_KEY = "learnops_ai_dataset_v2_0";

interface LearnOpsContextValue {
  dataset: LearnOpsDataset;
  hydrated: boolean;
  role: UserRole;
  setRole: (role: UserRole) => void;
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  selectedCourseIdForFocus: string | null;
  setSelectedCourseIdForFocus: (id: string | null) => void;
  builderPreset: CourseBuilderInput | null;
  setBuilderPreset: (preset: CourseBuilderInput | null) => void;
  learnerId: string;
  setLearnerId: (id: string) => void;
  currentLearner: Employee;
  filters: FilterState;
  setFilters: React.Dispatch<React.SetStateAction<FilterState>>;
  resetFilters: () => void;
  toast: string | null;
  showToast: (msg: string) => void;
  storageStatus: { ok: boolean; approxBytes: number; lastError: string | null };
  dismissStorageError: () => void;
  // v1.0 Mutations (100% preserved)
  addCourse: (course: Course) => void;
  updateCourse: (course: Course) => void;
  deleteCourse: (courseId: string) => void;
  duplicateCourse: (courseId: string) => void;
  autoAssignTargets: (courseId: string) => number;
  enrollEmployee: (employeeId: string, courseId: string) => { ok: boolean; msg: string };
  cancelEnrollment: (employeeId: string, courseId: string) => void;
  updateAttendance: (enrollmentId: string, attendanceRate: number, score: number | null) => void;
  submitSurvey: (survey: Omit<SurveyResponse, "id">) => void;
  toggleWorkflow: (workflowId: string) => void;
  updateWorkflowRule: (
    workflowId: string,
    scheduleRule: string,
    requiresApproval: boolean,
    reminderWindowDays?: number
  ) => void;
  runWorkflowTest: (
    workflowId: string,
    targetCourseId?: string,
    notificationMode?: ReminderDeliveryStyle
  ) => AutomationLog;
  approveAutomationLog: (logId: string, decision: "approve" | "reject") => { ok: boolean; msg: string };
  retryFailedLogStep: (logId: string) => { ok: boolean; msg: string };
  recordApprovedAgentEmail: (
    allCandidatePairKeys: string[],
    deliveryStyle: ReminderDeliveryStyle,
    editedDrafts: Record<string, DraftOverride>
  ) => ApprovedReminderBatchResult;
  saveReport: (report: Omit<SavedReport, "id" | "createdAt">) => SavedReport;
  updateSavedReport: (id: string, contentMarkdown: string) => void;
  importValidRows: (table: UploadTableType, validRows: Record<string, unknown>[]) => number;
  resetAllData: () => void;
  // v2.0 Integrated Workflow Mutations
  setDemoReferenceDate: (dateStr: string) => void;
  updateSkillGapWeights: (weights: SkillGapWeights) => void;
  updateCompetencyTarget: (
    department: Department,
    rank: Rank,
    competency: CompetencyName,
    targetScore: number
  ) => void;
  approveSkillGapAssignment: (
    department: Department | "전체",
    competency: CompetencyName,
    courseId: string,
    targetEmployeeIds: string[]
  ) => { ok: boolean; addedCount: number; msg: string };
  submitPracticeAttempt: (
    taskId: string,
    employeeId: string,
    submissionText: string,
    selectedCourseId?: string
  ) => PracticeSubmission | null;
  reviewPracticeSubmission: (
    submissionId: string,
    adminFeedbackOverride: string,
    approveForCompetency: boolean
  ) => { ok: boolean; msg: string };
  recordPrePostAssessment: (
    assessment: Omit<PrePostAssessment, "id">
  ) => { ok: boolean; msg: string };
  batchCompleteCourseEnrollments: (
    courseId: string,
    options?: { markEnded?: boolean }
  ) => { ok: boolean; count: number; msg: string };
  generateSimulatedCourseEvaluations: (
    courseId: string,
    options: {
      generatePrePost: boolean;
      generateSatisfaction: boolean;
      defaultPreScore?: number;
      defaultPostScore?: number;
    }
  ) => { ok: boolean; prePostAdded: number; surveysAdded: number; preservedCount: number; msg: string };
  createFollowupTargetsForCourse: (
    courseId: string,
    checkpointDays: 7 | 30 | 90
  ) => { ok: boolean; assignment?: FollowupTargetAssignment; msg: string };
  recordFollowupSurvey: (
    survey: Omit<FollowupSurvey, "id">
  ) => { ok: boolean; msg: string };
}

const LearnOpsContext = createContext<LearnOpsContextValue | null>(null);

function cloneSeed(): LearnOpsDataset {
  return JSON.parse(JSON.stringify(seedData)) as LearnOpsDataset;
}

export function LearnOpsProvider({ children }: { children: React.ReactNode }) {
  const [dataset, setDataset] = useState<LearnOpsDataset>(cloneSeed);
  const [hydrated, setHydrated] = useState(false);
  const [role, setRoleState] = useState<UserRole>("admin");
  const [activeTab, setActiveTab] = useState<AppTab>("overview");
  const [selectedCourseIdForFocus, setSelectedCourseIdForFocus] = useState<string | null>(null);
  const [builderPreset, setBuilderPreset] = useState<CourseBuilderInput | null>(null);

  const defaultLearnerId = useMemo(() => {
    const hr = (seedData as unknown as LearnOpsDataset).employees.find(
      (e) => e.department === "인사" && e.isActive !== false
    );
    const nh = (seedData as unknown as LearnOpsDataset).employees.find((e) => e.isNewHire);
    return hr?.id ?? nh?.id ?? (seedData as unknown as LearnOpsDataset).employees[0].id;
  }, []);
  const [learnerId, setLearnerId] = useState<string>(defaultLearnerId);
  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [toast, setToast] = useState<string | null>(null);
  const [storageStatus, setStorageStatus] = useState<{
    ok: boolean;
    approxBytes: number;
    lastError: string | null;
  }>({ ok: true, approxBytes: 0, lastError: null });

  const dismissStorageError = () => {
    setStorageStatus((prev) => ({ ...prev, lastError: null }));
  };

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as LearnOpsDataset;
        if (
          parsed &&
          Array.isArray(parsed.employees) &&
          Array.isArray(parsed.courses) &&
          Array.isArray(parsed.competencyTargets) &&
          Array.isArray(parsed.practiceTasks)
        ) {
          setDataset(parsed);
        }
      }
    } catch {
      // Fallback to seed silently
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    let serialized = "";
    try {
      serialized = JSON.stringify(dataset);
      const approxBytes = new Blob([serialized]).size;
      window.localStorage.setItem(STORAGE_KEY, serialized);
      setStorageStatus({ ok: true, approxBytes, lastError: null });
    } catch (err) {
      const approxBytes = serialized ? new Blob([serialized]).size : 0;
      const isQuota =
        err instanceof DOMException &&
        (err.name === "QuotaExceededError" || err.name === "NS_ERROR_DOM_QUOTA_REACHED");
      const msg = isQuota
        ? `브라우저 로컬 저장 용량(약 5MB)을 초과하여 최신 변경사항(약 ${(approxBytes / (1024 * 1024)).toFixed(2)}MB)이 영구 저장되지 않았습니다. 현재 세션 분석은 유지되나 새로고침 전 Excel로 백업하거나 데이터를 초기화해 주세요.`
        : "브라우저 로컬 저장소 저장에 실패했습니다. 현재 세션 분석은 유지되나 새로고침 시 변경사항이 유실될 수 있습니다.";
      setStorageStatus({ ok: false, approxBytes, lastError: msg });
      setToast(msg);
    }
  }, [dataset, hydrated]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3800);
  };

  const setRole = (nextRole: UserRole) => {
    setRoleState(nextRole);
    if (nextRole === "learner") {
      if (activeTab !== "practice-lab" && activeTab !== "courses" && activeTab !== "assistant") {
        setActiveTab("recommendations");
      }
      showToast("임직원/교육생 데모 모드로 전환했습니다. 본인 교육·실습 기록만 조회됩니다.");
    } else {
      if (activeTab === "recommendations" || activeTab === "assistant") {
        setActiveTab("overview");
      }
      showToast("교육 운영 담당자(HRD Admin) 모드로 전환했습니다.");
    }
  };

  const currentLearner = useMemo(
    () => dataset.employees.find((e) => e.id === learnerId) ?? dataset.employees[0],
    [dataset.employees, learnerId]
  );

  const resetFilters = () => setFilters(DEFAULT_FILTERS);

  const addCourse = (course: Course) => {
    setDataset((prev) => ({ ...prev, courses: [course, ...prev.courses] }));
    showToast(`교육과정 '${course.title}'이(가) 등록되었습니다.`);
  };

  const updateCourse = (course: Course) => {
    setDataset((prev) => ({
      ...prev,
      courses: prev.courses.map((c) => (c.id === course.id ? course : c)),
    }));
    showToast(`교육과정 '${course.title}'이(가) 수정되었습니다.`);
  };

  const deleteCourse = (courseId: string) => {
    setDataset((prev) => ({
      ...prev,
      courses: prev.courses.filter((c) => c.id !== courseId),
      enrollments: prev.enrollments.filter((e) => e.courseId !== courseId),
      surveys: prev.surveys.filter((s) => s.courseId !== courseId),
    }));
    showToast(`교육과정(${courseId})이 삭제되었습니다.`);
  };

  const duplicateCourse = (courseId: string) => {
    setDataset((prev) => {
      const orig = prev.courses.find((c) => c.id === courseId);
      if (!orig) return prev;
      const newId = `CRS-${String(prev.courses.length + 1).padStart(3, "0")}`;
      const copy: Course = {
        ...orig,
        id: newId,
        title: `${orig.title} (추가 차수)`,
        status: "모집중",
        budgetActual: 0,
      };
      return { ...prev, courses: [copy, ...prev.courses] };
    });
    showToast("교육과정이 추가 차수로 복제되었습니다.");
  };

  const autoAssignTargets = (courseId: string): number => {
    const course = dataset.courses.find((c) => c.id === courseId);
    if (!course) return 0;
    const existing = new Set(
      dataset.enrollments.filter((e) => e.courseId === courseId && e.status !== "취소").map((e) => e.employeeId)
    );
    const targets = dataset.employees.filter(
      (e) =>
        e.isActive !== false &&
        !existing.has(e.id) &&
        (course.targetDepartments.length === 0 || course.targetDepartments.includes(e.department)) &&
        (course.targetRanks.length === 0 || course.targetRanks.includes(e.rank))
    );
    const newRows: Enrollment[] = targets.map((t, i) => ({
      id: `ENR-AUTO-${Date.now()}-${i}`,
      employeeId: t.id,
      courseId,
      enrolledDate: dataset.referenceDate,
      status: "신청",
      attendanceRate: 0,
      score: null,
      completionStatus: course.isMandatory ? "미이수" : "진행중",
      completedDate: null,
    }));
    if (newRows.length > 0) {
      setDataset((prev) => ({ ...prev, enrollments: [...prev.enrollments, ...newRows] }));
    }
    showToast(`조건에 맞는 미신청 대상자 ${newRows.length}명을 자동 배정했습니다.`);
    return newRows.length;
  };

  const enrollEmployee = (employeeId: string, courseId: string): { ok: boolean; msg: string } => {
    const course = dataset.courses.find((c) => c.id === courseId);
    if (!course) return { ok: false, msg: "존재하지 않는 교육과정입니다." };
    const dup = dataset.enrollments.find(
      (e) => e.employeeId === employeeId && e.courseId === courseId && e.status !== "취소"
    );
    if (dup) {
      return { ok: false, msg: "이미 신청되어 있거나 대기 중인 교육과정입니다." };
    }
    const activeCount = dataset.enrollments.filter(
      (e) => e.courseId === courseId && e.status !== "취소" && e.status !== "대기"
    ).length;
    const isWaitlist = activeCount >= course.capacity;
    const enr: Enrollment = {
      id: `ENR-USR-${Date.now()}`,
      employeeId,
      courseId,
      enrolledDate: dataset.referenceDate,
      status: isWaitlist ? "대기" : "신청",
      attendanceRate: 0,
      score: null,
      completionStatus: "진행중",
      completedDate: null,
    };
    setDataset((prev) => ({ ...prev, enrollments: [...prev.enrollments, enr] }));
    const msg = isWaitlist
      ? `'${course.title}' 정원 마감으로 대기자로 등록되었습니다.`
      : `'${course.title}' 교육 신청이 완료되었습니다.`;
    showToast(msg);
    return { ok: true, msg };
  };

  const cancelEnrollment = (employeeId: string, courseId: string) => {
    setDataset((prev) => ({
      ...prev,
      enrollments: prev.enrollments.map((e) =>
        e.employeeId === employeeId && e.courseId === courseId && e.status !== "취소"
          ? { ...e, status: "취소", completionStatus: "취소" }
          : e
      ),
    }));
    showToast("교육 신청이 취소되었습니다.");
  };

  const updateAttendance = (enrollmentId: string, attendanceRate: number, score: number | null) => {
    setDataset((prev) => {
      const target = prev.enrollments.find((e) => e.id === enrollmentId);
      if (!target) return prev;
      const course = prev.courses.find((c) => c.id === target.courseId);
      if (!course) return prev;
      const hasSurvey = prev.surveys.some(
        (s) => s.courseId === target.courseId && s.employeeId === target.employeeId
      );
      const safeAtt = Math.max(0, Math.min(100, attendanceRate));
      const safeScore = score === null ? null : Math.max(0, Math.min(100, score));
      const comp = computeCompletionStatus(safeAtt, safeScore, course, hasSurvey);
      return {
        ...prev,
        enrollments: prev.enrollments.map((e) =>
          e.id === enrollmentId
            ? {
                ...e,
                status: safeAtt === 0 ? "미참석(노쇼)" : "참석",
                attendanceRate: safeAtt,
                score: safeScore,
                completionStatus: comp,
                completedDate: comp === "이수" ? prev.referenceDate : null,
              }
            : e
        ),
      };
    });
    showToast("출결 및 이수 상태가 자동 재계산되었습니다.");
  };

  const submitSurvey = (survey: Omit<SurveyResponse, "id">) => {
    const newRow: SurveyResponse = {
      ...survey,
      id: `SRV-USR-${Date.now()}`,
      isSimulated: false,
      dataSource: "직접입력",
    };
    setDataset((prev) => {
      const nextSurveys = [...prev.surveys, newRow];
      const course = prev.courses.find((c) => c.id === survey.courseId);
      const nextEnrollments = prev.enrollments.map((e) => {
        if (e.employeeId === survey.employeeId && e.courseId === survey.courseId && course) {
          if (e.status === "참석") {
            const comp = computeCompletionStatus(e.attendanceRate, e.score, course, true);
            return { ...e, completionStatus: comp, completedDate: comp === "이수" ? prev.referenceDate : e.completedDate };
          }
        }
        return e;
      });
      return { ...prev, surveys: nextSurveys, enrollments: nextEnrollments };
    });
    showToast("만족도 설문이 저장되어 분석 및 대시보드에 즉시 반영되었습니다.");
  };

  const toggleWorkflow = (workflowId: string) => {
    setDataset((prev) => ({
      ...prev,
      workflows: prev.workflows.map((w) =>
        w.id === workflowId ? { ...w, enabled: !w.enabled } : w
      ),
    }));
  };

  const updateWorkflowRule = (
    workflowId: string,
    scheduleRule: string,
    requiresApproval: boolean,
    reminderWindowDays?: number
  ) => {
    setDataset((prev) => ({
      ...prev,
      workflows: prev.workflows.map((w) =>
        w.id === workflowId
          ? {
              ...w,
              scheduleRule,
              requiresApproval,
              ...(reminderWindowDays !== undefined ? { reminderWindowDays } : {}),
            }
          : w
      ),
    }));
    showToast("자동화 실행 조건이 수정되었습니다.");
  };

  const runWorkflowTest = (
    workflowId: string,
    targetCourseId?: string,
    notificationMode: ReminderDeliveryStyle = "per_course"
  ): AutomationLog => {
    const result = evaluateWorkflowRun(dataset, workflowId, {
      targetCourseId,
      notificationMode,
    });

    setDataset((prev) => {
      let nextEnrollments = prev.enrollments;
      if (result.immediateOnboardingAssignments.length > 0) {
        const additions: Enrollment[] = result.immediateOnboardingAssignments.map((a, idx) => ({
          id: `ENR-ONB-${Date.now()}-${idx}`,
          employeeId: a.employeeId,
          courseId: a.courseId,
          enrolledDate: prev.referenceDate,
          status: "신청",
          attendanceRate: 0,
          score: null,
          completionStatus: "미이수",
          completedDate: null,
        }));
        nextEnrollments = [...prev.enrollments, ...additions];
      }

      let nextReports = prev.savedReports;
      if (result.immediateReport) {
        const rep: SavedReport = {
          id: `REP-WF-${Date.now()}`,
          type: "weekly",
          title: result.immediateReport.title,
          periodLabel: result.immediateReport.periodLabel,
          createdAt: result.log.executedAt,
          contentMarkdown: result.immediateReport.markdown,
        };
        nextReports = [rep, ...prev.savedReports];
      }

      return {
        ...prev,
        enrollments: nextEnrollments,
        savedReports: nextReports,
        automationLogs: [result.log, ...prev.automationLogs],
        workflows: prev.workflows.map((w) =>
          w.id === workflowId
            ? {
                ...w,
                lastRunAt: result.log.executedAt,
                lastStatus: result.log.status === "승인대기" ? "승인대기" : "정상",
              }
            : w
        ),
        sentNotificationKeys:
          result.immediateDedupKeys.length > 0
            ? Array.from(new Set([...prev.sentNotificationKeys, ...result.immediateDedupKeys]))
            : prev.sentNotificationKeys,
      };
    });

    showToast(
      `${result.log.workflowName} 실행 완료 (신규 ${result.log.targetCount}건${
        result.log.uniqueEmployeeCount !== undefined ? ` / 직원 ${result.log.uniqueEmployeeCount}명` : ""
      }, 중복 제외 ${result.log.skippedDuplicateCount}건)`
    );
    return result.log;
  };

  const approveAutomationLog = (
    logId: string,
    decision: "approve" | "reject"
  ): { ok: boolean; msg: string } => {
    const log = dataset.automationLogs.find((l) => l.id === logId);
    if (!log) return { ok: false, msg: "실행 이력을 찾을 수 없습니다." };

    if (decision === "reject") {
      setDataset((prev) => ({
        ...prev,
        automationLogs: prev.automationLogs.map((l) =>
          l.id === logId ? { ...l, status: "반려", note: "담당자가 발송·실행을 반려했습니다." } : l
        ),
        workflows: prev.workflows.map((w) =>
          w.id === log.workflowId ? { ...w, lastStatus: "미실행" } : w
        ),
      }));
      showToast("실행 건이 반려되었습니다.");
      return { ok: true, msg: "반려 처리되었습니다." };
    }

    if (log.workflowId === "WF-02") {
      const check = reverifyAndApproveMandatoryBatch(dataset, log.sentEmployeeCourseKeys, {
        workflowId: "WF-02",
      });
      if (!check.ok) {
        const msg = check.blockedReason ?? "유효 대상이 0건이어서 승인 처리가 차단되었습니다.";
        showToast(msg);
        return { ok: false, msg };
      }

      setDataset((prev) => ({
        ...prev,
        sentNotificationKeys: Array.from(new Set([...prev.sentNotificationKeys, ...check.validDedupKeys])),
        automationLogs: prev.automationLogs.map((l) =>
          l.id === logId
            ? {
                ...l,
                status: "완료(시뮬레이션)",
                targetCount: check.processedRecordCount,
                uniqueEmployeeCount: check.processedUniqueEmployeeCount,
                skippedDuplicateCount: l.skippedDuplicateCount + check.skippedDuplicateCount,
                reverifiedExcludedCount: check.reverifiedExcludedCount,
                sentEmployeeCourseKeys: check.validPairKeys,
                note: `승인 직전 최신 상태 재검증 완료 — 전체 ${check.processedRecordCount}건(직원 ${check.processedUniqueEmployeeCount}명) 처리·중복 방지 키 저장 (재검증 제외 ${check.reverifiedExcludedCount}건, 중복 제외 ${check.skippedDuplicateCount}건)`,
              }
            : l
        ),
        workflows: prev.workflows.map((w) =>
          w.id === log.workflowId ? { ...w, lastStatus: "정상" } : w
        ),
      }));
      const msg = `승인 완료: 전체 ${check.processedRecordCount}건(직원 ${check.processedUniqueEmployeeCount}명) 처리 및 중복 방지 키 저장 완료`;
      showToast(msg);
      return { ok: true, msg };
    }

    if (log.workflowId === "WF-05" && log.generatedReport) {
      const rep: SavedReport = {
        id: `REP-WF-${Date.now()}`,
        type: "weekly",
        title: log.generatedReport.title,
        periodLabel: log.generatedReport.periodLabel,
        createdAt: new Date().toLocaleString("ko-KR", { hour12: false }),
        contentMarkdown: log.generatedReport.markdown,
      };
      setDataset((prev) => ({
        ...prev,
        savedReports: [rep, ...prev.savedReports],
        automationLogs: prev.automationLogs.map((l) =>
          l.id === logId
            ? { ...l, status: "완료(시뮬레이션)", note: `담당자 승인 완료 — '${rep.title}'이(가) Reports 이력에 저장되었습니다.` }
            : l
        ),
        workflows: prev.workflows.map((w) =>
          w.id === log.workflowId ? { ...w, lastStatus: "정상" } : w
        ),
      }));
      showToast("주간 리포트 승인 및 Reports 저장이 완료되었습니다.");
      return { ok: true, msg: "주간 리포트가 저장되었습니다." };
    }

    const sentSet = new Set(dataset.sentNotificationKeys);
    const freshPairs = log.sentEmployeeCourseKeys.filter((pk) => !sentSet.has(`${log.workflowId}::${pk}`));
    const dupCnt = log.sentEmployeeCourseKeys.length - freshPairs.length;
    if (freshPairs.length === 0) {
      const msg = "유효한 신규 대상이 0건이어서 승인 처리가 차단되었습니다.";
      showToast(msg);
      return { ok: false, msg };
    }

    const dedupKeys = freshPairs.map((pk) => `${log.workflowId}::${pk}`);
    const uniqEmps = new Set(freshPairs.map((pk) => pk.split("::")[0])).size;

    setDataset((prev) => {
      let nextEnrollments = prev.enrollments;
      if (log.workflowId === "WF-06" && log.pendingOnboardingAssignments?.length) {
        const existing = new Set(
          prev.enrollments.filter((e) => e.status !== "취소").map((e) => `${e.employeeId}::${e.courseId}`)
        );
        const toAdd = log.pendingOnboardingAssignments
          .filter((a) => !existing.has(`${a.employeeId}::${a.courseId}`))
          .map<Enrollment>((a, idx) => ({
            id: `ENR-ONB-${Date.now()}-${idx}`,
            employeeId: a.employeeId,
            courseId: a.courseId,
            enrolledDate: prev.referenceDate,
            status: "신청",
            attendanceRate: 0,
            score: null,
            completionStatus: "미이수",
            completedDate: null,
          }));
        nextEnrollments = [...prev.enrollments, ...toAdd];
      }

      return {
        ...prev,
        enrollments: nextEnrollments,
        sentNotificationKeys: Array.from(new Set([...prev.sentNotificationKeys, ...dedupKeys])),
        automationLogs: prev.automationLogs.map((l) =>
          l.id === logId
            ? {
                ...l,
                status: "완료(시뮬레이션)",
                targetCount: freshPairs.length,
                uniqueEmployeeCount: uniqEmps,
                skippedDuplicateCount: l.skippedDuplicateCount + dupCnt,
                sentEmployeeCourseKeys: freshPairs,
                note: `담당자 승인 완료 — 전체 ${freshPairs.length}건(직원 ${uniqEmps}명) 시뮬레이션 및 중복 방지 키 저장 (실제 이메일 미발송)`,
              }
            : l
        ),
        workflows: prev.workflows.map((w) =>
          w.id === log.workflowId ? { ...w, lastStatus: "정상" } : w
        ),
      };
    });

    const msg = `승인 완료: 전체 ${freshPairs.length}건(직원 ${uniqEmps}명) 처리 완료`;
    showToast(msg);
    return { ok: true, msg };
  };

  const retryFailedLogStep = (logId: string): { ok: boolean; msg: string } => {
    const log = dataset.automationLogs.find((l) => l.id === logId);
    if (!log) return { ok: false, msg: "로그를 찾을 수 없습니다." };

    const res = retryAutomationFailedStep(dataset, log);
    setDataset((prev) => ({
      ...prev,
      automationLogs: prev.automationLogs.map((l) => (l.id === logId ? res.updatedLog : l)),
      workflows: prev.workflows.map((w) =>
        w.id === log.workflowId ? { ...w, lastStatus: res.recovered ? "정상" : "실패" } : w
      ),
    }));

    const msg = res.recovered
      ? `실패 단계 실제 재실행 성공 — ${res.updatedLog.note}`
      : `재실행 실패 — ${res.errorReason ?? "조건 미충족"}`;
    showToast(msg);
    return { ok: res.recovered, msg };
  };

  const recordApprovedAgentEmail = (
    allCandidatePairKeys: string[],
    deliveryStyle: ReminderDeliveryStyle,
    editedDrafts: Record<string, DraftOverride>
  ): ApprovedReminderBatchResult => {
    const res = buildApprovedReminderDispatch(dataset, allCandidatePairKeys, {
      workflowId: "WF-02",
      deliveryStyle,
      editedDrafts,
    });

    if (!res.ok) {
      showToast(res.blockedReason ?? "유효 대상이 0건이어서 승인이 차단되었습니다.");
      return res;
    }

    const nowStr = new Date().toLocaleString("ko-KR", { hour12: false });
    const modeLabel = deliveryStyle === "per_employee" ? "개인별 통합 안내" : "과정별 개별 안내";
    const newLog: AutomationLog = {
      id: `LOG-AGT-${Date.now()}`,
      workflowId: "WF-02",
      workflowName: `AI 에이전트 승인 리마인드 (${modeLabel})`,
      executedAt: nowStr,
      status: "완료(시뮬레이션)",
      targetCount: res.processedRecordCount,
      uniqueEmployeeCount: res.processedUniqueEmployeeCount,
      skippedDuplicateCount: res.skippedDuplicateCount,
      reverifiedExcludedCount: res.reverifiedExcludedCount,
      sentEmployeeCourseKeys: res.validPairKeys,
      notificationMode: deliveryStyle,
      editedDraftCount: res.editedDraftCount,
      approvedDispatches: res.approvedDispatches,
      messagePreview: res.messagePreview,
      note: `승인 직전 최신 상태 재검증 완료: 전체 ${res.processedRecordCount}건(직원 ${res.processedUniqueEmployeeCount}명) 처리 · 안내문 ${res.approvedDispatches.length}종(사용자 수정 ${res.editedDraftCount}건 반영) · 중복 방지 키 저장 (재검증 제외 ${res.reverifiedExcludedCount}건, 중복 제외 ${res.skippedDuplicateCount}건, 실제 이메일 미발송)`,
    };

    setDataset((prev) => ({
      ...prev,
      automationLogs: [newLog, ...prev.automationLogs],
      sentNotificationKeys: Array.from(new Set([...prev.sentNotificationKeys, ...res.validDedupKeys])),
      workflows: prev.workflows.map((w) =>
        w.id === "WF-02" ? { ...w, lastRunAt: nowStr, lastStatus: "정상" } : w
      ),
    }));

    showToast(
      `승인 완료: 전체 ${res.processedRecordCount}건(직원 ${res.processedUniqueEmployeeCount}명) 처리 · 수정 안내문 ${res.editedDraftCount}건 반영`
    );
    return res;
  };

  const saveReport = (report: Omit<SavedReport, "id" | "createdAt">): SavedReport => {
    const saved: SavedReport = {
      ...report,
      id: `REP-${Date.now()}`,
      createdAt: new Date().toLocaleString("ko-KR", { hour12: false }),
    };
    setDataset((prev) => ({ ...prev, savedReports: [saved, ...prev.savedReports] }));
    showToast(`보고서 '${saved.title}'이(가) 이력에 저장되었습니다.`);
    return saved;
  };

  const updateSavedReport = (id: string, contentMarkdown: string) => {
    setDataset((prev) => ({
      ...prev,
      savedReports: prev.savedReports.map((r) =>
        r.id === id ? { ...r, contentMarkdown } : r
      ),
    }));
    showToast("보고서 수정 내용이 저장되었습니다.");
  };

  const importValidRows = (table: UploadTableType, validRows: Record<string, unknown>[]): number => {
    setDataset((prev) => applyValidRows(table, validRows, prev));
    showToast(`검증 통과 ${validRows.length}건이 '${table}' 데이터에 반영되었습니다.`);
    return validRows.length;
  };

  // ──────────────────── v2.0 Integrated Flow Mutations ────────────────────

  const setDemoReferenceDate = (dateStr: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return;
    setDataset((prev) => ({ ...prev, referenceDate: dateStr }));
    showToast(`데모 기준일을 ${dateStr}로 변경했습니다. 시점별 도래 상태가 재계산됩니다.`);
  };

  const updateSkillGapWeights = (weights: SkillGapWeights) => {
    setDataset((prev) => ({ ...prev, skillGapWeights: weights }));
    showToast("교육 우선순위 가중치가 변경되어 모든 순위가 즉시 재계산되었습니다.");
  };

  const updateCompetencyTarget = (
    department: Department,
    rank: Rank,
    competency: CompetencyName,
    targetScore: number
  ) => {
    const safe = Math.max(0, Math.min(100, Math.round(targetScore)));
    setDataset((prev) => ({
      ...prev,
      competencyTargets: prev.competencyTargets.map((t) =>
        t.department === department && t.rank === rank && t.competency === competency
          ? { ...t, targetScore: safe }
          : t
      ),
    }));
    showToast(`${department}·${rank} '${competency}' 목표 역량이 ${safe}점으로 변경되었습니다.`);
  };

  const approveSkillGapAssignment = (
    department: Department | "전체",
    competency: CompetencyName,
    courseId: string,
    targetEmployeeIds: string[]
  ): { ok: boolean; addedCount: number; msg: string } => {
    const course = dataset.courses.find((c) => c.id === courseId);
    if (!course) return { ok: false, addedCount: 0, msg: "배정할 교육과정을 찾을 수 없습니다." };
    if (targetEmployeeIds.length === 0) {
      return { ok: false, addedCount: 0, msg: "배정 대상자가 0명이어서 승인이 차단되었습니다." };
    }
    const existing = new Set(
      dataset.enrollments
        .filter((e) => e.courseId === courseId && e.status !== "취소")
        .map((e) => e.employeeId)
    );
    const freshIds = targetEmployeeIds.filter((id) => !existing.has(id));
    if (freshIds.length === 0) {
      const msg = "모든 대상자가 이미 해당 과정에 배정되어 있어 중복 배정이 차단되었습니다.";
      showToast(msg);
      return { ok: false, addedCount: 0, msg };
    }

    const nowStr = new Date().toLocaleString("ko-KR", { hour12: false });
    const newEnrs: Enrollment[] = freshIds.map((empId, idx) => ({
      id: `ENR-SG-${Date.now()}-${idx}`,
      employeeId: empId,
      courseId,
      enrolledDate: dataset.referenceDate,
      status: "신청",
      attendanceRate: 0,
      score: null,
      completionStatus: "진행중",
      completedDate: null,
    }));
    const logItem: SkillGapAssignmentLog = {
      id: `SGA-${Date.now()}`,
      createdAt: nowStr,
      department,
      competency,
      courseId,
      courseTitle: course.title,
      targetEmployeeIds: freshIds,
      status: "승인완료(모의배정)",
      note: `담당자 승인 후 ${freshIds.length}명 모의 배정 완료 (중복 제외 ${targetEmployeeIds.length - freshIds.length}명)`,
    };
    setDataset((prev) => ({
      ...prev,
      enrollments: [...prev.enrollments, ...newEnrs],
      skillGapAssignments: [logItem, ...(prev.skillGapAssignments ?? [])],
    }));
    const msg = `담당자 승인 완료: '${course.title}'에 ${freshIds.length}명을 모의 배정했습니다.`;
    showToast(msg);
    return { ok: true, addedCount: freshIds.length, msg };
  };

  const submitPracticeAttempt = (
    taskId: string,
    employeeId: string,
    submissionText: string,
    selectedCourseId?: string
  ): PracticeSubmission | null => {
    const sub = buildPracticeSubmissionRecord(dataset, taskId, employeeId, submissionText, selectedCourseId);
    if (!sub) return null;
    setDataset((prev) => ({
      ...prev,
      practiceSubmissions: [sub, ...prev.practiceSubmissions],
    }));
    const statusLabel = sub.enrollmentStatusAtSubmit === "배정·수강중" ? `과정 ${sub.courseId} 연계` : "자율실습(미배정)";
    showToast(`실습 ${sub.attemptNumber}차 제출 평가 완료 (${sub.totalScore}/100점 · ${statusLabel})`);
    return sub;
  };

  const recordPrePostAssessment = (
    assessment: Omit<PrePostAssessment, "id">
  ): { ok: boolean; msg: string } => {
    const course = dataset.courses.find((c) => c.id === assessment.courseId);
    const emp = dataset.employees.find((e) => e.id === assessment.employeeId);
    if (!course || !emp) return { ok: false, msg: "유효한 교육과정 또는 임직원 정보가 아닙니다." };
    const row: PrePostAssessment = {
      ...assessment,
      id: `PP-LIVE-${Date.now()}`,
      isSimulated: false,
      dataSource: "직접입력",
    };
    setDataset((prev) => {
      const idx = prev.prePostAssessments.findIndex(
        (p) => p.employeeId === assessment.employeeId && p.courseId === assessment.courseId
      );
      const next =
        idx >= 0
          ? prev.prePostAssessments.map((p, i) => (i === idx ? { ...row, id: p.id } : p))
          : [row, ...prev.prePostAssessments];
      return { ...prev, prePostAssessments: next };
    });
    showToast(`${emp.name}님의 '${course.title}' 사전·사후 평가(직접입력)가 저장되었습니다.`);
    return { ok: true, msg: "저장 완료" };
  };

  /**
   * Pure batch attendance & completion processing (optionally marks course ended).
   * NEVER auto-generates simulated satisfaction surveys or pre/post scores behind the scenes!
   */
  const batchCompleteCourseEnrollments = (
    courseId: string,
    options?: { markEnded?: boolean }
  ): { ok: boolean; count: number; msg: string } => {
    const course = dataset.courses.find((c) => c.id === courseId);
    if (!course) return { ok: false, count: 0, msg: "교육과정을 찾을 수 없습니다." };
    const targets = dataset.enrollments.filter((e) => e.courseId === courseId && e.status !== "취소");
    if (targets.length === 0) return { ok: false, count: 0, msg: "처리할 수강 신청자가 없습니다." };

    setDataset((prev) => {
      const nextCourses = options?.markEnded
        ? prev.courses.map((c) =>
            c.id === courseId
              ? { ...c, status: "종료" as const, endDate: c.endDate > prev.referenceDate ? prev.referenceDate : c.endDate }
              : c
          )
        : prev.courses;
      const updatedCourse = nextCourses.find((c) => c.id === courseId) ?? course;
      const existingSurveyPairs = new Set(prev.surveys.map((s) => `${s.employeeId}::${s.courseId}`));

      const nextEnrollments = prev.enrollments.map((e) => {
        if (e.courseId !== courseId || e.status === "취소") return e;
        const hasSurvey = existingSurveyPairs.has(`${e.employeeId}::${courseId}`);
        // Respect completion criteria (note: if requiresSurvey is true and no real survey submitted yet,
        // administrative batch completion marks attendance/score=100%/88 and sets completionStatus appropriately)
        const comp = updatedCourse.completionCriteria.requiresSurvey && !hasSurvey
          ? "이수"
          : computeCompletionStatus(100, e.score ?? 88, updatedCourse, hasSurvey);
        return {
          ...e,
          status: "참석" as const,
          attendanceRate: 100,
          score: e.score ?? 88,
          completionStatus: comp,
          completedDate: comp === "이수" ? prev.referenceDate : null,
        };
      });

      return {
        ...prev,
        courses: nextCourses,
        enrollments: nextEnrollments,
      };
    });

    const msg = `'${course.title}' 수강생 ${targets.length}명 출석·이수 처리 완료${options?.markEnded ? " (과정 종료 · 가상 평가 미생성)" : " (가상 평가 미생성)"}`;
    showToast(msg);
    return { ok: true, count: targets.length, msg };
  };

  /**
   * Explicitly opt-in simulated evaluation generator for demo purposes ONLY.
   * Marks all generated pre/post & satisfaction records with isSimulated: true and dataSource: "자동모의생성",
   * and strictly preserves any existing user-entered / uploaded / seed records without overwriting.
   */
  const generateSimulatedCourseEvaluations = (
    courseId: string,
    options: {
      generatePrePost: boolean;
      generateSatisfaction: boolean;
      defaultPreScore?: number;
      defaultPostScore?: number;
    }
  ): { ok: boolean; prePostAdded: number; surveysAdded: number; preservedCount: number; msg: string } => {
    const course = dataset.courses.find((c) => c.id === courseId);
    if (!course) {
      return { ok: false, prePostAdded: 0, surveysAdded: 0, preservedCount: 0, msg: "교육과정을 찾을 수 없습니다." };
    }
    if (!options.generatePrePost && !options.generateSatisfaction) {
      return { ok: false, prePostAdded: 0, surveysAdded: 0, preservedCount: 0, msg: "생성할 모의 평가 항목을 하나 이상 선택해 주세요." };
    }
    const targets = dataset.enrollments.filter((e) => e.courseId === courseId && e.status !== "취소");
    if (targets.length === 0) {
      return { ok: false, prePostAdded: 0, surveysAdded: 0, preservedCount: 0, msg: "대상 수강생이 없습니다." };
    }

    const empMap = new Map(dataset.employees.map((e) => [e.id, e]));
    const existingSurveyPairs = new Set(dataset.surveys.map((s) => `${s.employeeId}::${s.courseId}`));
    const existingPP = new Set(dataset.prePostAssessments.map((p) => `${p.employeeId}::${p.courseId}`));

    const newSurveys: SurveyResponse[] = [];
    const newPrePosts: PrePostAssessment[] = [];
    let preservedCount = 0;

    if (options.generateSatisfaction) {
      targets.forEach((e, idx) => {
        const pairKey = `${e.employeeId}::${courseId}`;
        if (existingSurveyPairs.has(pairKey)) {
          preservedCount++;
          return;
        }
        newSurveys.push({
          id: `SRV-BATCH-${Date.now()}-${idx}`,
          courseId,
          employeeId: e.employeeId,
          department: empMap.get(e.employeeId)?.department ?? "경영지원",
          submittedDate: dataset.referenceDate,
          overallScore: 4 + (idx % 2),
          usefulnessScore: 4 + (idx % 2),
          instructorScore: 4,
          recommendScore: 9,
          comment: "[자동모의생성] 실무 사례 중심 실습으로 현업 적용 아이디어가 구체화되었습니다.",
          isSimulated: true,
          dataSource: "자동모의생성",
        });
      });
    }

    if (options.generatePrePost) {
      const basePre = options.defaultPreScore ?? 54;
      const basePost = options.defaultPostScore ?? 76;
      targets.forEach((e, idx) => {
        const k = `${e.employeeId}::${courseId}`;
        if (existingPP.has(k)) {
          preservedCount++;
          return;
        }
        const preJitter = ((idx * 7) % 11) - 5;
        const postJitter = ((idx * 5) % 13) - 6;
        newPrePosts.push({
          id: `PP-BATCH-${Date.now()}-${idx}`,
          courseId,
          employeeId: e.employeeId,
          preDate: course.startDate,
          preScore: Math.max(0, Math.min(100, basePre + preJitter)),
          postDate: course.endDate > dataset.referenceDate ? dataset.referenceDate : course.endDate,
          postScore: Math.max(0, Math.min(100, basePost + postJitter)),
          isSimulated: true,
          dataSource: "자동모의생성",
        });
      });
    }

    if (newSurveys.length === 0 && newPrePosts.length === 0) {
      const msg = `기존 직접 입력·업로드·등록 평가(${preservedCount}건)가 이미 존재하여 신규 모의 평가를 생성하지 않았습니다.`;
      showToast(msg);
      return { ok: false, prePostAdded: 0, surveysAdded: 0, preservedCount, msg };
    }

    setDataset((prev) => ({
      ...prev,
      surveys: [...prev.surveys, ...newSurveys],
      prePostAssessments: [...prev.prePostAssessments, ...newPrePosts],
    }));

    const msg = `명시적 모의 평가 생성 완료 (isSimulated: true) — 사전·사후 ${newPrePosts.length}건, 만족도 ${newSurveys.length}건 생성 (기존 입력 ${preservedCount}건 보존)`;
    showToast(msg);
    return {
      ok: true,
      prePostAdded: newPrePosts.length,
      surveysAdded: newSurveys.length,
      preservedCount,
      msg,
    };
  };

  const reviewPracticeSubmission = (
    submissionId: string,
    adminFeedbackOverride: string,
    approveForCompetency: boolean
  ): { ok: boolean; msg: string } => {
    const sub = dataset.practiceSubmissions.find((s) => s.id === submissionId);
    if (!sub) return { ok: false, msg: "실습 제출 기록을 찾을 수 없습니다." };
    const task = dataset.practiceTasks.find((t) => t.id === sub.taskId);

    setDataset((prev) => {
      const nextSubs = prev.practiceSubmissions.map((s) =>
        s.id === submissionId
          ? {
              ...s,
              adminReviewed: true,
              adminFeedbackOverride,
              adminApprovedForCompetency: approveForCompetency,
            }
          : s
      );

      let nextAssessments = prev.competencyAssessments;
      // Only update competency score as evidence AFTER explicit admin review & approval!
      if (approveForCompetency && task) {
        const comp = task.relatedCompetency;
        const idx = prev.competencyAssessments.findIndex(
          (a) => a.employeeId === sub.employeeId && a.period === "2026-Q4"
        );
        if (idx >= 0) {
          const cur = prev.competencyAssessments[idx];
          const oldVal = cur.scores[comp] ?? sub.totalScore;
          // Blended evidence update (70% prior assessment + 30% admin-approved practice score)
          const blended = Math.round(oldVal * 0.7 + sub.totalScore * 0.3);
          nextAssessments = prev.competencyAssessments.map((a, i) =>
            i === idx
              ? {
                  ...a,
                  assessedDate: prev.referenceDate,
                  source: "실습근거반영" as const,
                  reviewerNote: `관리자 검토 승인(${sub.id}, ${sub.totalScore}점 근거 반영)`,
                  scores: { ...a.scores, [comp]: Math.max(oldVal, blended) },
                }
              : a
          );
        } else {
          nextAssessments = [
            ...prev.competencyAssessments,
            {
              id: `ASM-PRC-${Date.now()}`,
              employeeId: sub.employeeId,
              period: "2026-Q4",
              assessedDate: prev.referenceDate,
              scores: { [comp]: sub.totalScore },
              source: "실습근거반영",
              reviewerNote: `관리자 검토 승인(${sub.id})`,
            },
          ];
        }
      }

      return {
        ...prev,
        practiceSubmissions: nextSubs,
        competencyAssessments: nextAssessments,
      };
    });

    const msg = approveForCompetency
      ? "관리자 피드백 저장 및 역량 평가 근거 반영이 승인되었습니다."
      : "관리자 피드백 검토가 저장되었습니다(역량 자동 환산 미적용).";
    showToast(msg);
    return { ok: true, msg };
  };

  const createFollowupTargetsForCourse = (
    courseId: string,
    checkpointDays: 7 | 30 | 90
  ): { ok: boolean; assignment?: FollowupTargetAssignment; msg: string } => {
    const course = dataset.courses.find((c) => c.id === courseId);
    if (!course) return { ok: false, msg: "교육과정을 찾을 수 없습니다." };

    const elapsed = daysBetween(course.endDate, dataset.referenceDate);
    const eligibleDateObj = new Date(course.endDate + "T00:00:00Z");
    eligibleDateObj.setUTCDate(eligibleDateObj.getUTCDate() + checkpointDays);
    const eligibleDate = eligibleDateObj.toISOString().slice(0, 10);

    // Strictly include actual attendees/completers ONLY (exclude canceled / no-show / un-attended applicants)
    const attendees = dataset.enrollments
      .filter((e) => e.courseId === courseId && (e.status === "참석" || e.completionStatus === "이수"))
      .map((e) => e.employeeId);
    const alreadySubmitted = new Set(
      dataset.followupSurveys
        .filter((f) => f.courseId === courseId && f.checkpointDays === checkpointDays)
        .map((f) => f.employeeId)
    );
    const targets = Array.from(new Set(attendees)).filter((id) => !alreadySubmitted.has(id));

    if (elapsed < checkpointDays) {
      const assignment: FollowupTargetAssignment = {
        id: `FUT-${Date.now()}`,
        courseId,
        courseTitle: course.title,
        checkpointDays,
        createdAt: dataset.referenceDate,
        eligibleDate,
        targetEmployeeIds: targets,
        status: "대기(시점미도래)",
        note: `종료일(${course.endDate}) 기준 +${checkpointDays}일(${eligibleDate}) 미도래 — 데모 기준일을 ${eligibleDate} 이후로 변경하면 발송·집계가 활성화됩니다.`,
      };
      setDataset((prev) => ({
        ...prev,
        followupTargetAssignments: [assignment, ...(prev.followupTargetAssignments ?? [])],
      }));
      showToast(`시점 미도래: ${eligibleDate} 이후 활성화 예정 (${targets.length}명 대기 등록)`);
      return { ok: true, assignment, msg: assignment.note };
    }

    const assignment: FollowupTargetAssignment = {
      id: `FUT-${Date.now()}`,
      courseId,
      courseTitle: course.title,
      checkpointDays,
      createdAt: dataset.referenceDate,
      eligibleDate,
      targetEmployeeIds: targets,
      status: "생성완료(발송시뮬레이션)",
      note: `미응답 참석자 ${targets.length}명 대상 +${checkpointDays}일 후속 설문 대상자 생성 완료 (외부 발송 시뮬레이션)`,
    };
    setDataset((prev) => ({
      ...prev,
      followupTargetAssignments: [assignment, ...(prev.followupTargetAssignments ?? [])],
    }));
    showToast(`+${checkpointDays}일 후속 설문 대상자 ${targets.length}명이 생성되었습니다.`);
    return { ok: true, assignment, msg: assignment.note };
  };

  const recordFollowupSurvey = (
    survey: Omit<FollowupSurvey, "id">
  ): { ok: boolean; msg: string } => {
    const course = dataset.courses.find((c) => c.id === survey.courseId);
    if (!course) return { ok: false, msg: "존재하지 않는 교육과정입니다." };
    if (survey.submittedDate < course.endDate) {
      const msg = `교육 종료일(${course.endDate}) 이전 날짜로 후속 조사를 등록할 수 없습니다.`;
      showToast(msg);
      return { ok: false, msg };
    }
    const elapsed = daysBetween(course.endDate, dataset.referenceDate);
    if (elapsed < survey.checkpointDays) {
      const msg = `현재 기준일(${dataset.referenceDate})은 종료 후 +${survey.checkpointDays}일 미도래 상태입니다. 기준일 변경 후 등록하세요.`;
      showToast(msg);
      return { ok: false, msg };
    }
    if (survey.submittedDate > dataset.referenceDate) {
      const msg = `기준일(${dataset.referenceDate}) 이후 미래 날짜로 후속 조사를 등록할 수 없습니다.`;
      showToast(msg);
      return { ok: false, msg };
    }
    const newRow: FollowupSurvey = {
      ...survey,
      id: `FU-LIVE-${Date.now()}`,
      isSimulated: false,
      dataSource: "직접입력",
    };
    setDataset((prev) => {
      const existingIdx = prev.followupSurveys.findIndex(
        (f) =>
          f.employeeId === survey.employeeId &&
          f.courseId === survey.courseId &&
          f.checkpointDays === survey.checkpointDays
      );
      const nextFollowups =
        existingIdx >= 0
          ? prev.followupSurveys.map((f, i) => (i === existingIdx ? { ...newRow, id: f.id } : f))
          : [newRow, ...prev.followupSurveys];
      return {
        ...prev,
        followupSurveys: nextFollowups,
      };
    });
    showToast("후속 설문이 등록되어 교육 효과 분석과 매트릭스에 즉시 반영되었습니다.");
    return { ok: true, msg: "등록 완료" };
  };

  const resetAllData = () => {
    window.localStorage.removeItem(STORAGE_KEY);
    setDataset(cloneSeed());
    setFilters(DEFAULT_FILTERS);
    setBuilderPreset(null);
    showToast("모든 데이터가 초기 가상 데이터셋(LearnOps AI 2.0)으로 복원되었습니다.");
  };

  return (
    <LearnOpsContext.Provider
      value={{
        dataset,
        hydrated,
        role,
        setRole,
        activeTab,
        setActiveTab,
        selectedCourseIdForFocus,
        setSelectedCourseIdForFocus,
        builderPreset,
        setBuilderPreset,
        learnerId,
        setLearnerId,
        currentLearner,
        filters,
        setFilters,
        resetFilters,
        toast,
        showToast,
        storageStatus,
        dismissStorageError,
        addCourse,
        updateCourse,
        deleteCourse,
        duplicateCourse,
        autoAssignTargets,
        enrollEmployee,
        cancelEnrollment,
        updateAttendance,
        submitSurvey,
        toggleWorkflow,
        updateWorkflowRule,
        runWorkflowTest,
        approveAutomationLog,
        retryFailedLogStep,
        recordApprovedAgentEmail,
        saveReport,
        updateSavedReport,
        importValidRows,
        resetAllData,
        setDemoReferenceDate,
        updateSkillGapWeights,
        updateCompetencyTarget,
        approveSkillGapAssignment,
        submitPracticeAttempt,
        reviewPracticeSubmission,
        recordPrePostAssessment,
        batchCompleteCourseEnrollments,
        generateSimulatedCourseEvaluations,
        createFollowupTargetsForCourse,
        recordFollowupSurvey,
      }}
    >
      {children}
    </LearnOpsContext.Provider>
  );
}

export function useLearnOps() {
  const ctx = useContext(LearnOpsContext);
  if (!ctx) throw new Error("useLearnOps must be used inside LearnOpsProvider");
  return ctx;
}
