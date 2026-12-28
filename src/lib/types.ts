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
  type: "daily" | "weekly" | "monthly" | "course" | "onboarding";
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
  | "courses"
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
  referenceDate: string; // 2026-12-28
  isSynthetic: true;
  employees: Employee[];
  courses: Course[];
  enrollments: Enrollment[];
  surveys: SurveyResponse[];
  workflows: AutomationWorkflow[];
  automationLogs: AutomationLog[];
  savedReports: SavedReport[];
  sentNotificationKeys: string[]; // `${workflowId}::${employeeId}::${courseId}`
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
