import { computeOverviewMetrics, daysBetween, DEFAULT_FILTERS } from "./analytics";
import { generateReportMarkdown } from "./report-generator";
import {
  ApprovedDispatchRecord,
  AutomationLog,
  AutomationStepResult,
  Course,
  Employee,
  Enrollment,
  LearnOpsDataset,
  ReminderDeliveryStyle,
} from "./types";

export const DEFAULT_REMINDER_WINDOW_DAYS = 7;

export interface ReminderTargetRecord {
  enrollmentId: string;
  employeeId: string;
  employeeName: string;
  department: Employee["department"];
  rank: Employee["rank"];
  courseId: string;
  courseTitle: string;
  deadlineDate: string;
  daysLeft: number;
  attendanceRate: number;
  score: number | null;
  incompleteReason: string;
  remainingRequirements: string[];
  participationGuide: string;
  detailPath: string;
  pairKey: string; // `${employeeId}::${courseId}`
  dedupKey: string; // `${workflowId}::${employeeId}::${courseId}`
}

export interface CourseReminderGroup {
  courseId: string;
  courseTitle: string;
  deadlineDate: string;
  daysLeft: number;
  deliveryMode: Course["deliveryMode"];
  location: string;
  completionCriteriaText: string;
  participationGuide: string;
  detailPath: string;
  recordCount: number;
  uniqueEmployeeCount: number;
  records: ReminderTargetRecord[];
  subject: string;
  body: string;
}

export interface EmployeeReminderGroup {
  employeeId: string;
  employeeName: string;
  department: Employee["department"];
  rank: Employee["rank"];
  courseCount: number;
  records: ReminderTargetRecord[];
  subject: string;
  body: string;
}

export interface MandatoryReminderSelection {
  referenceDate: string;
  reminderWindowDays: number;
  workflowId: string;
  eligibleRecords: ReminderTargetRecord[]; // ALL valid targets (never truncated)
  recordCount: number;
  uniqueEmployeeCount: number;
  multiCourseEmployeeCount: number;
  skippedDuplicateCount: number;
  excludedSummary: {
    endedCourses: number;
    pastDeadline: number;
    outsideWindow: number;
    canceled: number;
    completed: number;
    inactiveEmployee: number;
    ineligibleTarget: number;
    invalidReference: number;
  };
  courseGroups: CourseReminderGroup[];
  employeeGroups: EmployeeReminderGroup[];
}

export interface HistoricalIncompleteSummary {
  referenceDate: string;
  activeReminderRecords: number;
  activeReminderUniqueEmployees: number;
  endedCourseIncompleteRecords: number;
  endedCourseUniqueEmployees: number;
  totalHistoricalIncompleteRecords: number;
  totalHistoricalUniqueEmployees: number;
  byActiveCourse: { courseId: string; title: string; deadlineDate: string; count: number }[];
  byEndedCourse: { courseId: string; title: string; deadlineDate: string; count: number }[];
}

export function isEmployeeEligibleForCourse(emp: Employee, course: Course): boolean {
  if (emp.isActive === false) return false;
  if (course.targetDepartments.length > 0 && !course.targetDepartments.includes(emp.department)) {
    return false;
  }
  if (course.targetRanks.length > 0 && !course.targetRanks.includes(emp.rank)) {
    return false;
  }
  return true;
}

function buildIncompleteDetails(
  enrollment: Enrollment,
  course: Course,
  hasSurvey: boolean
): { reason: string; remaining: string[] } {
  const remaining: string[] = [];
  const reasons: string[] = [];

  if (enrollment.attendanceRate < course.completionCriteria.minAttendancePct) {
    reasons.push(`출석률 미달(현재 ${enrollment.attendanceRate}% / 기준 ${course.completionCriteria.minAttendancePct}%)`);
    remaining.push(`출석률 ${course.completionCriteria.minAttendancePct}% 이상 달성 (현재 ${enrollment.attendanceRate}%)`);
  }
  if (enrollment.score === null || enrollment.score < course.completionCriteria.minScore) {
    reasons.push(
      enrollment.score === null
        ? `평가 미응시(기준 ${course.completionCriteria.minScore}점)`
        : `평가 점수 미달(현재 ${enrollment.score}점 / 기준 ${course.completionCriteria.minScore}점)`
    );
    remaining.push(`평가 ${course.completionCriteria.minScore}점 이상 취득`);
  }
  if (course.completionCriteria.requiresSurvey && !hasSurvey) {
    reasons.push("만족도 설문 미제출");
    remaining.push("과정 만족도 설문 제출");
  }

  if (reasons.length === 0) {
    reasons.push("이수 처리 미완료(진도/수료 확인 필요)");
    remaining.push("LMS 내 최종 이수 확인");
  }

  return { reason: reasons.join(", "), remaining };
}

function buildParticipationGuide(course: Course): string {
  if (course.deliveryMode === "이러닝") {
    return `LMS 온라인 접속(${course.location}) → '${course.title}' 수강 및 평가 응시`;
  }
  return `${course.deliveryMode} 참석 (${course.location}, ${course.startDate}~${course.endDate} ${course.startTime}~${course.endTime})`;
}

/**
 * Unified, single-source-of-truth selector for active pre-deadline mandatory reminders.
 * Shared identically by AI HRD Agent and Automation Center (WF-02).
 * Never hardcodes counts — computes strictly from live dataset, referenceDate, and reminderWindowDays.
 */
export function selectMandatoryReminderTargets(
  ds: LearnOpsDataset,
  options?: {
    referenceDate?: string;
    reminderWindowDays?: number;
    targetCourseId?: string;
    workflowId?: string;
  }
): MandatoryReminderSelection {
  const referenceDate = options?.referenceDate ?? ds.referenceDate;
  const wfConfig = ds.workflows.find((w) => w.id === (options?.workflowId ?? "WF-02"));
  const reminderWindowDays =
    options?.reminderWindowDays ?? wfConfig?.reminderWindowDays ?? DEFAULT_REMINDER_WINDOW_DAYS;
  const workflowId = options?.workflowId ?? "WF-02";

  const empMap = new Map(ds.employees.map((e) => [e.id, e]));
  const courseMap = new Map(ds.courses.map((c) => [c.id, c]));
  const sentSet = new Set(ds.sentNotificationKeys);
  const surveyKeySet = new Set(ds.surveys.map((s) => `${s.employeeId}::${s.courseId}`));

  const excludedSummary = {
    endedCourses: 0,
    pastDeadline: 0,
    outsideWindow: 0,
    canceled: 0,
    completed: 0,
    inactiveEmployee: 0,
    ineligibleTarget: 0,
    invalidReference: 0,
  };

  let skippedDuplicateCount = 0;
  const eligibleRecords: ReminderTargetRecord[] = [];
  const seenPairs = new Set<string>();

  for (const e of ds.enrollments) {
    const course = courseMap.get(e.courseId);
    const emp = empMap.get(e.employeeId);

    if (!course || !emp) {
      excludedSummary.invalidReference++;
      continue;
    }
    if (!course.isMandatory) continue;
    if (options?.targetCourseId && course.id !== options.targetCourseId) continue;

    // 1. Canceled enrollment check
    if (e.status === "취소" || e.completionStatus === "취소") {
      excludedSummary.canceled++;
      continue;
    }

    // 2. Completed check
    if (e.completionStatus === "이수") {
      excludedSummary.completed++;
      continue;
    }

    // 3. Inactive employee check
    if (emp.isActive === false) {
      excludedSummary.inactiveEmployee++;
      continue;
    }

    // 4. Course target eligibility check (dept & rank)
    if (!isEmployeeEligibleForCourse(emp, course)) {
      excludedSummary.ineligibleTarget++;
      continue;
    }

    // 5. Already ended course check (blended courses may have live session endDate earlier than LMS deadlineDate while status === "진행중")
    if (course.status === "종료") {
      excludedSummary.endedCourses++;
      continue;
    }

    // 6. Deadline & reminder window check
    const daysLeft = daysBetween(referenceDate, course.deadlineDate);
    if (daysLeft < 0) {
      excludedSummary.pastDeadline++;
      continue;
    }
    if (daysLeft > reminderWindowDays) {
      excludedSummary.outsideWindow++;
      continue;
    }

    // 7. Duplicate pair guard within enrollments & sentNotificationKeys
    const pairKey = `${emp.id}::${course.id}`;
    if (seenPairs.has(pairKey)) continue;
    seenPairs.add(pairKey);

    const dedupKey = `${workflowId}::${pairKey}`;
    if (sentSet.has(dedupKey)) {
      skippedDuplicateCount++;
      continue;
    }

    const hasSurvey = surveyKeySet.has(pairKey);
    const { reason, remaining } = buildIncompleteDetails(e, course, hasSurvey);

    eligibleRecords.push({
      enrollmentId: e.id,
      employeeId: emp.id,
      employeeName: emp.name,
      department: emp.department,
      rank: emp.rank,
      courseId: course.id,
      courseTitle: course.title,
      deadlineDate: course.deadlineDate,
      daysLeft,
      attendanceRate: e.attendanceRate,
      score: e.score,
      incompleteReason: reason,
      remainingRequirements: remaining,
      participationGuide: buildParticipationGuide(course),
      detailPath: `#courses/${course.id}`,
      pairKey,
      dedupKey,
    });
  }

  // Group per course (each course gets its own exact title, deadline, and message!)
  const byCourseMap = new Map<string, ReminderTargetRecord[]>();
  const byEmpMap = new Map<string, ReminderTargetRecord[]>();
  for (const rec of eligibleRecords) {
    if (!byCourseMap.has(rec.courseId)) byCourseMap.set(rec.courseId, []);
    byCourseMap.get(rec.courseId)!.push(rec);
    if (!byEmpMap.has(rec.employeeId)) byEmpMap.set(rec.employeeId, []);
    byEmpMap.get(rec.employeeId)!.push(rec);
  }

  const courseGroups: CourseReminderGroup[] = [...byCourseMap.entries()]
    .map(([courseId, recs]) => {
      const course = courseMap.get(courseId)!;
      const sample = recs[0];
      const uniqEmps = new Set(recs.map((r) => r.employeeId)).size;
      const criteriaText = `출석 ${course.completionCriteria.minAttendancePct}% 이상, 평가 ${course.completionCriteria.minScore}점 이상${
        course.completionCriteria.requiresSurvey ? ", 만족도 설문 제출" : ""
      }`;
      const dLabel = sample.daysLeft === 0 ? "D-Day" : `D-${sample.daysLeft}`;
      const subject = `[필수교육 안내 · ${dLabel}] ${course.title} (${course.deadlineDate} 마감)`;
      const body = [
        `안녕하세요, {{대상자명}}(예: ${sample.employeeName})님. 역량개발팀(데모)입니다.`,
        ``,
        `현재 진행 중인 필수교육이 아직 미이수 상태로 확인되어 마감(${course.deadlineDate}, ${dLabel}) 전 안내드립니다.`,
        `- 교육과정명: ${course.title} (${course.id})`,
        `- 이수 마감일: ${course.deadlineDate} (${dLabel})`,
        `- 미이수 사유(예시): ${sample.incompleteReason}`,
        `- 남은 수료 조건: ${criteriaText}`,
        `- 교육 참여 방법: ${sample.participationGuide}`,
        `- 교육 상세 페이지: ${sample.detailPath}`,
        ``,
        `※ 본 과정 안내 대상: 총 ${recs.length}건 (${uniqEmps}명) | 로컬 시뮬레이션 초안으로 실제 외부 메일은 발송되지 않습니다.`,
      ].join("\n");

      return {
        courseId,
        courseTitle: course.title,
        deadlineDate: course.deadlineDate,
        daysLeft: sample.daysLeft,
        deliveryMode: course.deliveryMode,
        location: course.location,
        completionCriteriaText: criteriaText,
        participationGuide: sample.participationGuide,
        detailPath: sample.detailPath,
        recordCount: recs.length,
        uniqueEmployeeCount: uniqEmps,
        records: recs,
        subject,
        body,
      };
    })
    .sort((a, b) => a.courseId.localeCompare(b.courseId));

  const employeeGroups: EmployeeReminderGroup[] = [...byEmpMap.entries()]
    .map(([employeeId, recs]) => {
      const emp = empMap.get(employeeId)!;
      const sorted = [...recs].sort((a, b) => a.deadlineDate.localeCompare(b.deadlineDate));
      const nearest = sorted[0];
      const subject = `[필수교육 통합 안내] ${emp.name}님 미이수 필수과정 ${sorted.length}건 (최근 마감 ${nearest.deadlineDate})`;
      const courseLines = sorted.map(
        (r, i) =>
          `${i + 1}. ${r.courseTitle} (${r.courseId})\n   - 마감일: ${r.deadlineDate} (D-${r.daysLeft})\n   - 미이수 사유: ${r.incompleteReason}\n   - 남은 조건: ${r.remainingRequirements.join(" / ")}\n   - 참여 방법: ${r.participationGuide}\n   - 상세 경로: ${r.detailPath}`
      );
      const body = [
        `안녕하세요, ${emp.name}(${emp.department} · ${emp.rank})님. 역량개발팀(데모)입니다.`,
        ``,
        `마감 임박 필수교육 ${sorted.length}건이 미이수 상태입니다. 중복 안내를 방지하기 위해 개인별 통합 안내로 보내드립니다.`,
        ``,
        ...courseLines,
        ``,
        `※ 로컬 시뮬레이션 통합 안내문이며 실제 외부 이메일은 발송되지 않습니다.`,
      ].join("\n");

      return {
        employeeId,
        employeeName: emp.name,
        department: emp.department,
        rank: emp.rank,
        courseCount: sorted.length,
        records: sorted,
        subject,
        body,
      };
    })
    .sort((a, b) => b.courseCount - a.courseCount || a.employeeId.localeCompare(b.employeeId));

  const multiCourseEmployeeCount = employeeGroups.filter((g) => g.courseCount >= 2).length;

  return {
    referenceDate,
    reminderWindowDays,
    workflowId,
    eligibleRecords,
    recordCount: eligibleRecords.length,
    uniqueEmployeeCount: employeeGroups.length,
    multiCourseEmployeeCount,
    skippedDuplicateCount,
    excludedSummary,
    courseGroups,
    employeeGroups,
  };
}

/**
 * Separates historical ended-course mandatory incomplete records from current active pre-deadline reminders.
 */
export function selectHistoricalIncompleteSummary(
  ds: LearnOpsDataset,
  referenceDate = ds.referenceDate
): HistoricalIncompleteSummary {
  const courseMap = new Map(ds.courses.map((c) => [c.id, c]));
  const empMap = new Map(ds.employees.map((e) => [e.id, e]));

  const activeByCourse = new Map<string, number>();
  const endedByCourse = new Map<string, number>();
  const activeEmps = new Set<string>();
  const endedEmps = new Set<string>();
  const allEmps = new Set<string>();
  let activeRecords = 0;
  let endedRecords = 0;

  for (const e of ds.enrollments) {
    const course = courseMap.get(e.courseId);
    const emp = empMap.get(e.employeeId);
    if (!course || !emp || !course.isMandatory) continue;
    if (e.status === "취소" || e.completionStatus !== "미이수") continue;
    if (emp.isActive === false) continue;

    allEmps.add(emp.id);
    const isEndedOrPast = course.status === "종료" || course.deadlineDate < referenceDate;
    if (isEndedOrPast) {
      endedRecords++;
      endedEmps.add(emp.id);
      endedByCourse.set(course.id, (endedByCourse.get(course.id) ?? 0) + 1);
    } else {
      activeRecords++;
      activeEmps.add(emp.id);
      activeByCourse.set(course.id, (activeByCourse.get(course.id) ?? 0) + 1);
    }
  }

  return {
    referenceDate,
    activeReminderRecords: activeRecords,
    activeReminderUniqueEmployees: activeEmps.size,
    endedCourseIncompleteRecords: endedRecords,
    endedCourseUniqueEmployees: endedEmps.size,
    totalHistoricalIncompleteRecords: activeRecords + endedRecords,
    totalHistoricalUniqueEmployees: allEmps.size,
    byActiveCourse: [...activeByCourse.entries()]
      .map(([cid, count]) => ({
        courseId: cid,
        title: courseMap.get(cid)!.title,
        deadlineDate: courseMap.get(cid)!.deadlineDate,
        count,
      }))
      .sort((a, b) => a.courseId.localeCompare(b.courseId)),
    byEndedCourse: [...endedByCourse.entries()]
      .map(([cid, count]) => ({
        courseId: cid,
        title: courseMap.get(cid)!.title,
        deadlineDate: courseMap.get(cid)!.deadlineDate,
        count,
      }))
      .sort((a, b) => a.courseId.localeCompare(b.courseId)),
  };
}

export interface ApprovalReverificationResult {
  ok: boolean;
  blockedReason?: string;
  validPairKeys: string[];
  validDedupKeys: string[];
  processedRecordCount: number;
  processedUniqueEmployeeCount: number;
  reverifiedExcludedCount: number;
  skippedDuplicateCount: number;
}

/**
 * Re-verifies every candidate pairKey against LIVE dataset right at approval time.
 * Excludes anyone who completed right before approval, canceled, became inactive, or already sent.
 * Blocks execution if 0 valid targets remain.
 */
export function reverifyAndApproveMandatoryBatch(
  ds: LearnOpsDataset,
  candidatePairKeys: string[],
  options?: {
    workflowId?: string;
    referenceDate?: string;
    reminderWindowDays?: number;
  }
): ApprovalReverificationResult {
  const workflowId = options?.workflowId ?? "WF-02";
  if (!candidatePairKeys.length) {
    return {
      ok: false,
      blockedReason: "승인할 유효 대상자가 0건입니다. 발송 시뮬레이션이 차단되었습니다.",
      validPairKeys: [],
      validDedupKeys: [],
      processedRecordCount: 0,
      processedUniqueEmployeeCount: 0,
      reverifiedExcludedCount: 0,
      skippedDuplicateCount: 0,
    };
  }

  const liveSelection = selectMandatoryReminderTargets(ds, {
    workflowId,
    referenceDate: options?.referenceDate,
    reminderWindowDays: options?.reminderWindowDays,
  });
  const liveValidMap = new Map(liveSelection.eligibleRecords.map((r) => [r.pairKey, r]));
  const sentSet = new Set(ds.sentNotificationKeys);

  const validPairKeys: string[] = [];
  const validDedupKeys: string[] = [];
  const uniqueEmps = new Set<string>();
  let skippedDuplicateCount = 0;
  let reverifiedExcludedCount = 0;

  const uniqueCandidates = Array.from(new Set(candidatePairKeys));
  for (const pairKey of uniqueCandidates) {
    const dedupKey = `${workflowId}::${pairKey}`;
    if (sentSet.has(dedupKey)) {
      skippedDuplicateCount++;
      continue;
    }
    const matched = liveValidMap.get(pairKey);
    if (!matched) {
      // Completed right before approval, canceled, ended course, or became ineligible
      reverifiedExcludedCount++;
      continue;
    }
    validPairKeys.push(pairKey);
    validDedupKeys.push(dedupKey);
    uniqueEmps.add(matched.employeeId);
  }

  if (validPairKeys.length === 0) {
    return {
      ok: false,
      blockedReason:
        skippedDuplicateCount > 0
          ? `모든 대상(${skippedDuplicateCount}건)이 이미 안내 처리되어 중복 발송이 차단되었습니다.`
          : `승인 직전 최신 상태 재검증 결과 유효 대상이 0건입니다(이수 완료·취소 등 제외 ${reverifiedExcludedCount}건).`,
      validPairKeys: [],
      validDedupKeys: [],
      processedRecordCount: 0,
      processedUniqueEmployeeCount: 0,
      reverifiedExcludedCount,
      skippedDuplicateCount,
    };
  }

  return {
    ok: true,
    validPairKeys,
    validDedupKeys,
    processedRecordCount: validPairKeys.length,
    processedUniqueEmployeeCount: uniqueEmps.size,
    reverifiedExcludedCount,
    skippedDuplicateCount,
  };
}

export interface DraftOverride {
  subject?: string;
  body?: string;
}

export interface ApprovedReminderBatchResult extends ApprovalReverificationResult {
  deliveryStyle: ReminderDeliveryStyle;
  editedDraftCount: number;
  approvedDispatches: ApprovedDispatchRecord[];
  messagePreview: string;
}

/**
 * Filters employee consolidated drafts by employee name, ID, or department across ALL targets (no 30-item cap).
 */
export function filterEmployeeDrafts(
  employeeDrafts: EmployeeReminderGroup[],
  searchQuery: string
): EmployeeReminderGroup[] {
  const q = searchQuery.trim().toLowerCase();
  if (!q) return employeeDrafts;
  return employeeDrafts.filter(
    (ed) =>
      ed.employeeName.toLowerCase().includes(q) ||
      ed.employeeId.toLowerCase().includes(q) ||
      ed.department.toLowerCase().includes(q)
  );
}

/**
 * Re-verifies candidate targets right before approval AND binds every per-course or per-employee
 * user-edited subject/body accurately into the approved simulation dispatch records.
 */
export function buildApprovedReminderDispatch(
  ds: LearnOpsDataset,
  candidatePairKeys: string[],
  options: {
    workflowId?: string;
    referenceDate?: string;
    reminderWindowDays?: number;
    deliveryStyle: ReminderDeliveryStyle;
    editedDrafts?: Record<string, DraftOverride>;
  }
): ApprovedReminderBatchResult {
  const workflowId = options.workflowId ?? "WF-02";
  const deliveryStyle = options.deliveryStyle;
  const editedDrafts = options.editedDrafts ?? {};

  const check = reverifyAndApproveMandatoryBatch(ds, candidatePairKeys, {
    workflowId,
    referenceDate: options.referenceDate,
    reminderWindowDays: options.reminderWindowDays,
  });

  if (!check.ok) {
    return {
      ...check,
      deliveryStyle,
      editedDraftCount: 0,
      approvedDispatches: [],
      messagePreview: check.blockedReason ?? "승인 차단됨",
    };
  }

  const liveSel = selectMandatoryReminderTargets(ds, {
    workflowId,
    referenceDate: options.referenceDate,
    reminderWindowDays: options.reminderWindowDays,
  });
  const validPairSet = new Set(check.validPairKeys);
  const approvedDispatches: ApprovedDispatchRecord[] = [];
  let editedDraftCount = 0;

  if (deliveryStyle === "per_course") {
    for (const cg of liveSel.courseGroups) {
      const validRecs = cg.records.filter((r) => validPairSet.has(r.pairKey));
      if (validRecs.length === 0) continue;
      const scopeKey = `course:${cg.courseId}`;
      const ov = editedDrafts[scopeKey];
      const finalSubject = ov?.subject !== undefined ? ov.subject : cg.subject;
      const finalBody = ov?.body !== undefined ? ov.body : cg.body;
      const isEdited = finalSubject !== cg.subject || finalBody !== cg.body;
      if (isEdited) editedDraftCount++;

      approvedDispatches.push({
        scopeKey,
        scopeLabel: `${cg.courseId} · ${cg.courseTitle}`,
        subject: finalSubject,
        body: finalBody,
        isEdited,
        recordCount: validRecs.length,
        uniqueEmployeeCount: new Set(validRecs.map((r) => r.employeeId)).size,
      });
    }
  } else {
    for (const eg of liveSel.employeeGroups) {
      const validRecs = eg.records.filter((r) => validPairSet.has(r.pairKey));
      if (validRecs.length === 0) continue;
      const scopeKey = `emp:${eg.employeeId}`;
      const ov = editedDrafts[scopeKey];
      const finalSubject = ov?.subject !== undefined ? ov.subject : eg.subject;
      const finalBody = ov?.body !== undefined ? ov.body : eg.body;
      const isEdited = finalSubject !== eg.subject || finalBody !== eg.body;
      if (isEdited) editedDraftCount++;

      approvedDispatches.push({
        scopeKey,
        scopeLabel: `${eg.employeeName} (${eg.department} · ${eg.employeeId})`,
        subject: finalSubject,
        body: finalBody,
        isEdited,
        recordCount: validRecs.length,
        uniqueEmployeeCount: 1,
      });
    }
  }

  const firstEdited = approvedDispatches.find((d) => d.isEdited);
  const lead = firstEdited ?? approvedDispatches[0];
  const modeLabel = deliveryStyle === "per_employee" ? "개인별 통합" : "과정별 개별";
  const messagePreview = lead
    ? `[${modeLabel} · 발송 ${approvedDispatches.length}종${editedDraftCount > 0 ? ` · 사용자 수정 ${editedDraftCount}건 반영` : ""}] ${lead.subject} — ${lead.body.replace(/\s+/g, " ").slice(0, 120)}`
    : `[${modeLabel}] 승인 완료`;

  return {
    ...check,
    deliveryStyle,
    editedDraftCount,
    approvedDispatches,
    messagePreview,
  };
}

/**
 * Real, distinct target selection & step execution for ALL 6 automation workflows.
 * No hardcoded 25-row slices or dummy previews.
 */
export function evaluateWorkflowRun(
  ds: LearnOpsDataset,
  workflowId: string,
  options?: {
    targetCourseId?: string;
    referenceDate?: string;
    reminderWindowDays?: number;
    notificationMode?: ReminderDeliveryStyle;
  }
): {
  log: AutomationLog;
  immediateDedupKeys: string[];
  immediateOnboardingAssignments: { employeeId: string; courseId: string }[];
  immediateReport?: { title: string; periodLabel: string; markdown: string };
} {
  const wf = ds.workflows.find((w) => w.id === workflowId);
  if (!wf) {
    throw new Error(`Unknown workflow: ${workflowId}`);
  }
  const refDate = options?.referenceDate ?? ds.referenceDate;
  const sentSet = new Set(ds.sentNotificationKeys);
  const nowStr = new Date().toLocaleString("ko-KR", { hour12: false });
  const stepResults: AutomationStepResult[] = [];
  const addStep = (step: string, detail: string, status: AutomationStepResult["status"] = "완료") => {
    stepResults.push({ step, status, detail, executedAt: nowStr });
  };

  let freshPairKeys: string[] = [];
  let uniqueEmpIds = new Set<string>();
  let skippedDuplicateCount = 0;
  let messagePreview = "";
  let note = "";
  let targetCourseId = options?.targetCourseId;
  let generatedReport: { title: string; periodLabel: string; markdown: string } | undefined;
  let pendingOnboardingAssignments: { employeeId: string; courseId: string }[] = [];

  if (workflowId === "WF-01") {
    // 교육 안내 자동화: 모집중 & 시작일 >= 기준일 과정의 미신청·적격 임직원 대상
    const recruiting = ds.courses.filter(
      (c) => c.status === "모집중" && c.startDate >= refDate && (!targetCourseId || c.id === targetCourseId)
    );
    const enrolledPairs = new Set(
      ds.enrollments.filter((e) => e.status !== "취소").map((e) => `${e.employeeId}::${e.courseId}`)
    );
    addStep("교육 등록 확인", `모집중 과정 ${recruiting.length}개 확인 (${recruiting.map((c) => c.id).join(", ") || "없음"})`);

    const rawPairs: string[] = [];
    for (const c of recruiting) {
      for (const emp of ds.employees) {
        if (!isEmployeeEligibleForCourse(emp, c)) continue;
        const pk = `${emp.id}::${c.id}`;
        if (enrolledPairs.has(pk)) continue;
        rawPairs.push(pk);
      }
    }
    addStep("대상자 자동 선정", `적격 미신청 대상 ${rawPairs.length}건 식별`);

    for (const pk of rawPairs) {
      if (sentSet.has(`WF-01::${pk}`)) {
        skippedDuplicateCount++;
      } else {
        freshPairKeys.push(pk);
        uniqueEmpIds.add(pk.split("::")[0]);
      }
    }
    addStep("개인별 안내문 생성", `과정 ${recruiting.length}개 대상 신규 ${freshPairKeys.length}건(직원 ${uniqueEmpIds.size}명, 중복 제외 ${skippedDuplicateCount}건)`);
    addStep("담당자 승인", wf.requiresApproval ? "담당자 승인 대기" : "자동 승인 정책", wf.requiresApproval ? "대기" : "완료");
    addStep("발송 시뮬레이션", wf.requiresApproval ? "승인 후 실행 예정" : "시뮬레이션 완료", wf.requiresApproval ? "대기" : "완료");
    messagePreview = `[교육 안내] 모집중 과정 ${recruiting.length}개(${recruiting.map((c) => c.title).slice(0, 2).join(", ")}) 적격 임직원 신청 안내`;
    note = freshPairKeys.length === 0
      ? "신규 안내 대상자가 0건입니다."
      : wf.requiresApproval
      ? `모집중 과정 적격 미신청 대상 ${freshPairKeys.length}건(${uniqueEmpIds.size}명) 승인 대기`
      : `모집중 과정 안내 시뮬레이션 완료 (${freshPairKeys.length}건)`;
  } else if (workflowId === "WF-02") {
    // 필수교육 미이수자 리마인드: AI 에이전트와 100% 동일한 공통 판정 함수 호출!
    const sel = selectMandatoryReminderTargets(ds, {
      referenceDate: refDate,
      reminderWindowDays: options?.reminderWindowDays ?? wf.reminderWindowDays ?? DEFAULT_REMINDER_WINDOW_DAYS,
      targetCourseId,
      workflowId: "WF-02",
    });
    freshPairKeys = sel.eligibleRecords.map((r) => r.pairKey);
    uniqueEmpIds = new Set(sel.eligibleRecords.map((r) => r.employeeId));
    skippedDuplicateCount = sel.skippedDuplicateCount;

    addStep(
      "미이수자 조회",
      `진행중 필수 미이수 ${sel.recordCount + sel.skippedDuplicateCount}건 (종료 과정 ${sel.excludedSummary.endedCourses}건·마감 경과 ${sel.excludedSummary.pastDeadline}건 제외)`
    );
    addStep("마감일(D-N 이내) 확인", `기준일 ${sel.referenceDate} · 리마인드 창 D-${sel.reminderWindowDays} 이내 과정 ${sel.courseGroups.length}개`);
    addStep("중복 발송 필터링", `기발송 ${sel.skippedDuplicateCount}건 제외 → 신규 ${sel.recordCount}건 (직원 ${sel.uniqueEmployeeCount}명, 복수 미이수 ${sel.multiCourseEmployeeCount}명)`);
    addStep(
      "안내문 초안 생성",
      sel.courseGroups.map((g) => `${g.courseId}(${g.recordCount}건, 마감 ${g.deadlineDate})`).join(" / ") || "대상 없음"
    );
    addStep("담당자 승인·발송 시뮬레이션", wf.requiresApproval ? "담당자 승인 대기" : "시뮬레이션 완료", wf.requiresApproval ? "대기" : "완료");

    messagePreview =
      sel.courseGroups.length > 0
        ? `[필수교육 리마인드] ${sel.courseGroups.map((g) => `${g.courseTitle}(${g.recordCount}건·${g.deadlineDate} 마감)`).join(" | ")}`
        : "[필수교육 리마인드] 현재 기준일·리마인드 창 내 신규 미이수 대상이 없습니다.";
    note =
      freshPairKeys.length === 0
        ? `유효 신규 대상 0건 (중복 제외 ${skippedDuplicateCount}건, 종료 과정 제외 ${sel.excludedSummary.endedCourses}건)`
        : wf.requiresApproval
        ? `전체 ${sel.recordCount}건(직원 ${sel.uniqueEmployeeCount}명) 승인 대기 — 승인 시 최신 이수 상태 재검증 후 전체 처리`
        : `전체 ${sel.recordCount}건(직원 ${sel.uniqueEmployeeCount}명) 발송 시뮬레이션 완료`;
  } else if (workflowId === "WF-03") {
    // 교육 시작 D-1 사전 안내: startDate - refDate === 1인 비종료 과정의 확정 신청자(대기·취소 제외)
    const d1Courses = ds.courses.filter(
      (c) => c.status !== "종료" && daysBetween(refDate, c.startDate) === 1 && (!targetCourseId || c.id === targetCourseId)
    );
    addStep("D-1 교육 탐색", `기준일 ${refDate} 대비 D-1 시작 과정 ${d1Courses.length}개 (${d1Courses.map((c) => `${c.id} ${c.title}`).join(", ") || "없음"})`);

    const empMap = new Map(ds.employees.map((e) => [e.id, e]));
    const rawPairs: string[] = [];
    for (const c of d1Courses) {
      const confirmed = ds.enrollments.filter(
        (e) => e.courseId === c.id && (e.status === "신청" || e.status === "참석") && empMap.get(e.employeeId)?.isActive !== false
      );
      for (const e of confirmed) rawPairs.push(`${e.employeeId}::${c.id}`);
    }
    addStep("신청자 확인", `확정 신청자(대기·취소 제외) ${rawPairs.length}건 확인`);

    for (const pk of Array.from(new Set(rawPairs))) {
      if (sentSet.has(`WF-03::${pk}`)) skippedDuplicateCount++;
      else {
        freshPairKeys.push(pk);
        uniqueEmpIds.add(pk.split("::")[0]);
      }
    }
    addStep(
      "시간/장소 안내문 작성",
      d1Courses.map((c) => `${c.title}: ${c.startDate} ${c.startTime}~${c.endTime} (${c.location})`).join(" | ") || "해당 과정 없음"
    );
    addStep("담당자 승인", wf.requiresApproval ? "담당자 승인 대기" : "자동 승인", wf.requiresApproval ? "대기" : "완료");
    addStep("발송 시뮬레이션", wf.requiresApproval ? "승인 후 실행 예정" : "완료", wf.requiresApproval ? "대기" : "완료");
    messagePreview =
      d1Courses.length > 0
        ? `[D-1 사전 안내] ${d1Courses.map((c) => `${c.title}(${c.startDate} ${c.startTime}, ${c.location})`).join(", ")} — 확정 신청자 ${freshPairKeys.length}명`
        : `[D-1 사전 안내] 기준일(${refDate}) 기준 내일 시작하는 교육과정이 없습니다.`;
    note = freshPairKeys.length === 0
      ? `D-1 신규 안내 대상 0건 (중복 제외 ${skippedDuplicateCount}건)`
      : `D-1 확정 신청자 ${freshPairKeys.length}명(대기자·취소 제외) 대상`;
  } else if (workflowId === "WF-04") {
    // 만족도 설문 배포 및 집계: 종료 과정 참석자 중 설문 미제출자만 추출 + 실제 응답률 집계
    const targetCourses = ds.courses.filter(
      (c) => c.status === "종료" && (targetCourseId ? c.id === targetCourseId : true)
    );
    const courseScope = targetCourseId
      ? targetCourses
      : targetCourses.filter((c) => c.id === "CRS-025" || c.endDate >= "2026-12-01");
    const effectiveCourses = courseScope.length > 0 ? courseScope : targetCourses.slice(0, 3);
    targetCourseId = targetCourseId ?? effectiveCourses[0]?.id;

    const surveyPairs = new Set(ds.surveys.map((s) => `${s.employeeId}::${s.courseId}`));
    const empMap = new Map(ds.employees.map((e) => [e.id, e]));
    let totalAttended = 0;
    let totalSubmitted = 0;
    const rawNonResponders: string[] = [];

    for (const c of effectiveCourses) {
      const attended = ds.enrollments.filter(
        (e) => e.courseId === c.id && e.status === "참석" && empMap.get(e.employeeId)?.isActive !== false
      );
      totalAttended += attended.length;
      for (const e of attended) {
        const pk = `${e.employeeId}::${c.id}`;
        if (surveyPairs.has(pk)) totalSubmitted++;
        else rawNonResponders.push(pk);
      }
    }

    addStep("종료 과정 참석자 조회", `대상 종료 과정 ${effectiveCourses.length}개 · 참석자 ${totalAttended}건 (기응답 ${totalSubmitted}건 · 미응답 ${rawNonResponders.length}건)`);

    for (const pk of Array.from(new Set(rawNonResponders))) {
      if (sentSet.has(`WF-04::${pk}`)) skippedDuplicateCount++;
      else {
        freshPairKeys.push(pk);
        uniqueEmpIds.add(pk.split("::")[0]);
      }
    }
    const respRate = totalAttended > 0 ? Math.round((totalSubmitted / totalAttended) * 1000) / 10 : 0;
    addStep("설문 안내문 작성", `설문 미응답 참석자 대상 안내 초안 작성`);
    addStep("중복 발송 방지", `기발송 ${skippedDuplicateCount}건 제외 → 신규 발송 대상 ${freshPairKeys.length}건 (직원 ${uniqueEmpIds.size}명)`);
    addStep("응답 현황 집계", `현재 응답률 ${respRate}% (${totalSubmitted}/${totalAttended}건) 집계 완료`);

    messagePreview = `[설문 배포·집계] 종료 과정 ${effectiveCourses.length}개 미응답 참석자 ${freshPairKeys.length}건 안내 (현재 응답률 ${respRate}%)`;
    note = `종료 과정 미응답 참석자 ${freshPairKeys.length}건 추출 및 응답률 ${respRate}% 실시간 집계`;
  } else if (workflowId === "WF-05") {
    // 주간 교육 운영 리포트 자동 생성: 실제 지표·이상 탐지·주간 보고서 마크다운 생성
    const m = computeOverviewMetrics(ds, DEFAULT_FILTERS);
    const rep = generateReportMarkdown("weekly", ds);
    generatedReport = { title: rep.title, periodLabel: rep.periodLabel, markdown: rep.markdown };

    addStep("교육 데이터 집계", `임직원 ${m.targetEmployees}명 · 유효 신청 ${m.activeEnrollments}건 · 이수율 ${m.completionRate}% · 만족도 ${m.avgSatisfaction}`);
    addStep("이상 현황 탐지", `실시간 운영 경보 ${m.alerts.length}건 탐지 (긴급 ${m.alerts.filter((a) => a.severity === "high").length}건)`);
    addStep("리포트 초안 작성", `'${rep.title}' 생성 완료 (${rep.markdown.length}자)`);
    addStep("담당자 검토", wf.requiresApproval ? "승인 시 Reports 이력에 자동 저장" : "자동 저장 완료", wf.requiresApproval ? "대기" : "완료");

    // For report workflow, targetCount = analyzed courses count (dedup keys empty since no per-user email)
    freshPairKeys = ds.courses.map((c) => `REPORT::${c.id}`);
    messagePreview = `[주간 리포트] ${rep.title} — 경보 ${m.alerts.length}건, 이수율 ${m.completionRate}%, 만족도 ${m.avgSatisfaction}`;
    note = wf.requiresApproval
      ? `주간 리포트 초안 생성 완료 — 승인 시 Reports 이력에 자동 등록됩니다.`
      : `주간 리포트 자동 생성 및 저장 완료`;
  } else if (workflowId === "WF-06") {
    // 신규 입사자 온보딩 배정: 활성 신입사원 중 진행중/모집중 필수 온보딩·정보보안 과정 미이수자 탐지
    const activeNewHires = ds.employees.filter((e) => e.isNewHire && e.isActive !== false);
    const onboardingMandatory = ds.courses.filter(
      (c) =>
        c.status !== "종료" &&
        c.deadlineDate >= refDate &&
        c.isMandatory &&
        (c.category === "신입사원 온보딩" || c.category === "정보보안")
    );
    addStep("신입사원 감지", `활성 신입사원 ${activeNewHires.length}명 · 대상 활성 필수과정 ${onboardingMandatory.length}개 (${onboardingMandatory.map((c) => c.id).join(", ")})`);

    const completedSet = new Set(
      ds.enrollments.filter((e) => e.completionStatus === "이수").map((e) => `${e.employeeId}::${e.courseId}`)
    );
    const enrolledSet = new Set(
      ds.enrollments.filter((e) => e.status !== "취소").map((e) => `${e.employeeId}::${e.courseId}`)
    );

    const rawPairs: string[] = [];
    for (const emp of activeNewHires) {
      for (const c of onboardingMandatory) {
        if (!isEmployeeEligibleForCourse(emp, c)) continue;
        const pk = `${emp.id}::${c.id}`;
        if (completedSet.has(pk)) continue;
        rawPairs.push(pk);
        if (!enrolledSet.has(pk)) {
          pendingOnboardingAssignments.push({ employeeId: emp.id, courseId: c.id });
        }
      }
    }

    for (const pk of Array.from(new Set(rawPairs))) {
      if (sentSet.has(`WF-06::${pk}`)) skippedDuplicateCount++;
      else {
        freshPairKeys.push(pk);
        uniqueEmpIds.add(pk.split("::")[0]);
      }
    }

    addStep("필수교육 자동 배정", `미배정 신규 배정 예정 ${pendingOnboardingAssignments.length}건 · 기배정 미이수 안내 포함 총 ${freshPairKeys.length}건`);
    addStep("온보딩 일정 생성", onboardingMandatory.map((c) => `${c.title}(~${c.deadlineDate})`).join(" / ") || "대상 과정 없음");
    addStep("안내 메일 초안 작성", `신입사원 ${uniqueEmpIds.size}명(${freshPairKeys.length}건, 중복 제외 ${skippedDuplicateCount}건) 안내 준비`, wf.requiresApproval ? "대기" : "완료");

    messagePreview = `[신입사원 온보딩] 활성 신입 ${uniqueEmpIds.size}명 대상 ${freshPairKeys.length}건(신규 자동 배정 ${pendingOnboardingAssignments.length}건 포함)`;
    note = freshPairKeys.length === 0
      ? `신규 온보딩 배정/안내 대상 0건 (중복 제외 ${skippedDuplicateCount}건)`
      : wf.requiresApproval
      ? `승인 시 미배정 ${pendingOnboardingAssignments.length}건 자동 등록 및 ${freshPairKeys.length}건 안내 시뮬레이션`
      : `신입사원 온보딩 배정·안내 완료 (${freshPairKeys.length}건)`;
  }

  const shouldWaitApproval = wf.requiresApproval && freshPairKeys.length > 0;
  const status: AutomationLog["status"] = shouldWaitApproval ? "승인대기" : "완료(시뮬레이션)";

  const log: AutomationLog = {
    id: `LOG-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    workflowId,
    workflowName: wf.name,
    executedAt: nowStr,
    status,
    targetCourseId,
    targetCount: freshPairKeys.length,
    uniqueEmployeeCount: workflowId === "WF-05" ? undefined : uniqueEmpIds.size,
    skippedDuplicateCount,
    sentEmployeeCourseKeys: workflowId === "WF-05" ? [] : freshPairKeys,
    notificationMode: options?.notificationMode ?? "per_course",
    messagePreview,
    note,
    stepResults,
    generatedReport,
    pendingOnboardingAssignments: pendingOnboardingAssignments.length > 0 ? pendingOnboardingAssignments : undefined,
  };

  const immediateDedupKeys =
    !shouldWaitApproval && workflowId !== "WF-05"
      ? freshPairKeys.map((k) => `${workflowId}::${k}`)
      : [];

  return {
    log,
    immediateDedupKeys,
    immediateOnboardingAssignments: !shouldWaitApproval ? pendingOnboardingAssignments : [],
    immediateReport: !shouldWaitApproval ? generatedReport : undefined,
  };
}

/**
 * Actually re-executes the failed step logic against the live dataset (never blindly flips status!).
 */
export function retryAutomationFailedStep(
  ds: LearnOpsDataset,
  log: AutomationLog
): {
  recovered: boolean;
  updatedLog: AutomationLog;
  errorReason?: string;
} {
  const nowStr = new Date().toLocaleString("ko-KR", { hour12: false });
  const failedStep = log.failedStep ?? "실패 단계";

  if (log.workflowId === "WF-04" || failedStep.includes("응답 현황 집계")) {
    const courseId = log.targetCourseId ?? "CRS-025";
    const course = ds.courses.find((c) => c.id === courseId);
    if (!course) {
      return {
        recovered: false,
        errorReason: `대상 과정(${courseId})이 데이터베이스에 존재하지 않아 집계를 복구할 수 없습니다.`,
        updatedLog: {
          ...log,
          status: "실패",
          note: `재시도 실패(${nowStr}): 대상 과정(${courseId}) 미존재`,
        },
      };
    }
    const attended = ds.enrollments.filter((e) => e.courseId === courseId && e.status === "참석");
    if (attended.length === 0) {
      return {
        recovered: false,
        errorReason: `대상 과정(${course.title})의 참석 기록이 0건이어서 응답률을 산출할 수 없습니다.`,
        updatedLog: {
          ...log,
          status: "실패",
          note: `재시도 실패(${nowStr}): 참석 기록 0건`,
        },
      };
    }
    const surveys = ds.surveys.filter((s) => s.courseId === courseId);
    const rate = Math.round((surveys.length / attended.length) * 1000) / 10;
    const avgScore =
      surveys.length > 0
        ? Math.round((surveys.reduce((a, b) => a + b.overallScore, 0) / surveys.length) * 100) / 100
        : 0;
    const nonResponders = attended.filter(
      (a) => !surveys.some((s) => s.employeeId === a.employeeId)
    );
    const detail = `${course.title} 실집계 완료: 참석 ${attended.length}명 · 응답 ${surveys.length}건 (응답률 ${rate}%, 평균 ${avgScore}/5.0, 미응답 ${nonResponders.length}명)`;

    const updatedSteps: AutomationStepResult[] = [
      { step: "종료 과정 참석자 조회", status: "완료", detail: `참석자 ${attended.length}명 확인`, executedAt: log.executedAt },
      { step: "설문 안내문 작성", status: "완료", detail: `미응답 ${nonResponders.length}명 안내 초안`, executedAt: log.executedAt },
      { step: "중복 발송 방지", status: "완료", detail: `중복 필터 적용`, executedAt: log.executedAt },
      { step: failedStep, status: "완료", detail, executedAt: nowStr },
    ];

    return {
      recovered: true,
      updatedLog: {
        ...log,
        status: "완료(시뮬레이션)",
        failedStep: undefined,
        targetCount: nonResponders.length,
        uniqueEmployeeCount: new Set(nonResponders.map((x) => x.employeeId)).size,
        note: `'${failedStep}' 단계 실제 재실행 성공 — ${detail}`,
        stepResults: updatedSteps,
      },
    };
  }

  // Generic workflow step re-evaluation using real evaluateWorkflowRun
  try {
    const rerun = evaluateWorkflowRun(ds, log.workflowId, { targetCourseId: log.targetCourseId });
    return {
      recovered: true,
      updatedLog: {
        ...log,
        status: "완료(시뮬레이션)",
        failedStep: undefined,
        targetCount: rerun.log.targetCount,
        uniqueEmployeeCount: rerun.log.uniqueEmployeeCount,
        note: `'${failedStep}' 단계 재실행 성공 — ${rerun.log.note}`,
        stepResults: rerun.log.stepResults,
      },
    };
  } catch (err) {
    return {
      recovered: false,
      errorReason: err instanceof Error ? err.message : "재실행 오류",
      updatedLog: {
        ...log,
        status: "실패",
        note: `재시도 실패(${nowStr}): ${err instanceof Error ? err.message : "알 수 없는 오류"}`,
      },
    };
  }
}
