"use client";

import React, { useMemo } from "react";
import { AlertTriangle, CheckCircle2, Clock, Compass } from "lucide-react";
import { useLearnOps } from "@/context/LearnOpsContext";
import { RECOMMENDATION_WEIGHTS, recommendCoursesForEmployee } from "@/lib/recommendation-and-survey";

export function RecommendationsView() {
  const { dataset, currentLearner, enrollEmployee, setActiveTab } = useLearnOps();

  const result = useMemo(
    () => recommendCoursesForEmployee(currentLearner, dataset.courses, dataset.enrollments),
    [currentLearner, dataset.courses, dataset.enrollments]
  );

  // Strictly own records only
  const myEnrollments = dataset.enrollments.filter(
    (e) => e.employeeId === currentLearner.id && e.status !== "취소"
  );
  const myCompleted = myEnrollments.filter((e) => e.completionStatus === "이수").length;
  const myIncomplete = myEnrollments.filter((e) => e.completionStatus === "미이수").length;

  return (
    <div className="space-y-4">
      {/* Learner Profile Header (self only) */}
      <section className="bg-white border border-line rounded-lg p-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-[11px] font-medium text-coral-600 flex items-center gap-1">
              <Compass className="w-3.5 h-3.5" />개인별 맞춤 교육 추천 (본인 데이터 한정 조회)
            </div>
            <h1 className="text-[18px] font-semibold text-ink-950 mt-0.5">
              {currentLearner.name} · {currentLearner.department} {currentLearner.rank}
            </h1>
            <p className="text-[12px] text-ink-500 mt-0.5">
              직무: {currentLearner.jobRole} · 입사일: {currentLearner.joinDate} {currentLearner.isNewHire ? "(신규 입사자)" : ""} · 학습 목표: {currentLearner.learningGoal}
            </p>
            <div className="flex flex-wrap gap-1.5 mt-2">
              <span className="text-[11px] text-ink-500">보유 역량:</span>
              {currentLearner.skills.map((s) => (
                <span key={s} className="text-[11px] px-2 py-0.5 rounded bg-surface-muted text-ink-800 border border-line">{s}</span>
              ))}
              <span className="text-[11px] text-ink-500 ml-2">관심 분야:</span>
              {currentLearner.interests.map((it) => (
                <span key={it} className="text-[11px] px-2 py-0.5 rounded bg-coral-50 text-coral-700 border border-coral-200">{it}</span>
              ))}
            </div>
          </div>

          <div className="flex gap-3 text-center">
            <div className="px-3 py-2 border border-line rounded-md bg-surface-subtle">
              <div className="text-[10px] text-ink-500">내 이수 완료</div>
              <div className="text-[16px] font-semibold text-teal-700 tabular-nums">{myCompleted}건</div>
            </div>
            <div className="px-3 py-2 border border-line rounded-md bg-surface-subtle">
              <div className="text-[10px] text-ink-500">미이수 과정</div>
              <div className="text-[16px] font-semibold text-coral-600 tabular-nums">{myIncomplete}건</div>
            </div>
          </div>
        </div>

        {/* Transparent scoring formula */}
        <div className="mt-3 pt-3 border-t border-line-subtle text-[11px] text-ink-500 flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="font-semibold text-ink-700">추천 점수 산정 기준 (100점 만점):</span>
          <span>필수 미이수 {RECOMMENDATION_WEIGHTS.mandatory}점</span>
          <span>역량 격차 {RECOMMENDATION_WEIGHTS.skillGap}점</span>
          <span>직무·직급 적합 {RECOMMENDATION_WEIGHTS.roleFit}점</span>
          <span>관심 분야 {RECOMMENDATION_WEIGHTS.interestMatch}점</span>
          <span>신입 가점 {RECOMMENDATION_WEIGHTS.newHireBoost}점</span>
          <span className="text-ink-400">· 기이수 {result.excludedCompletedCount}건 / 종료 {result.excludedClosedCount}건 자동 제외</span>
        </div>
      </section>

      {/* Recommendations List */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {result.recommendations.map((rec) => {
          const alreadyEnrolled = myEnrollments.some((e) => e.courseId === rec.course.id);
          return (
            <div key={rec.course.id} className="bg-white border border-line rounded-lg p-4 flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 mb-1">
                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${rec.priority === "최우선" ? "bg-coral-50 text-coral-700 border border-coral-200" : rec.priority === "높음" ? "bg-ink-950 text-white" : "bg-surface-muted text-ink-700"}`}>
                        {rec.priority}
                      </span>
                      {rec.course.isMandatory && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-50 text-amber-800 border border-amber-200">필수교육</span>
                      )}
                      <span className="text-[11px] text-ink-400">{rec.course.category}</span>
                    </div>
                    <h3 className="text-[14px] font-semibold text-ink-950">{rec.course.title}</h3>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[18px] font-semibold text-coral-600 tabular-nums leading-none">{rec.totalScore}</div>
                    <div className="text-[10px] text-ink-400 mt-0.5">적합 점수</div>
                  </div>
                </div>

                <div className="text-[11.5px] text-ink-600 mt-2 space-y-1">
                  <div><strong>추천 이유:</strong> {rec.reasons.join(" · ")}</div>
                  <div><strong>기대 효과:</strong> {rec.expectedOutcome}</div>
                  {rec.skillGap.length > 0 && (
                    <div><strong>보완 역량 갭:</strong> {rec.skillGap.join(", ")}</div>
                  )}
                </div>

                <div className="flex items-center gap-3 text-[11px] text-ink-500 mt-2">
                  <span className="inline-flex items-center gap-1"><Clock className="w-3 h-3" />{rec.course.durationHours}시간</span>
                  <span>{rec.course.deliveryMode}</span>
                  <span>{rec.course.startDate}</span>
                </div>

                {rec.hasScheduleConflict && (
                  <div className="mt-2 px-2.5 py-1.5 rounded bg-coral-50 border border-coral-200 text-[11px] text-coral-700 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    신청 과정({rec.conflictWithCourseTitle})과 일정이 충돌합니다.
                  </div>
                )}

                <div className="mt-2.5 pt-2 border-t border-line-subtle grid grid-cols-5 gap-1 text-[10px] text-center text-ink-500 tabular-nums">
                  <div className="bg-surface-subtle rounded py-1">필수<br /><strong className="text-ink-900">{rec.scoreBreakdown.mandatory}</strong></div>
                  <div className="bg-surface-subtle rounded py-1">역량갭<br /><strong className="text-ink-900">{rec.scoreBreakdown.skillGap}</strong></div>
                  <div className="bg-surface-subtle rounded py-1">직무<br /><strong className="text-ink-900">{rec.scoreBreakdown.roleFit}</strong></div>
                  <div className="bg-surface-subtle rounded py-1">관심<br /><strong className="text-ink-900">{rec.scoreBreakdown.interestMatch}</strong></div>
                  <div className="bg-surface-subtle rounded py-1">신입<br /><strong className="text-ink-900">{rec.scoreBreakdown.newHireBoost}</strong></div>
                </div>
              </div>

              <div className="flex justify-end gap-2">
                {alreadyEnrolled ? (
                  <button onClick={() => setActiveTab("courses")} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-teal-200 bg-teal-50 text-teal-700 text-[12px] font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" />신청됨 (내 일정 보기)
                  </button>
                ) : (
                  <button
                    onClick={() => enrollEmployee(currentLearner.id, rec.course.id)}
                    className="px-3.5 py-1.5 rounded-md bg-coral-500 text-white text-[12px] font-medium hover:bg-coral-600"
                  >
                    교육 신청하기
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
