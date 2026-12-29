export type UserRole = "admin" | "learner";

export type Department =
  | "경영지원"
  | "인사"
  | "재무"
  | "연구개발"
  | "생산"
  | "안전환경"
  | "IT"
  | "영업"
  | "마케팅";

export type Rank = "사원" | "선임" | "책임" | "수석" | "팀장";

export type CourseCategory =
  | "신입사원 온보딩"
  | "생성형 AI 활용"
  | "AI 에이전트 실습"
  | "데이터 분석/Excel"
  | "리더십"
  | "직무 역량 강화"
  | "정보보안"
  | "안전 및 윤리";

export type DeliveryMode = "오프라인" | "온라인 실시간" | "이러닝" | "블렌디드";
export type DifficultyLevel = "입문" | "초급" | "중급" | "고급";
export type ReminderDeliveryStyle = "per_course" | "per_employee";
export type DataEntrySource = "시드(가상)" | "자동모의생성" | "직접입력" | "업로드";
export type SimulationFilterMode = "all" | "exclude_auto_simulated" | "user_input_only";

// ──────────────────── 2.0 Competency / Skill Gap Types ────────────────────

export const COMPETENCY_LIST = [
  "생성형 AI 활용 능력",
  "프롬프트 설계",
  "AI 에이전트 활용",
  "업무 자동화",
  "데이터 분석",
  "Excel 활용",
  "데이터 시각화",
  "보고서 작성",
  "커뮤니케이션",
  "리더십",
  "문제 해결",
  "디지털 도구 활용",
] as const;

export type CompetencyName = (typeof COMPETENCY_LIST)[number];

export interface CompetencyTarget {
  id: string;
  department: Department;
  rank: Rank;
  competency: CompetencyName;
  targetScore: number; // 0-100
  importance: number; // 1-5 (job role importance)
  strategicPriority: number; // 1-5 (org strategic training priority)
}

export interface CompetencyAssessment {
  id: string;
  employeeId: string;
  period: string; // e.g., "2026-Q2", "2026-Q3", "2026-Q4"
  assessedDate: string; // YYYY-MM-DD
  scores: Partial<Record<CompetencyName, number>>; // missing keys = unassessed (NEVER treated as 0 or under-target!)
  source: "진단평가" | "관리자검토" | "실습근거반영";
  reviewerNote?: string;
}

export interface SkillGapWeights {
  gapScore: number; // default 30
  underTargetRatio: number; // default 25
  roleImportance: number; // default 20
  strategicPriority: number; // default 15
  completionDeficit: number; // default 10
}

export interface SkillGapAssignmentLog {
  id: string;
  createdAt: string;
  department: Department | "전체";
  competency: CompetencyName;
  courseId: string;
  courseTitle: string;
  targetEmployeeIds: string[];
  status: "승인대기" | "승인완료(모의배정)" | "반려";
  note: string;
}

// ──────────────────── 2.0 AI Practice Lab Types ────────────────────

export const PRACTICE_CATEGORIES = [
  "생성형 AI 기초 활용",
  "프롬프트 엔지니어링",
  "보고서 작성",
  "회의록 요약",
  "Excel 데이터 분석",
  "업무 이메일 작성",
  "반복 업무 자동화 기획",
  "AI 에이전트 설계",
  "리서치 및 자료 검증",
  "개인정보 및 정보보안",
  "신입사원 온보딩",
  "리더십 및 커뮤니케이션",
] as const;

export type PracticeCategory = (typeof PRACTICE_CATEGORIES)[number];

export type RubricCriterionKey =
  | "purpose"
  | "context"
  | "inputData"
  | "outputFormat"
  | "constraints"
  | "verification"
  | "security";

export interface PracticeRubricItem {
  id: RubricCriterionKey;
  label: string;
  maxPoints: number;
  description: string;
  requiresHumanReviewForSemantics?: boolean;
}

export interface PracticeRequiredElement {
  label: string;
  patterns: string[]; // at least one pattern required for element satisfaction
}

export interface PracticeTask {
  id: string; // PRC-01 ~ PRC-22
  title: string;
  category: PracticeCategory;
  purpose: string;
  scenario: string;
  providedMaterial: string;
  requirements: string[];
  estimatedMinutes: number;
  difficulty: DifficultyLevel;
  rubric: PracticeRubricItem[];
  referenceAnswer: string;
  learningPoints: string[];
  relatedCourseId: string;
  relatedCompetency: CompetencyName;
  relevanceKeywords: string[];
  requiredElements: PracticeRequiredElement[];
  securitySensitive: boolean;
}

export interface PracticeRubricResult {
  rubricId: RubricCriterionKey;
  label: string;
  score: number;
  maxPoints: number;
  met: boolean;
  reason: string;
  needsAdminReview: boolean;
}

export interface PracticeSubmissionFlags {
  irrelevant: boolean;
  repetitive: boolean;
  contradictory: boolean;
  piiDetected: boolean;
  missingVerification: boolean;
  tooShort: boolean;
}

export interface PracticeSubmission {
  id: string;
  taskId: string;
  employeeId: string;
  courseId: string;
  enrollmentStatusAtSubmit?: "배정·수강중" | "자율실습(미배정)";
  attemptNumber: number; // 1 = initial, 2+ = retry (scoped per employee x course x task)
  submittedAt: string; // YYYY-MM-DD
  submissionText: string;
  totalScore: number;
  maxScore: number;
  itemScores: PracticeRubricResult[];
  overallFeedback: string[];
  improvementTips: string[];
  mistakeTags: string[];
  flags: PracticeSubmissionFlags;
  needsAdminReview: boolean;
  adminReviewed: boolean;
  adminFeedbackOverride?: string;
  adminApprovedForCompetency?: boolean;
  isSimulated?: boolean;
  dataSource?: DataEntrySource;
}

// ──────────────────── 2.0 Learning Impact Analytics Types ────────────────────

export const UNAPPLIED_REASONS = [
  "실습 부족",
  "실제 업무와의 연관성 부족",
  "사용할 기회 부족",
  "업무 환경 및 사내 정책 제약",
  "추가 학습 필요",
  "지원 도구 부족",
] as const;

export type UnappliedReason = (typeof UNAPPLIED_REASONS)[number];

export interface PrePostAssessment {
  id: string;
  courseId: string;
  employeeId: string;
  preDate: string | null; // YYYY-MM-DD or null if learner skipped pre-test
  preScore: number | null; // 0-100
  postDate: string | null;
  postScore: number | null; // 0-100
  // AI & domain-specific diagnostic indicators (optional based on course category)
  preAiConfidence?: number | null; // 1-5
  postAiConfidence?: number | null; // 1-5
  preWeeklyAiFreq?: number | null; // times/week
  postWeeklyAiFreq?: number | null;
  prePromptSkill?: number | null; // 0-100
  postPromptSkill?: number | null;
  preAutomationExp?: boolean | null;
  postAutomationExp?: boolean | null;
  preTaskMinutes?: number | null; // repetitive task duration (minutes)
  postTaskMinutes?: number | null;
  preReportMinutes?: number | null; // report writing duration (minutes)
  postReportMinutes?: number | null;
  isSimulated?: boolean;
  dataSource?: DataEntrySource;
}

export interface FollowupSurvey {
  id: string;
  courseId: string;
  employeeId: string;
  checkpointDays: 7 | 30 | 90;
  submittedDate: string; // YYYY-MM-DD (MUST be >= course.endDate)
  appliedToWork: boolean;
  applicationScore: number; // 1-5
  weeklyAiUsageFreq?: number | null;
  aiExperienceActive?: boolean | null;
  weeklySavedMinutes?: number | null;
  continuedLearning: boolean;
  unappliedReasons: UnappliedReason[];
  applicationCase?: string;
  isSimulated?: boolean;
  dataSource?: DataEntrySource;
}

export interface FollowupTargetAssignment {
  id: string;
  courseId: string;
  courseTitle: string;
  checkpointDays: 7 | 30 | 90;
  createdAt: string;
  eligibleDate: string; // course.endDate + checkpointDays
  targetEmployeeIds: string[];
  status: "대기(시점미도래)" | "생성완료(발송시뮬레이션)";
  note: string;
}

// ──────────────────── Core 1.0 Types (100% Preserved + Optional 2.0 Links) ────────────────────

export interface Employee {
  id: string; // e.g., EMP-1001
  name: string;
  email: string; // virtual demo email only
  department: Department;
  rank: Rank;
  jobRole: string;
  joinDate: string; // YYYY-MM-DD
  isNewHire: boolean;
  isActive?: boolean; // defaults to true when omitted; false = inactive/retired/on-leave
  skills: string[];
  interests: CourseCategory[];
  learningGoal: string;
}

export interface Course {
  id: string; // e.g., CRS-001
  title: string;
  category: CourseCategory;
  description: string;
  instructor: string;
  deliveryMode: DeliveryMode;
  difficulty: DifficultyLevel;
  isMandatory: boolean;
  targetDepartments: Department[]; // empty = all
  targetRanks: Rank[]; // empty = all
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  deadlineDate: string; // YYYY-MM-DD (mandatory completion deadline)
  durationHours: number;
  capacity: number;
  location: string;
  completionCriteria: {
    minAttendancePct: number;
    minScore: number;
    requiresSurvey: boolean;
  };
  targetSkills: string[];
  linkedCompetencies?: CompetencyName[]; // 2.0 competency linkage
  linkedPracticeTaskIds?: string[]; // 2.0 many-to-many practice task linkage
  materials: string[];
  budgetAllocated: number; // KRW
  budgetActual: number; // KRW
  status: "모집중" | "진행중" | "종료";
  curriculum?: {
    slot: string;
    topic: string;
    minutes: number;
    activity: string;
  }[];
}

export type EnrollmentStatus = "신청" | "대기" | "참석" | "미참석(노쇼)" | "취소";
export type CompletionStatus = "이수" | "미이수" | "진행중" | "취소";

export interface Enrollment {
  id: string;
  employeeId: string;
  courseId: string;
  enrolledDate: string; // YYYY-MM-DD
  status: EnrollmentStatus;
  attendanceRate: number; // 0-100
  score: number | null; // 0-100 or null
  completionStatus: CompletionStatus;
  completedDate: string | null;
}

export type SurveyCategory =
  | "교육 난이도"
  | "실습 부족"
  | "교육 시간"
  | "강사 전달력"
  | "실무 활용성"
  | "교육 자료"
  | "교육 운영 및 편의성";

export interface SurveyResponse {
  id: string;
  courseId: string;
  employeeId: string; // hidden in learner view
  department: Department;
  submittedDate: string; // YYYY-MM-DD
  overallScore: number; // 1-5
  usefulnessScore: number; // 1-5
  instructorScore: number; // 1-5
  recommendScore: number; // 1-10
  comment: string;
  isSimulated?: boolean;
  dataSource?: DataEntrySource;
}

export interface AutomationStepResult {
  step: string;
  status: "완료" | "실패" | "대기";
  detail: string;
  executedAt: string;
}

export interface ApprovedDispatchRecord {
  scopeKey: string; // `course:${courseId}` or `emp:${employeeId}`
  scopeLabel: string; // course title or employee name (dept)
  subject: string;
  body: string;
  isEdited: boolean;
  recordCount: number;
  uniqueEmployeeCount: number;
}

export interface AutomationLog {
  id: string;
  workflowId: string;
  workflowName: string;
  executedAt: string;
  status: "완료(시뮬레이션)" | "승인대기" | "반려" | "실패";
  failedStep?: string;
  targetCourseId?: string;
  targetCount: number; // record count (employee x course)
  uniqueEmployeeCount?: number; // distinct employees
  skippedDuplicateCount: number;
  reverifiedExcludedCount?: number;
  sentEmployeeCourseKeys: string[]; // ALL valid `${employeeId}::${courseId}` keys (never truncated to preview)
  notificationMode?: ReminderDeliveryStyle;
  editedDraftCount?: number;
  approvedDispatches?: ApprovedDispatchRecord[];
  messagePreview: string;
  note: string;
  stepResults?: AutomationStepResult[];
  generatedReport?: {
    title: string;
    periodLabel: string;
    markdown: string;
  };
  pendingOnboardingAssignments?: { employeeId: string; courseId: string }[];
}

export interface AutomationWorkflow {
  id: string;
  name: string;
  description: string;
  triggerLabel: string;
  scheduleRule: string;
  enabled: boolean;
  requiresApproval: boolean;
  reminderWindowDays?: number; // configurable D-N window for WF-02
  steps: string[];
  lastRunAt: string | null;
  lastStatus: "정상" | "승인대기" | "실패" | "미실행";
}

export interface SavedReport {
  id: string;
  type:
    | "daily"
    | "weekly"
    | "monthly"
    | "course"
    | "onboarding"
    | "skill-gap"
    | "practice-lab"
    | "learning-impact";
  title: string;
  periodLabel: string;
  createdAt: string;
  contentMarkdown: string;
}

export interface AlertItem {
  id: string;
  severity: "high" | "medium" | "low";
  type:
    | "mandatory_deadline"
    | "low_enrollment"
    | "low_satisfaction"
    | "over_capacity"
    | "schedule_conflict"
    | "budget_overrun"
    | "low_survey_rate"
    | "new_hire_gap"
    | "repeat_noshow";
  title: string;
  description: string;
  metricValue: string;
  targetTab: AppTab;
  targetCourseId?: string;
  recommendedAction: string;
}

export type AppTab =
  | "overview"
  | "skill-gap"
  | "courses"
  | "practice-lab"
  | "learning-impact"
  | "agent"
  | "course-builder"
  | "recommendations"
  | "assistant"
  | "automation"
  | "surveys"
  | "reports"
  | "data-center";

export interface LearnOpsDataset {
  generatedAt: string;
  referenceDate: string; // 2026-12-28 (changeable in demo to verify +30/+90d checkpoints)
  isSynthetic: true;
  employees: Employee[];
  courses: Course[];
  enrollments: Enrollment[];
  surveys: SurveyResponse[];
  workflows: AutomationWorkflow[];
  automationLogs: AutomationLog[];
  savedReports: SavedReport[];
  sentNotificationKeys: string[]; // `${workflowId}::${employeeId}::${courseId}`
  // 2.0 Extended Data (linked via employeeId, courseId, taskId)
  competencyTargets: CompetencyTarget[];
  competencyAssessments: CompetencyAssessment[];
  skillGapWeights: SkillGapWeights;
  skillGapAssignments: SkillGapAssignmentLog[];
  practiceTasks: PracticeTask[];
  practiceSubmissions: PracticeSubmission[];
  prePostAssessments: PrePostAssessment[];
  followupSurveys: FollowupSurvey[];
  followupTargetAssignments: FollowupTargetAssignment[];
}

export interface FilterState {
  startDate: string;
  endDate: string;
  department: Department | "전체";
  rank: Rank | "전체";
  courseId: string | "전체";
  deliveryMode: DeliveryMode | "전체";
  mandatory: "전체" | "필수" | "선택";
}
