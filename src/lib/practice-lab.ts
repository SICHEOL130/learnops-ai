import {
  Course,
  Department,
  LearnOpsDataset,
  PracticeRubricResult,
  PracticeSubmission,
  PracticeSubmissionFlags,
  PracticeTask,
  Rank,
} from "./types";

/**
 * Returns all courses linked to a practice task (many-to-many):
 * includes both task.relatedCourseId AND any course whose linkedPracticeTaskIds includes task.id.
 */
export function getLinkedCoursesForTask(task: PracticeTask, courses: Course[]): Course[] {
  const seen = new Set<string>();
  const out: Course[] = [];
  for (const c of courses) {
    if (c.id === task.relatedCourseId || (c.linkedPracticeTaskIds ?? []).includes(task.id)) {
      if (!seen.has(c.id)) {
        seen.add(c.id);
        out.push(c);
      }
    }
  }
  // Prefer newly registered / non-ended courses first so learners see active linked courses clearly
  return out.sort((a, b) => (a.status === "종료" ? 1 : 0) - (b.status === "종료" ? 1 : 0));
}

/**
 * Returns all practice tasks linked to a specific course.
 */
export function getLinkedTasksForCourse(course: Course, tasks: PracticeTask[]): PracticeTask[] {
  const idSet = new Set(course.linkedPracticeTaskIds ?? []);
  return tasks.filter((t) => t.relatedCourseId === course.id || idSet.has(t.id));
}

/**
 * Resolves which courseId & enrollment status should be saved when an employee submits a practice task.
 * - If requestedCourseId is provided and linked to this task (or valid course), uses it.
 * - Otherwise prefers a linked course in which the employee has an active (non-canceled) enrollment
 *   (preferring non-ended / newly registered courses).
 * - Falls back to task.relatedCourseId and marks enrollmentStatusAtSubmit clearly as "자율실습(미배정)"
 *   if the employee is not enrolled in the resolved course.
 */
export function resolvePracticeSubmissionContext(
  ds: LearnOpsDataset,
  taskId: string,
  employeeId: string,
  requestedCourseId?: string
): {
  courseId: string;
  enrollmentStatusAtSubmit: "배정·수강중" | "자율실습(미배정)";
  linkedCourses: Course[];
  enrolledLinkedCourses: Course[];
} {
  const task = ds.practiceTasks.find((t) => t.id === taskId);
  if (!task) {
    return {
      courseId: requestedCourseId ?? "",
      enrollmentStatusAtSubmit: "자율실습(미배정)",
      linkedCourses: [],
      enrolledLinkedCourses: [],
    };
  }
  const linkedCourses = getLinkedCoursesForTask(task, ds.courses);
  const activeEnrCourseIds = new Set(
    ds.enrollments
      .filter((e) => e.employeeId === employeeId && e.status !== "취소")
      .map((e) => e.courseId)
  );
  const enrolledLinkedCourses = linkedCourses.filter((c) => activeEnrCourseIds.has(c.id));

  let resolvedCourseId = task.relatedCourseId;
  if (requestedCourseId && ds.courses.some((c) => c.id === requestedCourseId)) {
    resolvedCourseId = requestedCourseId;
  } else if (enrolledLinkedCourses.length > 0) {
    // Prefer an active (non-ended) newly linked course if enrolled
    const preferred =
      enrolledLinkedCourses.find((c) => c.status !== "종료" && (c.linkedPracticeTaskIds ?? []).includes(task.id)) ??
      enrolledLinkedCourses.find((c) => c.status !== "종료") ??
      enrolledLinkedCourses[0];
    resolvedCourseId = preferred.id;
  }

  const isEnrolled = activeEnrCourseIds.has(resolvedCourseId);
  return {
    courseId: resolvedCourseId,
    enrollmentStatusAtSubmit: isEnrolled ? "배정·수강중" : "자율실습(미배정)",
    linkedCourses,
    enrolledLinkedCourses,
  };
}

/**
 * Pure helper to build a new PracticeSubmission linked to the employee's actual participating course.
 * Shared by LearnOpsContext and tests so no test has to bypass production submission logic.
 */
export function buildPracticeSubmissionRecord(
  ds: LearnOpsDataset,
  taskId: string,
  employeeId: string,
  submissionText: string,
  requestedCourseId?: string
): PracticeSubmission | null {
  const task = ds.practiceTasks.find((t) => t.id === taskId);
  if (!task) return null;
  const ctx = resolvePracticeSubmissionContext(ds, taskId, employeeId, requestedCourseId);
  const prevAttempts = ds.practiceSubmissions.filter(
    (s) => s.taskId === taskId && s.employeeId === employeeId && s.courseId === ctx.courseId
  ).length;
  const ev = evaluatePracticeSubmission(task, submissionText);
  return {
    id: `SUB-LIVE-${Date.now()}-${prevAttempts + 1}`,
    taskId,
    employeeId,
    courseId: ctx.courseId,
    enrollmentStatusAtSubmit: ctx.enrollmentStatusAtSubmit,
    attemptNumber: prevAttempts + 1,
    submittedAt: ds.referenceDate,
    submissionText,
    totalScore: ev.totalScore,
    maxScore: ev.maxScore,
    itemScores: ev.itemScores,
    overallFeedback: ev.overallFeedback,
    improvementTips: ev.improvementTips,
    mistakeTags: ev.mistakeTags,
    flags: ev.flags,
    needsAdminReview: ev.needsAdminReview,
    adminReviewed: false,
    adminApprovedForCompetency: false,
    isSimulated: false,
    dataSource: "직접입력",
  };
}

export interface PracticeEvaluationResult {
  totalScore: number;
  maxScore: number;
  itemScores: PracticeRubricResult[];
  overallFeedback: string[];
  improvementTips: string[];
  mistakeTags: string[];
  flags: PracticeSubmissionFlags;
  needsAdminReview: boolean;
  evaluationScopeNote: string;
}

const PII_PATTERNS: { label: string; regex: RegExp }[] = [
  { label: "주민등록번호 패턴", regex: /\b\d{6}-[1-4]\d{6}\b/ },
  { label: "휴대전화 번호 패턴", regex: /\b01[016789]-\d{3,4}-\d{4}\b/ },
  { label: "외부 이메일 직접 노출", regex: /[a-zA-Z0-9._%+-]+@(?!demo-learnops\.local|example\.com)[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/ },
  { label: "계좌/카드번호 의심 패턴", regex: /\b\d{4}-\d{4}-\d{4}-\d{4}\b/ },
];

const CONTRADICTION_PAIRS: { label: string; a: RegExp; b: RegExp }[] = [
  { label: "분량 지시 상충(매우 짧게 vs 매우 길게)", a: /(100자 이내|한 줄로|3줄 이내|50자 이하)/, b: /(3페이지 이상|10페이지|2000자 이상|매우 길게|최대한 장문)/ },
  { label: "용어 기준 상충(전문용어 금지 vs 전문용어만 사용)", a: /(전문\s*용어\s*(금지|쓰지|사용하지))/, b: /(전문\s*용어만|학술\s*용어로만)/ },
  { label: "개인정보 기준 상충(그대로 포함 vs 비식별화)", a: /(개인정보(를|도)?\s*(그대로|전부|실명 그대로)\s*(포함|출력|입력))/, b: /(비식별|마스킹|익명|개인정보\s*(제외|금지|삭제))/ },
  { label: "형식 지시 상충(표만 사용 vs 표 금지)", a: /(표\s*형식으로만|반드시\s*표로만)/, b: /(표\s*(없이|금지|사용하지))/ },
  { label: "추측 기준 상충(임의 추측 요구 vs 추측 금지)", a: /(없는\s*내용(도|은)?\s*(임의로|자유롭게)\s*추측해서\s*채워)/, b: /(추측\s*금지|임의\s*생성\s*금지)/ },
];

function detectRepetition(text: string): { isRepetitive: boolean; detail: string } {
  const cleaned = text.trim();
  const tokens = cleaned
    .toLowerCase()
    .replace(/[^\w가-힣\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2);
  if (tokens.length < 6) {
    return { isRepetitive: false, detail: "" };
  }
  const unique = new Set(tokens);
  const ttr = unique.size / tokens.length;

  // Check consecutive identical token streaks or single token dominating > 35%
  const freq = new Map<string, number>();
  let maxConsec = 1;
  let curConsec = 1;
  for (let i = 0; i < tokens.length; i++) {
    freq.set(tokens[i], (freq.get(tokens[i]) ?? 0) + 1);
    if (i > 0 && tokens[i] === tokens[i - 1]) {
      curConsec++;
      if (curConsec > maxConsec) maxConsec = curConsec;
    } else {
      curConsec = 1;
    }
  }
  const topFreq = Math.max(...freq.values());
  const topShare = topFreq / tokens.length;

  // Repeated character sequences like "ㅋㅋㅋㅋㅋㅋ" or "aaaaaa"
  const charSpam = /(.)\1{6,}/.test(cleaned);

  if (charSpam || maxConsec >= 4 || topShare >= 0.35 || (tokens.length >= 12 && ttr < 0.32)) {
    return {
      isRepetitive: true,
      detail: `의미 없는 반복 입력 감지(고유 어휘 비율 ${Math.round(ttr * 100)}%, 최다 반복 점유 ${Math.round(topShare * 100)}%)`,
    };
  }
  return { isRepetitive: false, detail: "" };
}

/**
 * Deterministic rule + rubric evaluation engine for AI Practice Lab.
 * Explicitly avoids awarding high scores for mere keyword stuffing:
 * checks structure, required elements, relevance, repetition, contradictions,
 * PII exposure, and verification criteria, while flagging semantic items for human review.
 */
export function evaluatePracticeSubmission(
  task: PracticeTask,
  submissionText: string
): PracticeEvaluationResult {
  const text = submissionText.trim();
  const lower = text.toLowerCase();
  const compactLen = text.replace(/\s+/g, "").length;
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  const tooShort = compactLen < 45;
  const repCheck = detectRepetition(text);
  const piiMatches = PII_PATTERNS.filter((p) => p.regex.test(text));
  const piiDetected = piiMatches.length > 0;
  const contradictions = CONTRADICTION_PAIRS.filter((c) => c.a.test(text) && c.b.test(text));
  const contradictory = contradictions.length > 0;

  // Relevance check against task keywords & required elements
  const kwHits = task.relevanceKeywords.filter((kw) => lower.includes(kw.toLowerCase())).length;
  const reqHits = task.requiredElements.filter((el) =>
    el.patterns.some((p) => lower.includes(p.toLowerCase()))
  );
  const reqRatio = task.requiredElements.length > 0 ? reqHits.length / task.requiredElements.length : 0;
  const irrelevant = kwHits === 0 && reqHits.length === 0;

  // Structural richness indicators (prevent keyword-only stuffing)
  const hasSectionHeaders = /(\[[^\]]+\]|^#+\s|^\d+[.)]\s|^-\s)/m.test(text);
  const hasMultiLineStructure = lines.length >= 4;
  const hasSpecificity = compactLen >= 160;
  const structureMultiplier =
    hasSectionHeaders && hasMultiLineStructure && hasSpecificity
      ? 1.0
      : hasMultiLineStructure && compactLen >= 90
      ? 0.85
      : 0.6;

  const criterionMatchers: Record<
    string,
    { signals: RegExp[]; missingTag: string; missingTip: string }
  > = {
    purpose: {
      signals: [/(목적|목표|역할|대상|위해|작성하세요|설계|도출|분류)/, /(기대|효과|해결|안내|추출|정리|수립)/],
      missingTag: "업무 목적·범위 불명확",
      missingTip: "프롬프트 상단에 [역할]과 [목적] 섹션을 분리해 달성하려는 업무 목표를 한 문장으로 명확히 지정하세요.",
    },
    context: {
      signals: [/(배경|상황|대상|부서|독자|시점|트리거|단계|흐름|톤|비전공|신입|임원)/, /(일정|현황|환경|기준일|과정|회의|면담)/],
      missingTag: "상황·배경 정보 부족",
      missingTip: "수신자 특성(비개발 직군·임원·신입 등), 업무 시점, 조직 맥락을 [배경/상황] 항목에 구체적으로 추가하세요.",
    },
    inputData: {
      signals: [/(입력|데이터|자료|컬럼|필드|스키마|시트|변수|\{\{)/, /(원문|항목|수치|목록|csv|excel|예시|마감일|식별)/],
      missingTag: "입력 데이터 구조 불명확",
      missingTip: "제공된 자료의 핵심 필드·변수({{...}}) 또는 컬럼 구조를 [입력 데이터] 영역에 명시하세요.",
    },
    outputFormat: {
      signals: [/(출력|형식|표|테이블|목차|섹션|json|체크리스트|항목|단계|템플릿|제목)/, /(이내|글자|줄|번호|컬럼|구분|구조)/],
      missingTag: "출력 형식 미지정",
      missingTip: "표 컬럼, 목차 번호, 분량 제한, 체크리스트 등 원하는 산출물 구조를 [출력 형식]으로 구체화하세요.",
    },
    constraints: {
      signals: [/(제약|금지|제외|예외|주의|중복|차단|누락|미지정|추측|iferror|0명|오류)/, /(않|말고|대신|한계|편향|단정)/],
      missingTag: "제약조건·예외 처리 누락",
      missingTip: "임의 추측 금지, 미지정 항목 표기, 중복 방지·0건 차단 등 예외 처리 규칙을 [제약조건]에 명시하세요.",
    },
    verification: {
      signals: [/(검증|검수|대조|확인|팩트|원본|샘플|검산|로그|감사|리뷰)/, /(담당자|최종|승인|일치|정확성|책임)/],
      missingTag: "결과물 검증 기준 누락",
      missingTip: "원본 데이터 대조, 샘플 검산, 담당자 최종 승인 등 [검증 기준] 절차를 반드시 추가하세요.",
    },
    security: {
      signals: [/(개인정보|보안|비식별|마스킹|가명|익명|기밀|대외비|권한|bcc|숨은참조)/, /(제외|금지|유출|보호|외부|제한|삭제)/],
      missingTag: "개인정보·보안 고려 부족",
      missingTip: "개인정보 비식별화·기밀 입력 금지·숨은참조(BCC)·권한 제한 등 [보안 원칙]을 명시하세요.",
    },
  };

  const itemScores: PracticeRubricResult[] = [];
  const mistakeTags: string[] = [];
  const improvementTips: string[] = [];
  let missingVerification = false;

  for (const rub of task.rubric) {
    const m = criterionMatchers[rub.id];
    const sigHits = m ? m.signals.filter((r) => r.test(text)).length : 0;
    const baseRatio = sigHits === 2 ? 0.92 : sigHits === 1 ? 0.58 : 0.12;

    let score = Math.round(rub.maxPoints * baseRatio * structureMultiplier);

    // Apply required-elements bonus/penalty to purpose & inputData
    if ((rub.id === "purpose" || rub.id === "inputData") && reqRatio < 0.5) {
      score = Math.min(score, Math.round(rub.maxPoints * 0.45));
    } else if ((rub.id === "purpose" || rub.id === "inputData") && reqRatio >= 0.75 && hasSectionHeaders) {
      score = Math.min(rub.maxPoints, score + 2);
    }

    let reason = "";
    if (irrelevant) {
      score = Math.min(score, Math.round(rub.maxPoints * 0.1));
      reason = "제출 내용이 현재 실습 과제의 주제·요구사항과 무관합니다.";
    } else if (repCheck.isRepetitive) {
      score = Math.min(score, Math.round(rub.maxPoints * 0.15));
      reason = repCheck.detail;
    } else if (tooShort) {
      score = Math.min(score, Math.round(rub.maxPoints * 0.25));
      reason = `입력 분량이 너무 짧아(${compactLen}자) 실무 적용 수준의 구체성을 판단하기 어렵습니다.`;
    } else if (rub.id === "security" && piiDetected) {
      score = 0;
      reason = `답안에 개인정보 의심 패턴(${piiMatches.map((x) => x.label).join(", ")})이 직접 포함되어 0점 처리되었습니다.`;
    } else if (rub.id === "constraints" && contradictory) {
      score = Math.min(score, Math.round(rub.maxPoints * 0.2));
      reason = `상충하는 지시사항 발견: ${contradictions.map((c) => c.label).join(", ")}.`;
    } else if (score >= Math.round(rub.maxPoints * 0.75)) {
      reason = `${rub.label} 기준을 구조적으로 잘 충족했습니다.${rub.requiresHumanReviewForSemantics ? " (의미·사실 타당성은 담당자 검토 권장)" : ""}`;
    } else {
      reason = `${rub.label} 요소가 불충분합니다. ${m?.missingTip ?? ""}`;
    }

    const met = score >= Math.round(rub.maxPoints * 0.7);
    if (!met && m) {
      mistakeTags.push(m.missingTag);
      improvementTips.push(m.missingTip);
    }
    if (rub.id === "verification" && !met) {
      missingVerification = true;
    }

    itemScores.push({
      rubricId: rub.id,
      label: rub.label,
      score: Math.max(0, Math.min(rub.maxPoints, score)),
      maxPoints: rub.maxPoints,
      met,
      reason,
      needsAdminReview: Boolean(rub.requiresHumanReviewForSemantics) || contradictory || irrelevant,
    });
  }

  let totalScore = itemScores.reduce((acc, it) => acc + it.score, 0);
  const maxScore = itemScores.reduce((acc, it) => acc + it.maxPoints, 0);

  // Strict hard caps for invalid/low-effort answers so keyword stuffing never scores high
  if (irrelevant) totalScore = Math.min(totalScore, 10);
  if (repCheck.isRepetitive) totalScore = Math.min(totalScore, 15);
  if (tooShort) totalScore = Math.min(totalScore, 22);

  const missingElements = task.requiredElements
    .filter((el) => !el.patterns.some((p) => lower.includes(p.toLowerCase())))
    .map((el) => el.label);

  const overallFeedback: string[] = [];
  if (irrelevant) {
    overallFeedback.push("과제와 무관한 답변으로 판정되었습니다. 과제의 업무 상황과 요구사항을 확인 후 다시 작성하세요.");
  } else if (repCheck.isRepetitive) {
    overallFeedback.push(`${repCheck.detail}. 의미 있는 업무 지시와 구조로 재작성하세요.`);
  } else if (tooShort) {
    overallFeedback.push(`답안 길이(${compactLen}자)가 부족합니다. 역할·입력·형식·제약·검증 항목을 포함해 구체적으로 작성하세요.`);
  } else {
    overallFeedback.push(
      `규칙 기반 Rubric 평가 결과 ${totalScore}/${maxScore}점입니다 (과제 필수 요소 ${reqHits.length}/${task.requiredElements.length}개 충족).`
    );
  }

  if (missingElements.length > 0 && !irrelevant) {
    overallFeedback.push(`누락된 과제 필수 요소: ${missingElements.join(", ")}`);
  }
  if (contradictory) {
    overallFeedback.push(`상충 지시사항 경고: ${contradictions.map((c) => c.label).join(", ")}`);
  }
  if (piiDetected) {
    overallFeedback.push(`개인정보 노출 경고: ${piiMatches.map((p) => p.label).join(", ")} — 실제 식별정보를 즉시 제거하세요.`);
  }
  if (!hasSectionHeaders && !tooShort && !irrelevant) {
    improvementTips.unshift("섹션 구분([목적], [입력 데이터], [출력 형식], [제약조건], [검증 기준])을 사용하면 실무 재현성이 크게 높아집니다.");
  }

  const needsAdminReview =
    itemScores.some((i) => i.needsAdminReview) || contradictory || piiDetected || totalScore >= 75;

  return {
    totalScore,
    maxScore,
    itemScores,
    overallFeedback,
    improvementTips: Array.from(new Set(improvementTips)).slice(0, 5),
    mistakeTags: Array.from(new Set(mistakeTags)),
    flags: {
      irrelevant,
      repetitive: repCheck.isRepetitive,
      contradictory,
      piiDetected,
      missingVerification,
      tooShort,
    },
    needsAdminReview,
    evaluationScopeNote:
      "로컬 규칙 기반 Rubric 평가 엔진 결과입니다(외부 LLM 미연동). 구조·필수요소·보안·모순 여부는 자동 검증하며, 문맥의 의미적 타당성과 사실 정확성은 '담당자 검토 필요' 항목으로 구분됩니다.",
  };
}

export interface PracticeAnalyticsSummary {
  totalSubmissions: number;
  enrolledSubmissions: number;
  selfDirectedSubmissions: number;
  uniqueParticipants: number;
  participationRate: number;
  avgFirstScore: number;
  avgRetryScore: number;
  avgImprovement: number;
  nonImprovingRetryCount: number;
  pendingAdminReviewCount: number;
  byDepartment: {
    department: Department;
    totalEmployees: number;
    participants: number;
    participationRate: number;
    avgScore: number;
  }[];
  byCourse: {
    courseId: string;
    title: string;
    enrolled: number;
    participants: number; // enrolled participants who submitted
    selfDirectedParticipants: number; // unenrolled learners who practiced autonomously
    participationRate: number; // enrolled participants / enrolled (never > 100%)
    avgScore: number;
    avgImprovement: number;
  }[];
  byTask: {
    taskId: string;
    title: string;
    category: string;
    difficulty: string;
    linkedCourseCount: number;
    attempts: number;
    uniqueLearners: number;
    avgFirstScore: number;
    avgLatestScore: number;
    completionRate: number;
  }[];
  weakRubricItems: { rubricId: string; label: string; avgPct: number; unmetCount: number }[];
  topMistakes: { tag: string; count: number; sharePct: number }[];
  contentImprovementSuggestions: string[];
}

export function summarizePracticeLabAnalytics(
  ds: LearnOpsDataset,
  filters?: {
    department?: Department | "전체";
    rank?: Rank | "전체";
    courseId?: string | "전체";
  }
): PracticeAnalyticsSummary {
  const deptFilter = filters?.department ?? "전체";
  const rankFilter = filters?.rank ?? "전체";
  const courseFilter = filters?.courseId ?? "전체";

  const empMap = new Map(ds.employees.map((e) => [e.id, e]));
  const courseMap = new Map(ds.courses.map((c) => [c.id, c]));
  const activeEmps = ds.employees.filter(
    (e) =>
      e.isActive !== false &&
      (deptFilter === "전체" || e.department === deptFilter) &&
      (rankFilter === "전체" || e.rank === rankFilter)
  );
  const scopedEmpIds = new Set(activeEmps.map((e) => e.id));

  const subs = (ds.practiceSubmissions ?? []).filter(
    (s) =>
      scopedEmpIds.has(s.employeeId) &&
      (courseFilter === "전체" || s.courseId === courseFilter)
  );
  const tasks = ds.practiceTasks ?? [];

  const activeEnrKeys = new Set(
    ds.enrollments.filter((e) => e.status !== "취소").map((e) => `${e.employeeId}::${e.courseId}`)
  );
  const isSubmissionEnrolled = (s: PracticeSubmission) =>
    s.enrollmentStatusAtSubmit
      ? s.enrollmentStatusAtSubmit === "배정·수강중"
      : activeEnrKeys.has(`${s.employeeId}::${s.courseId}`);

  const enrolledSubmissions = subs.filter(isSubmissionEnrolled).length;
  const selfDirectedSubmissions = subs.length - enrolledSubmissions;

  const uniqueParts = new Set(subs.map((s) => s.employeeId));

  // Pair first vs latest retry per (employeeId, courseId, taskId) — keeps different courses separate!
  const byEmpCourseTask = new Map<string, PracticeSubmission[]>();
  for (const s of subs) {
    const key = `${s.employeeId}::${s.courseId}::${s.taskId}`;
    if (!byEmpCourseTask.has(key)) byEmpCourseTask.set(key, []);
    byEmpCourseTask.get(key)!.push(s);
  }

  const firstScores: number[] = [];
  const retryScores: number[] = [];
  const pairedDeltas: number[] = [];
  let nonImprovingRetryCount = 0;

  for (const list of byEmpCourseTask.values()) {
    list.sort((a, b) => a.attemptNumber - b.attemptNumber);
    firstScores.push(list[0].totalScore);
    if (list.length >= 2) {
      const latest = list[list.length - 1];
      retryScores.push(latest.totalScore);
      const d = latest.totalScore - list[0].totalScore;
      pairedDeltas.push(d);
      if (d <= 0) nonImprovingRetryCount++;
    }
  }

  const mean1 = (arr: number[]) =>
    arr.length ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10 : 0;

  // By department
  const depts: Department[] = ["경영지원", "인사", "재무", "연구개발", "생산", "안전환경", "IT", "영업", "마케팅"];
  const byDepartment = depts
    .filter((d) => deptFilter === "전체" || d === deptFilter)
    .map((dept) => {
      const dEmps = activeEmps.filter((e) => e.department === dept);
      const dSubs = subs.filter((s) => empMap.get(s.employeeId)?.department === dept);
      const dParts = new Set(dSubs.map((s) => s.employeeId)).size;
      return {
        department: dept,
        totalEmployees: dEmps.length,
        participants: dParts,
        participationRate: dEmps.length ? Math.round((dParts / dEmps.length) * 1000) / 10 : 0,
        avgScore: mean1(dSubs.map((s) => s.totalScore)),
      };
    });

  // By course: include task.relatedCourseId, course.linkedPracticeTaskIds, and actual submission courseIds
  const linkedCourseIds = Array.from(
    new Set([
      ...tasks.map((t) => t.relatedCourseId),
      ...ds.courses.filter((c) => (c.linkedPracticeTaskIds?.length ?? 0) > 0).map((c) => c.id),
      ...subs.map((s) => s.courseId),
    ])
  ).filter((cid) => courseFilter === "전체" || cid === courseFilter);

  const byCourse = linkedCourseIds
    .map((cid) => {
      const c = courseMap.get(cid);
      const enrolledEmpSet = new Set(
        ds.enrollments
          .filter((e) => e.courseId === cid && e.status !== "취소" && scopedEmpIds.has(e.employeeId))
          .map((e) => e.employeeId)
      );
      const enrolled = enrolledEmpSet.size;
      const cSubs = subs.filter((s) => s.courseId === cid);
      const enrolledParts = new Set(
        cSubs.filter((s) => enrolledEmpSet.has(s.employeeId)).map((s) => s.employeeId)
      ).size;
      const selfDirectedParts = new Set(
        cSubs.filter((s) => !enrolledEmpSet.has(s.employeeId)).map((s) => s.employeeId)
      ).size;

      const cDeltas: number[] = [];
      const localMap = new Map<string, PracticeSubmission[]>();
      for (const s of cSubs) {
        const k = `${s.employeeId}::${s.taskId}`;
        if (!localMap.has(k)) localMap.set(k, []);
        localMap.get(k)!.push(s);
      }
      for (const l of localMap.values()) {
        l.sort((a, b) => a.attemptNumber - b.attemptNumber);
        if (l.length >= 2) cDeltas.push(l[l.length - 1].totalScore - l[0].totalScore);
      }
      return {
        courseId: cid,
        title: c?.title ?? cid,
        enrolled,
        participants: enrolledParts,
        selfDirectedParticipants: selfDirectedParts,
        participationRate: enrolled > 0 ? Math.min(100, Math.round((enrolledParts / enrolled) * 1000) / 10) : 0,
        avgScore: mean1(cSubs.map((s) => s.totalScore)),
        avgImprovement: mean1(cDeltas),
      };
    })
    .sort((a, b) => a.participationRate - b.participationRate);

  // By task
  const byTask = tasks.map((t) => {
    const tSubs = subs.filter((s) => s.taskId === t.id);
    const learners = new Set(tSubs.map((s) => s.employeeId));
    const first = tSubs.filter((s) => s.attemptNumber === 1);
    const latestByEmpCourse = new Map<string, PracticeSubmission>();
    for (const s of tSubs) {
      const k = `${s.employeeId}::${s.courseId}`;
      const prev = latestByEmpCourse.get(k);
      if (!prev || s.attemptNumber > prev.attemptNumber) latestByEmpCourse.set(k, s);
    }
    const latestArr = [...latestByEmpCourse.values()];
    const passed = latestArr.filter((s) => s.totalScore >= 70).length;
    return {
      taskId: t.id,
      title: t.title,
      category: t.category,
      difficulty: t.difficulty,
      linkedCourseCount: getLinkedCoursesForTask(t, ds.courses).length,
      attempts: tSubs.length,
      uniqueLearners: learners.size,
      avgFirstScore: mean1(first.map((s) => s.totalScore)),
      avgLatestScore: mean1(latestArr.map((s) => s.totalScore)),
      completionRate: latestArr.length ? Math.round((passed / latestArr.length) * 1000) / 10 : 0,
    };
  });

  // Rubric weakness
  const rubStats = new Map<string, { label: string; scoreSum: number; maxSum: number; unmet: number }>();
  const mistakeCount = new Map<string, number>();
  for (const s of subs) {
    for (const it of s.itemScores) {
      const cur = rubStats.get(it.rubricId) ?? { label: it.label, scoreSum: 0, maxSum: 0, unmet: 0 };
      cur.scoreSum += it.score;
      cur.maxSum += it.maxPoints;
      if (!it.met) cur.unmet++;
      rubStats.set(it.rubricId, cur);
    }
    for (const tag of s.mistakeTags ?? []) {
      mistakeCount.set(tag, (mistakeCount.get(tag) ?? 0) + 1);
    }
  }

  const weakRubricItems = [...rubStats.entries()]
    .map(([rubricId, v]) => ({
      rubricId,
      label: v.label,
      avgPct: v.maxSum > 0 ? Math.round((v.scoreSum / v.maxSum) * 1000) / 10 : 0,
      unmetCount: v.unmet,
    }))
    .sort((a, b) => a.avgPct - b.avgPct);

  const totalTags = [...mistakeCount.values()].reduce((a, b) => a + b, 0) || 1;
  const topMistakes = [...mistakeCount.entries()]
    .map(([tag, count]) => ({
      tag,
      count,
      sharePct: Math.round((count / totalTags) * 1000) / 10,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  const suggestions: string[] = [];
  if (weakRubricItems[0]) {
    suggestions.push(
      `가장 취약한 평가 항목은 '${weakRubricItems[0].label}'(평균 달성률 ${weakRubricItems[0].avgPct}%, 미충족 ${weakRubricItems[0].unmetCount}건)입니다. 강의안에 표준 템플릿 예제를 보강하세요.`
    );
  }
  if (nonImprovingRetryCount > 0) {
    suggestions.push(
      `재실습에도 점수가 개선되지 않은 사례가 ${nonImprovingRetryCount}건 확인되었습니다. 1:1 코칭 또는 입문 보충 실습 배정을 검토하세요.`
    );
  }
  const lowPart = byCourse.filter((c) => c.enrolled >= 15 && c.participationRate < 35);
  if (lowPart.length > 0) {
    suggestions.push(
      `실습 참여율이 35% 미만인 과정(${lowPart.slice(0, 2).map((c) => `${c.title} ${c.participationRate}%`).join(", ")})에 수료 연계 실습 미션을 도입하세요.`
    );
  }

  return {
    totalSubmissions: subs.length,
    enrolledSubmissions,
    selfDirectedSubmissions,
    uniqueParticipants: uniqueParts.size,
    participationRate: activeEmps.length ? Math.round((uniqueParts.size / activeEmps.length) * 1000) / 10 : 0,
    avgFirstScore: mean1(firstScores),
    avgRetryScore: mean1(retryScores),
    avgImprovement: mean1(pairedDeltas),
    nonImprovingRetryCount,
    pendingAdminReviewCount: subs.filter((s) => s.needsAdminReview && !s.adminReviewed).length,
    byDepartment,
    byCourse,
    byTask,
    weakRubricItems,
    topMistakes,
    contentImprovementSuggestions: suggestions,
  };
}
