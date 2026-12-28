import { Course, CourseCategory, DeliveryMode, DifficultyLevel } from "./types";

export interface CourseBuilderInput {
  topic: string;
  purpose: string;
  targetAudience: string;
  targetHeadcount: number;
  durationHours: number;
  difficulty: DifficultyLevel;
  deliveryMode: DeliveryMode;
  expectedCompetency: string;
  priorKnowledge: string;
  category: CourseCategory;
}

export interface CourseBlueprint {
  title: string;
  learningObjectives: string[];
  curriculum: { slot: string; topic: string; minutes: number; activity: string }[];
  practiceTasks: string[];
  facilitatorGuide: string[];
  preAssessment: string[];
  postAssessment: string[];
  satisfactionSurveyItems: string[];
  announcementDraft: string;
  materialsPlan: string[];
  consistencyCheck: {
    durationSumMinutes: number;
    expectedMinutes: number;
    durationMatches: boolean;
    hasMatchingDifficultyTone: boolean;
    hasAssessmentAlignment: boolean;
    issues: string[];
  };
}

export function generateCourseBlueprint(input: CourseBuilderInput): CourseBlueprint {
  const totalMin = Math.max(60, Math.round(input.durationHours * 60));
  const introMin = Math.round(totalMin * 0.125 / 5) * 5 || 15;
  const conceptMin = Math.round(totalMin * 0.25 / 5) * 5 || 30;
  const practice1Min = Math.round(totalMin * 0.30 / 5) * 5 || 30;
  const practice2Min = Math.round(totalMin * 0.20 / 5) * 5 || 20;
  const wrapMin = totalMin - (introMin + conceptMin + practice1Min + practice2Min);

  const isBeginner = input.difficulty === "입문" || input.difficulty === "초급";
  const prefix = isBeginner ? "기초부터 바로 쓰는" : "실무 문제 해결형";

  const title = `${prefix} ${input.topic} (${input.difficulty} · ${input.durationHours}시간)`;

  const learningObjectives = [
    `${input.targetAudience} 관점에서 ${input.topic}의 핵심 원리와 보안·품질 유의사항을 설명할 수 있다.`,
    `${input.expectedCompetency} 역량을 활용해 실제 업무 시나리오를 직접 설계하고 결과물을 검수할 수 있다.`,
    `교육 종료 후 팀 내 반복 업무 1건에 ${input.topic} 적용 계획을 수립할 수 있다.`,
  ];

  const curriculum = [
    {
      slot: "1세션",
      topic: `오리엔테이션 및 ${input.topic} 현업 사례 이해`,
      minutes: introMin,
      activity: "아이스브레이킹 · 사전 자가진단 · 현업 pain point 공유",
    },
    {
      slot: "2세션",
      topic: isBeginner ? `핵심 개념·안전 가이드·기본 프레임워크` : `고급 아키텍처·성능 검증 및 오류 통제 기준`,
      minutes: conceptMin,
      activity: "핵심 원리 강의 및 데모 시연",
    },
    {
      slot: "3세션",
      topic: `[실습 1] 표준 업무 과제 직접 수행 (${input.targetHeadcount}명 소그룹)`,
      minutes: practice1Min,
      activity: "단계별 워크북 따라하기 + 결과물 품질 점검",
    },
    {
      slot: "4세션",
      topic: `[실습 2] 내 직무 적용 미니 프로젝트 & 상호 피드백`,
      minutes: practice2Min,
      activity: "현업 문서/데이터 기반 적용안 작성 및 발표",
    },
    {
      slot: "5세션",
      topic: "핵심 정리 · 사후 평가 · 현업 적용 액션플랜 및 설문",
      minutes: wrapMin,
      activity: "Q&A · 사후 퀴즈 · 만족도 설문 제출",
    },
  ];

  const practiceTasks = [
    `[기초 실습] ${input.topic}을(를) 활용하여 반복 문서 요약·구조화 템플릿 1종 완성`,
    `[검수 실습] 생성 결과물의 사실 오류·누락·표현 부적합 항목을 체크리스트로 직접 교정`,
    `[직무 적용] 본인 부서의 실제 반복 업무 1건을 선정해 단계별 자동화/개선안 초안 작성`,
  ];

  const facilitatorGuide = [
    `사전 준비: 교육 2일 전까지 참여자 ${input.targetHeadcount}명 계정의 실습 환경·파일 접근 권한을 점검합니다.`,
    `난이도 조율: 사전 지식(${input.priorKnowledge || "없음"}) 편차를 고려해 조별 멘토(빠른 학습자)를 1명씩 배치합니다.`,
    `시간 관리: 실습 세션이 지연되지 않도록 2세션 개념 강의는 핵심 3원칙 위주로 압축합니다.`,
    `보안 안내: 실습 중 사내 기밀·실제 개인정보는 입력하지 않고 제공된 가상 샘플 데이터만 사용하도록 고지합니다.`,
  ];

  const preAssessment = [
    `현재 업무에서 ${input.topic} 관련 도구를 활용해 본 빈도는 어느 정도입니까? (1~5점)`,
    `${input.topic} 결과물을 업무에 적용할 때 가장 우려되는 리스크(정확성, 보안, 시간 등)는 무엇입니까?`,
    `이번 교육에서 가장 먼저 해결하고 싶은 본인의 반복 업무 1가지를 작성해 주세요.`,
  ];

  const postAssessment = [
    `학습 목표 1 확인: ${input.topic}의 핵심 원리와 반드시 검증해야 할 기준 2가지를 서술하시오.`,
    `학습 목표 2 확인: 오늘 실습에서 수행한 ${input.expectedCompetency} 절차를 3단계로 정리하시오.`,
    `현업 적용 계획: 교육 후 2주 이내에 본인 업무에 시범 적용할 항목과 기대 효과를 작성하시오.`,
  ];

  const satisfactionSurveyItems = [
    "전반적인 교육 만족도 (1~5점)",
    "교육 내용의 실무 활용성 (1~5점)",
    "교육 난이도 및 시간 배분의 적절성 (1~5점)",
    "실습 비중의 충분성 및 강사 전달력 (1~5점)",
    "가장 도움이 된 부분과 개선이 필요한 점을 자유롭게 작성해 주세요 (주관식)",
  ];

  const announcementDraft = [
    `[교육 안내] ${title}`,
    ``,
    `안녕하세요, 역량개발팀(데모)입니다.`,
    `${input.targetAudience}을(를) 대상으로 '${input.topic}' 과정을 아래와 같이 개설합니다.`,
    `- 교육 목적: ${input.purpose}`,
    `- 교육 대상 / 인원: ${input.targetAudience} (${input.targetHeadcount}명)`,
    `- 교육 방식 / 시간: ${input.deliveryMode} / 총 ${input.durationHours}시간 (${totalMin}분)`,
    `- 기대 역량: ${input.expectedCompetency}`,
    `- 사전 지식: ${input.priorKnowledge || "별도 사전 지식 불필요"}`,
    ``,
    `※ 본 교육은 실습 중심으로 진행되며 가상 샘플 데이터만 사용합니다. 일정 확인 후 신청 바랍니다.`,
  ].join("\n");

  const materialsPlan = [
    `${input.topic}_강의슬라이드_${input.difficulty}.pdf (이론 25% · 사례 중심)`,
    `${input.topic}_실습워크북_가상샘플데이터.xlsx`,
    `AI 결과물 품질·보안 검수 체크리스트 1장`,
    `사후 복습용 프롬프트/업무 적용 치트시트`,
  ];

  const durationSumMinutes = curriculum.reduce((acc, s) => acc + s.minutes, 0);
  const issues: string[] = [];
  if (durationSumMinutes !== totalMin) {
    issues.push(`커리큘럼 합계(${durationSumMinutes}분)가 목표 교육시간(${totalMin}분)과 일치하지 않습니다.`);
  }
  if (curriculum.some((s) => s.minutes <= 0)) {
    issues.push("0분 이하 세션이 포함되어 있습니다. 시간 비율을 조정해 주세요.");
  }

  return {
    title,
    learningObjectives,
    curriculum,
    practiceTasks,
    facilitatorGuide,
    preAssessment,
    postAssessment,
    satisfactionSurveyItems,
    announcementDraft,
    materialsPlan,
    consistencyCheck: {
      durationSumMinutes,
      expectedMinutes: totalMin,
      durationMatches: durationSumMinutes === totalMin,
      hasMatchingDifficultyTone: learningObjectives.length >= 3,
      hasAssessmentAlignment: postAssessment.length >= 3,
      issues,
    },
  };
}

export function blueprintToCourse(
  id: string,
  input: CourseBuilderInput,
  bp: CourseBlueprint,
  startDate = "2027-01-12"
): Course {
  return {
    id,
    title: bp.title,
    category: input.category,
    description: `${input.purpose} (${input.targetAudience} 대상, 기대 역량: ${input.expectedCompetency})`,
    instructor: "사내 역량개발 강사진 (배정 예정)",
    deliveryMode: input.deliveryMode,
    difficulty: input.difficulty,
    isMandatory: false,
    targetDepartments: [],
    targetRanks: input.targetAudience.includes("신입") ? ["사원"] : [],
    startDate,
    endDate: startDate,
    startTime: "14:00",
    endTime: input.durationHours >= 3 ? "17:00" : "16:00",
    deadlineDate: startDate,
    durationHours: input.durationHours,
    capacity: input.targetHeadcount,
    location: input.deliveryMode === "오프라인" ? "AI 트레이닝룸 401호" : "온라인 실시간(Zoom)",
    completionCriteria: { minAttendancePct: 80, minScore: 60, requiresSurvey: true },
    targetSkills: [input.topic.includes("에이전트") ? "AI에이전트" : "생성형AI기초"],
    materials: bp.materialsPlan,
    budgetAllocated: Math.max(2_000_000, input.targetHeadcount * 120_000),
    budgetActual: 0,
    status: "모집중",
    curriculum: bp.curriculum,
  };
}
