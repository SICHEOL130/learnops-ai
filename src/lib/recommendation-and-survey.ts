import { Course, Employee, Enrollment, SurveyCategory, SurveyResponse } from "./types";
import { timeToMinutes } from "./analytics";

export interface RecommendationItem {
  course: Course;
  totalScore: number;
  priority: "최우선" | "높음" | "권장" | "참고";
  reasons: string[];
  skillGap: string[];
  expectedOutcome: string;
  hasScheduleConflict: boolean;
  conflictWithCourseTitle?: string;
  scoreBreakdown: {
    mandatory: number;
    skillGap: number;
    roleFit: number;
    interestMatch: number;
    newHireBoost: number;
  };
}

export const RECOMMENDATION_WEIGHTS = {
  mandatory: 35,
  skillGap: 30,
  roleFit: 15,
  interestMatch: 12,
  newHireBoost: 8,
};

export function recommendCoursesForEmployee(
  employee: Employee,
  courses: Course[],
  enrollments: Enrollment[]
): {
  recommendations: RecommendationItem[];
  excludedCompletedCount: number;
  excludedClosedCount: number;
} {
  // Strictly scope to THIS employee's own enrollments (RBAC-safe)
  const myEnrollments = enrollments.filter(
    (e) => e.employeeId === employee.id && e.status !== "취소"
  );
  const completedIds = new Set(
    myEnrollments.filter((e) => e.completionStatus === "이수").map((e) => e.courseId)
  );
  const activeEnrolledCourses = courses.filter((c) =>
    myEnrollments.some((e) => e.courseId === c.id && e.completionStatus !== "이수" && c.status !== "종료")
  );
  const empSkillSet = new Set(employee.skills);

  let excludedCompletedCount = 0;
  let excludedClosedCount = 0;
  const recommendations: RecommendationItem[] = [];

  for (const course of courses) {
    if (completedIds.has(course.id)) {
      excludedCompletedCount++;
      continue;
    }
    if (course.status === "종료") {
      excludedClosedCount++;
      continue;
    }
    const deptOk = course.targetDepartments.length === 0 || course.targetDepartments.includes(employee.department);
    const rankOk = course.targetRanks.length === 0 || course.targetRanks.includes(employee.rank);
    if (!deptOk || !rankOk) continue;

    const skillGap = course.targetSkills.filter((sk) => !empSkillSet.has(sk));
    const isEnrolledIncomplete = myEnrollments.some(
      (e) => e.courseId === course.id && e.completionStatus === "미이수"
    );

    const mandatoryScore = course.isMandatory ? (isEnrolledIncomplete ? 35 : 30) : 0;
    const skillGapScore = course.targetSkills.length > 0
      ? Math.round((skillGap.length / course.targetSkills.length) * RECOMMENDATION_WEIGHTS.skillGap)
      : 0;
    const roleFitScore =
      course.targetDepartments.includes(employee.department) && course.targetRanks.includes(employee.rank)
        ? 15
        : course.targetDepartments.includes(employee.department)
        ? 11
        : 6;
    const interestMatchScore = employee.interests.includes(course.category) ? RECOMMENDATION_WEIGHTS.interestMatch : 0;
    const newHireBoostScore =
      employee.isNewHire && (course.category === "신입사원 온보딩" || course.difficulty === "입문")
        ? RECOMMENDATION_WEIGHTS.newHireBoost
        : 0;

    const totalScore = Math.min(
      100,
      mandatoryScore + skillGapScore + roleFitScore + interestMatchScore + newHireBoostScore
    );

    // Check schedule conflict against active enrolled courses
    let hasScheduleConflict = false;
    let conflictWithCourseTitle: string | undefined;
    if (course.deliveryMode !== "이러닝") {
      for (const enrolledC of activeEnrolledCourses) {
        if (enrolledC.id === course.id || enrolledC.deliveryMode === "이러닝") continue;
        const dateOverlap = course.startDate <= enrolledC.endDate && enrolledC.startDate <= course.endDate;
        const timeOverlap =
          timeToMinutes(course.startTime) < timeToMinutes(enrolledC.endTime) &&
          timeToMinutes(enrolledC.startTime) < timeToMinutes(course.endTime);
        if (dateOverlap && timeOverlap) {
          hasScheduleConflict = true;
          conflictWithCourseTitle = enrolledC.title;
          break;
        }
      }
    }

    const reasons: string[] = [];
    if (course.isMandatory) {
      reasons.push(isEnrolledIncomplete ? "배정된 필수교육 미이수 상태(우선 수료 필요)" : "직급/부서 필수 교육 대상");
    }
    if (skillGap.length > 0) {
      reasons.push(`미보유 역량(${skillGap.join(", ")}) 보완`);
    }
    if (employee.interests.includes(course.category)) {
      reasons.push(`관심 분야(${course.category}) 일치`);
    }
    if (employee.isNewHire && (course.category === "신입사원 온보딩" || course.difficulty === "입문")) {
      reasons.push("신규 입사자 적응 우선 과정");
    }
    if (reasons.length === 0) reasons.push(`${employee.department}·${employee.rank} 직무 연관 권장 과정`);

    const priority: RecommendationItem["priority"] =
      totalScore >= 70 || (course.isMandatory && isEnrolledIncomplete)
        ? "최우선"
        : totalScore >= 45
        ? "높음"
        : totalScore >= 25
        ? "권장"
        : "참고";

    recommendations.push({
      course,
      totalScore,
      priority,
      reasons,
      skillGap,
      expectedOutcome:
        skillGap.length > 0
          ? `${skillGap.join(", ")} 역량 기초·실무 적용 능력 확보`
          : `${course.category} 영역 현업 숙련도 심화`,
      hasScheduleConflict,
      conflictWithCourseTitle,
      scoreBreakdown: {
        mandatory: mandatoryScore,
        skillGap: skillGapScore,
        roleFit: roleFitScore,
        interestMatch: interestMatchScore,
        newHireBoost: newHireBoostScore,
      },
    });
  }

  recommendations.sort((a, b) => b.totalScore - a.totalScore);
  return { recommendations, excludedCompletedCount, excludedClosedCount };
}

const SURVEY_KEYWORDS: Record<SurveyCategory, string[]> = {
  "교육 난이도": ["난이도", "어려워", "어렵", "기초반", "심화반", "수준", "개념"],
  "실습 부족": ["실습", "예제", "워크숍", "직접 해", "이론 설명"],
  "교육 시간": ["시간", "짧아", "분할", "타이트", "질의응답", "길어"],
  "강사 전달력": ["강사", "전달력", "발표 속도", "읽는", "설명해", "피드백"],
  "실무 활용성": ["현업", "실무", "적용", "업무", "프롬프트", "수식"],
  "교육 자료": ["자료", "UI", "복습", "실습 파일", "가이드"],
  "교육 운영 및 편의성": ["운영", "안내", "강의장", "좌석", "네트워크", "수료 기준", "일정"],
};

export function classifySurveyComment(comment: string): SurveyCategory[] {
  const matched: SurveyCategory[] = [];
  for (const [cat, kws] of Object.entries(SURVEY_KEYWORDS) as [SurveyCategory, string[]][]) {
    if (kws.some((kw) => comment.includes(kw))) matched.push(cat);
  }
  return matched.length > 0 ? matched : ["교육 운영 및 편의성"];
}

export interface SurveyAnalysisResult {
  totalResponses: number;
  avgOverall: number;
  avgUsefulness: number;
  avgInstructor: number;
  avgRecommend: number;
  byCourse: {
    courseId: string;
    title: string;
    responses: number;
    attended: number;
    responseRate: number;
    avgOverall: number;
    avgUsefulness: number;
    avgRecommend: number;
  }[];
  byInstructor: {
    instructor: string;
    responses: number;
    avgOverall: number;
    avgInstructor: number;
  }[];
  byDepartment: {
    department: string;
    responses: number;
    avgOverall: number;
    avgUsefulness: number;
  }[];
  categories: {
    category: SurveyCategory;
    totalCount: number;
    negativeCount: number;
    sampleComments: { courseTitle: string; score: number; comment: string }[];
  }[];
  improvementSuggestions: string[];
  dataLimitations: string[];
}

export function analyzeSurveys(
  surveys: SurveyResponse[],
  courses: Course[],
  enrollments: Enrollment[],
  selectedCourseId?: string
): SurveyAnalysisResult {
  const courseMap = new Map(courses.map((c) => [c.id, c]));
  const scoped = selectedCourseId && selectedCourseId !== "전체"
    ? surveys.filter((s) => s.courseId === selectedCourseId)
    : surveys;

  const avg = (arr: number[]) =>
    arr.length ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 100) / 100 : 0;

  const attendedByCourse = new Map<string, number>();
  for (const e of enrollments) {
    if (e.status === "참석") {
      attendedByCourse.set(e.courseId, (attendedByCourse.get(e.courseId) ?? 0) + 1);
    }
  }

  const byCourseMap = new Map<string, SurveyResponse[]>();
  const byInstrMap = new Map<string, SurveyResponse[]>();
  const byDeptMap = new Map<string, SurveyResponse[]>();

  for (const s of scoped) {
    if (!byCourseMap.has(s.courseId)) byCourseMap.set(s.courseId, []);
    byCourseMap.get(s.courseId)!.push(s);
    const instr = courseMap.get(s.courseId)?.instructor ?? "미지정";
    if (!byInstrMap.has(instr)) byInstrMap.set(instr, []);
    byInstrMap.get(instr)!.push(s);
    if (!byDeptMap.has(s.department)) byDeptMap.set(s.department, []);
    byDeptMap.get(s.department)!.push(s);
  }

  const byCourse = [...byCourseMap.entries()]
    .map(([courseId, list]) => {
      const att = attendedByCourse.get(courseId) ?? 0;
      return {
        courseId,
        title: courseMap.get(courseId)?.title ?? courseId,
        responses: list.length,
        attended: att,
        responseRate: att > 0 ? Math.round((list.length / att) * 1000) / 10 : 0,
        avgOverall: avg(list.map((x) => x.overallScore)),
        avgUsefulness: avg(list.map((x) => x.usefulnessScore)),
        avgRecommend: avg(list.map((x) => x.recommendScore)),
      };
    })
    .sort((a, b) => a.avgOverall - b.avgOverall);

  const byInstructor = [...byInstrMap.entries()]
    .map(([instructor, list]) => ({
      instructor,
      responses: list.length,
      avgOverall: avg(list.map((x) => x.overallScore)),
      avgInstructor: avg(list.map((x) => x.instructorScore)),
    }))
    .sort((a, b) => a.avgOverall - b.avgOverall);

  const byDepartment = [...byDeptMap.entries()]
    .map(([department, list]) => ({
      department,
      responses: list.length,
      avgOverall: avg(list.map((x) => x.overallScore)),
      avgUsefulness: avg(list.map((x) => x.usefulnessScore)),
    }))
    .sort((a, b) => a.avgOverall - b.avgOverall);

  const catBuckets = new Map<SurveyCategory, { total: number; neg: number; samples: { courseTitle: string; score: number; comment: string }[] }>();
  for (const cat of Object.keys(SURVEY_KEYWORDS) as SurveyCategory[]) {
    catBuckets.set(cat, { total: 0, neg: 0, samples: [] });
  }
  for (const s of scoped) {
    const cats = classifySurveyComment(s.comment);
    const cTitle = courseMap.get(s.courseId)?.title ?? s.courseId;
    for (const cat of cats) {
      const b = catBuckets.get(cat)!;
      b.total++;
      if (s.overallScore <= 3) b.neg++;
      if (b.samples.length < 4 && (s.overallScore <= 3 || b.neg === 0)) {
        b.samples.push({ courseTitle: cTitle, score: s.overallScore, comment: s.comment });
      }
    }
  }

  const categories = [...catBuckets.entries()]
    .map(([category, v]) => ({
      category,
      totalCount: v.total,
      negativeCount: v.neg,
      sampleComments: v.samples,
    }))
    .sort((a, b) => b.negativeCount - a.negativeCount || b.totalCount - a.totalCount);

  const improvementSuggestions: string[] = [];
  const topNeg = categories.filter((c) => c.negativeCount > 0).slice(0, 3);
  for (const item of topNeg) {
    if (item.category === "실습 부족") {
      improvementSuggestions.push(`'실습 부족' 부정 응답 ${item.negativeCount}건 확인: 이론 설명을 30% 축소하고 현업 데이터 기반 핸즈온 실습 세션을 추가하세요.`);
    } else if (item.category === "교육 난이도") {
      improvementSuggestions.push(`'교육 난이도' 부정 응답 ${item.negativeCount}건 확인: 사전 레벨 진단 및 입문/심화 트랙 분리를 권장합니다.`);
    } else if (item.category === "교육 시간") {
      improvementSuggestions.push(`'교육 시간' 부정 응답 ${item.negativeCount}건 확인: 회차 분할 또는 핵심 주제 축소를 통해 Q&A 시간을 확보하세요.`);
    } else if (item.category === "강사 전달력") {
      improvementSuggestions.push(`'강사 전달력' 부정 응답 ${item.negativeCount}건 확인: 강사 사전 리허설 및 실습 중 질문 대응 코디네이터 배치를 검토하세요.`);
    } else if (item.category === "교육 자료") {
      improvementSuggestions.push(`'교육 자료' 부정 응답 ${item.negativeCount}건 확인: 최신 UI 기준 매뉴얼 검수 및 사전 배포 파일 버전 일치 점검이 필요합니다.`);
    } else {
      improvementSuggestions.push(`'${item.category}' 부정 응답 ${item.negativeCount}건 확인: 원문 응답을 검토해 운영 체크리스트에 반영하세요.`);
    }
  }

  const dataLimitations: string[] = [];
  if (scoped.length < 10) {
    dataLimitations.push(`표본 수가 ${scoped.length}건으로 적어 통계적 일반화나 단일 원인 단정에 주의가 필요합니다.`);
  }
  const lowRespCourses = byCourse.filter((c) => c.attended >= 15 && c.responseRate < 25);
  if (lowRespCourses.length > 0) {
    dataLimitations.push(`설문 응답률 25% 미만 과정(${lowRespCourses.map((c) => `${c.title} ${c.responseRate}%`).join(", ")})은 미응답 편향 가능성이 있습니다.`);
  }

  return {
    totalResponses: scoped.length,
    avgOverall: avg(scoped.map((s) => s.overallScore)),
    avgUsefulness: avg(scoped.map((s) => s.usefulnessScore)),
    avgInstructor: avg(scoped.map((s) => s.instructorScore)),
    avgRecommend: avg(scoped.map((s) => s.recommendScore)),
    byCourse,
    byInstructor,
    byDepartment,
    categories,
    improvementSuggestions,
    dataLimitations,
  };
}
