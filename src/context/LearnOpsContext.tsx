"use client";

import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import seedData from "@/data/seed-dataset.json";
import { computeCompletionStatus, DEFAULT_FILTERS } from "@/lib/analytics";
import {
  ApprovedReminderBatchResult,
  buildApprovedReminderDispatch,
  DraftOverride,
  evaluateWorkflowRun,
  retryAutomationFailedStep,
  reverifyAndApproveMandatoryBatch,
} from "@/lib/automation-engine";
import { applyValidRows, UploadTableType } from "@/lib/data-validation";
import {
  AppTab,
  AutomationLog,
  Course,
  Employee,
  Enrollment,
  FilterState,
  LearnOpsDataset,
  ReminderDeliveryStyle,
  SavedReport,
  SurveyResponse,
  UserRole,
} from "@/lib/types";

const STORAGE_KEY = "learnops_ai_dataset_v2";

interface LearnOpsContextValue {
  dataset: LearnOpsDataset;
  hydrated: boolean;
  role: UserRole;
  setRole: (role: UserRole) => void;
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  selectedCourseIdForFocus: string | null;
  setSelectedCourseIdForFocus: (id: string | null) => void;
  learnerId: string;
  setLearnerId: (id: string) => void;
  currentLearner: Employee;
  filters: FilterState;
  setFilters: React.Dispatch<React.SetStateAction<FilterState>>;
  resetFilters: () => void;
  toast: string | null;
  showToast: (msg: string) => void;
  // Mutations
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

  const defaultLearnerId = useMemo(() => {
    const nh = (seedData as unknown as LearnOpsDataset).employees.find((e) => e.isNewHire);
    return nh ? nh.id : (seedData as unknown as LearnOpsDataset).employees[0].id;
  }, []);
  const [learnerId, setLearnerId] = useState<string>(defaultLearnerId);
  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as LearnOpsDataset;
        if (parsed && Array.isArray(parsed.employees) && Array.isArray(parsed.courses)) {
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
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(dataset));
    } catch {
      // Storage quota safeguard
    }
  }, [dataset, hydrated]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3600);
  };

  const setRole = (nextRole: UserRole) => {
    setRoleState(nextRole);
    if (nextRole === "learner") {
      setActiveTab("recommendations");
      showToast("임직원/교육생 데모 모드로 전환했습니다. 본인 교육 기록만 조회됩니다.");
    } else {
      setActiveTab("overview");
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
    let added = 0;
    setDataset((prev) => {
      const course = prev.courses.find((c) => c.id === courseId);
      if (!course) return prev;
      const existing = new Set(
        prev.enrollments.filter((e) => e.courseId === courseId && e.status !== "취소").map((e) => e.employeeId)
      );
      const targets = prev.employees.filter(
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
        enrolledDate: prev.referenceDate,
        status: "신청",
        attendanceRate: 0,
        score: null,
        completionStatus: course.isMandatory ? "미이수" : "진행중",
        completedDate: null,
      }));
      added = newRows.length;
      return { ...prev, enrollments: [...prev.enrollments, ...newRows] };
    });
    showToast(`조건에 맞는 미신청 대상자 ${added}명을 자동 배정했습니다.`);
    return added;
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
    const newRow: SurveyResponse = { ...survey, id: `SRV-USR-${Date.now()}` };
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

    // Approval path — live re-verification for mandatory reminders & non-empty guard!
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

    // WF-05 weekly report approval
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

    // Other workflows (WF-01, WF-03, WF-04, WF-06) — deduplicate against live sentNotificationKeys & block if 0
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

  const resetAllData = () => {
    window.localStorage.removeItem(STORAGE_KEY);
    setDataset(cloneSeed());
    setFilters(DEFAULT_FILTERS);
    showToast("모든 데이터가 초기 가상 데이터셋으로 복원되었습니다.");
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
        learnerId,
        setLearnerId,
        currentLearner,
        filters,
        setFilters,
        resetFilters,
        toast,
        showToast,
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
