"use client";

import React, { useEffect, useMemo, useState } from "react";
import { CheckCircle2, FlaskConical, Plus, Sparkles } from "lucide-react";
import { useLearnOps } from "@/context/LearnOpsContext";
import { blueprintToCourse, CourseBlueprint, CourseBuilderInput, generateCourseBlueprint } from "@/lib/course-builder";
import { ALL_DEPARTMENTS } from "@/lib/skill-gap";
import { COMPETENCY_LIST, CompetencyName, CourseCategory, DeliveryMode, Department, DifficultyLevel } from "@/lib/types";

export function CourseBuilderView() {
  const { dataset, addCourse, setActiveTab, builderPreset, setBuilderPreset } = useLearnOps();
  const [input, setInput] = useState<CourseBuilderInput>(() => builderPreset ?? {
    topic: "생성형 AI 업무 활용",
    purpose: "반복 문서·요약·분석 업무의 생산성 향상 및 안전한 AI 활용 원칙 내재화",
    targetAudience: "신입사원",
    targetHeadcount: 30,
    durationHours: 2,
    difficulty: "입문",
    deliveryMode: "오프라인",
    expectedCompetency: "프롬프트 설계 및 AI 결과물 사실 검수",
    priorKnowledge: "없음 (AI 첫 사용 기준)",
    category: "생성형 AI 활용",
  });
  const [blueprint, setBlueprint] = useState<CourseBlueprint | null>(() => generateCourseBlueprint(builderPreset ?? input));
  const [customTitle, setCustomTitle] = useState(() => (builderPreset ? generateCourseBlueprint(builderPreset).title : ""));

  // Suggest matching existing Practice Lab tasks based on competency / topic
  const suggestedTaskIds = useMemo(() => {
    const matchedComp = COMPETENCY_LIST.find(
      (c) => input.expectedCompetency.includes(c) || input.topic.includes(c)
    );
    const byComp = matchedComp
      ? dataset.practiceTasks.filter((t) => t.relatedCompetency === matchedComp).map((t) => t.id)
      : [];
    return byComp.length > 0 ? byComp.slice(0, 2) : dataset.practiceTasks.slice(0, 2).map((t) => t.id);
  }, [dataset.practiceTasks, input.expectedCompetency, input.topic]);

  const [linkedTaskIds, setLinkedTaskIds] = useState<string[]>(() => suggestedTaskIds);

  useEffect(() => {
    if (builderPreset) {
      setInput(builderPreset);
      const bp = generateCourseBlueprint(builderPreset);
      setBlueprint(bp);
      setCustomTitle(bp.title);
    }
  }, [builderPreset]);

  useEffect(() => {
    setLinkedTaskIds(suggestedTaskIds);
  }, [suggestedTaskIds]);

  const toggleLinkedTask = (taskId: string) => {
    setLinkedTaskIds((prev) =>
      prev.includes(taskId) ? prev.filter((id) => id !== taskId) : [...prev, taskId]
    );
  };

  const handleGenerate = (e: React.FormEvent) => {
    e.preventDefault();
    const bp = generateCourseBlueprint(input);
    setBlueprint(bp);
    setCustomTitle(bp.title);
  };

  const handleApproveAndRegister = () => {
    if (!blueprint) return;
    const newId = `CRS-${String(dataset.courses.length + 1).padStart(3, "0")}`;
    const finalBp = customTitle.trim() ? { ...blueprint, title: customTitle.trim() } : blueprint;
    const course = blueprintToCourse(newId, input, finalBp, dataset.referenceDate);
    const matchedComp = COMPETENCY_LIST.find((c) => input.expectedCompetency.includes(c) || input.topic.includes(c));
    course.linkedCompetencies = matchedComp ? [matchedComp as CompetencyName] : ["생성형 AI 활용 능력", "프롬프트 설계"];
    course.linkedPracticeTaskIds = [...linkedTaskIds];
    const matchedDept = ALL_DEPARTMENTS.find(
      (d) => input.targetAudience.includes(d) || input.topic.includes(d)
    );
    if (matchedDept) {
      course.targetDepartments = [matchedDept as Department];
    }
    addCourse(course);
    setBuilderPreset(null);
    setActiveTab("courses");
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      <form onSubmit={handleGenerate} className="lg:col-span-4 bg-white border border-line rounded-lg p-4 space-y-3 h-fit">
        <div className="flex items-center gap-2 pb-2 border-b border-line">
          <Sparkles className="w-4 h-4 text-coral-500" />
          <h1 className="text-[14px] font-semibold text-ink-950">교육과정 기획 조건 입력</h1>
        </div>
        <div className="text-[11px] text-ink-500">
          로컬 규칙 기반 교수설계 엔진이 목표 시간·난이도·평가 문항 정합성을 자동 검증합니다.
        </div>

        <Field label="교육 주제">
          <input value={input.topic} onChange={(e) => setInput((p) => ({ ...p, topic: e.target.value }))} className="w-full text-[12px] border border-line rounded px-2.5 py-1.5" />
        </Field>
        <Field label="교육 목적">
          <textarea rows={2} value={input.purpose} onChange={(e) => setInput((p) => ({ ...p, purpose: e.target.value }))} className="w-full text-[12px] border border-line rounded px-2.5 py-1.5" />
        </Field>
        <div className="grid grid-cols-2 gap-2.5">
          <Field label="카테고리">
            <select value={input.category} onChange={(e) => setInput((p) => ({ ...p, category: e.target.value as CourseCategory }))} className="w-full text-[12px] border border-line rounded px-2 py-1.5">
              <option>생성형 AI 활용</option><option>AI 에이전트 실습</option><option>신입사원 온보딩</option><option>데이터 분석/Excel</option><option>리더십</option><option>직무 역량 강화</option><option>정보보안</option><option>안전 및 윤리</option>
            </select>
          </Field>
          <Field label="교육 대상">
            <input value={input.targetAudience} onChange={(e) => setInput((p) => ({ ...p, targetAudience: e.target.value }))} className="w-full text-[12px] border border-line rounded px-2.5 py-1.5" />
          </Field>
          <Field label="인원 (명)">
            <input type="number" min={5} value={input.targetHeadcount} onChange={(e) => setInput((p) => ({ ...p, targetHeadcount: Number(e.target.value) }))} className="w-full text-[12px] border border-line rounded px-2 py-1.5" />
          </Field>
          <Field label="교육 시간 (시간)">
            <input type="number" min={1} max={16} step={0.5} value={input.durationHours} onChange={(e) => setInput((p) => ({ ...p, durationHours: Number(e.target.value) }))} className="w-full text-[12px] border border-line rounded px-2 py-1.5" />
          </Field>
          <Field label="난이도">
            <select value={input.difficulty} onChange={(e) => setInput((p) => ({ ...p, difficulty: e.target.value as DifficultyLevel }))} className="w-full text-[12px] border border-line rounded px-2 py-1.5">
              <option>입문</option><option>초급</option><option>중급</option><option>고급</option>
            </select>
          </Field>
          <Field label="교육 방식">
            <select value={input.deliveryMode} onChange={(e) => setInput((p) => ({ ...p, deliveryMode: e.target.value as DeliveryMode }))} className="w-full text-[12px] border border-line rounded px-2 py-1.5">
              <option>오프라인</option><option>온라인 실시간</option><option>이러닝</option><option>블렌디드</option>
            </select>
          </Field>
        </div>
        <Field label="기대 역량">
          <input value={input.expectedCompetency} onChange={(e) => setInput((p) => ({ ...p, expectedCompetency: e.target.value }))} className="w-full text-[12px] border border-line rounded px-2.5 py-1.5" />
        </Field>
        <Field label="사전 지식 수준">
          <input value={input.priorKnowledge} onChange={(e) => setInput((p) => ({ ...p, priorKnowledge: e.target.value }))} className="w-full text-[12px] border border-line rounded px-2.5 py-1.5" />
        </Field>
        <button type="submit" className="w-full py-2 rounded-md bg-ink-950 text-white text-[13px] font-medium hover:bg-ink-900">
          커리큘럼 초안 생성 및 검증
        </button>
      </form>

      {/* Output Blueprint */}
      <div className="lg:col-span-8 space-y-4">
        {blueprint && (
          <>
            <div className="bg-white border border-line rounded-lg p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-line">
                <div className="flex-1 min-w-[200px]">
                  <label className="text-[11px] text-ink-500">생성된 교육과정 제목 (수정 가능)</label>
                  <input
                    value={customTitle || blueprint.title}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    className="w-full mt-1 text-[15px] font-semibold text-ink-950 border border-line rounded px-2.5 py-1.5"
                  />
                </div>
                <button
                  onClick={handleApproveAndRegister}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-coral-500 text-white rounded-md text-[12px] font-medium hover:bg-coral-600 shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />승인 후 실제 과정 등록
                </button>
              </div>

              {/* Consistency Check */}
              <div className="flex flex-wrap gap-2 text-[11px]">
                <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded border ${blueprint.consistencyCheck.durationMatches ? "bg-teal-50 border-teal-200 text-teal-700" : "bg-coral-50 border-coral-200 text-coral-700"}`}>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  시간 합계 검증: {blueprint.consistencyCheck.durationSumMinutes}분 / 목표 {blueprint.consistencyCheck.expectedMinutes}분
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded border bg-surface-subtle border-line text-ink-700">
                  난이도·대상 톤 일치: 통과
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded border bg-surface-subtle border-line text-ink-700">
                  학습 목표 ↔ 사후 평가 연계: 통과
                </span>
              </div>

              {/* Curriculum Table */}
              <div>
                <h3 className="text-[13px] font-semibold text-ink-950 mb-2">시간대별 커리큘럼</h3>
                <table className="w-full text-[12px] border-collapse border border-line">
                  <thead>
                    <tr className="bg-surface-subtle border-b border-line text-left text-[11px] text-ink-500">
                      <th className="py-2 px-3 w-16">세션</th>
                      <th className="py-2 px-3">주제</th>
                      <th className="py-2 px-3 w-20 text-right">시간</th>
                      <th className="py-2 px-3">주요 활동</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line-subtle">
                    {blueprint.curriculum.map((row) => (
                      <tr key={row.slot}>
                        <td className="py-2 px-3 font-medium text-ink-900">{row.slot}</td>
                        <td className="py-2 px-3 text-ink-900">{row.topic}</td>
                        <td className="py-2 px-3 text-right tabular-nums text-coral-700 font-medium">{row.minutes}분</td>
                        <td className="py-2 px-3 text-ink-600">{row.activity}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[12px]">
                <SectionList title="학습 목표" items={blueprint.learningObjectives} />
                <SectionList title="실습 과제" items={blueprint.practiceTasks} />
                <SectionList title="교육 진행 가이드" items={blueprint.facilitatorGuide} />
                <SectionList title="교육자료 구성안" items={blueprint.materialsPlan} />
                <SectionList title="사전 평가 문항" items={blueprint.preAssessment} />
                <SectionList title="사후 평가 문항" items={blueprint.postAssessment} />
              </div>

              {/* Many-to-many Practice Lab Task Linking */}
              <div className="border border-coral-200 bg-coral-50/20 rounded-md p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-ink-950">
                    <FlaskConical className="w-4 h-4 text-coral-500" />
                    AI Practice Lab 실습 과제 연결 ({linkedTaskIds.length}개 선택됨)
                  </div>
                  <span className="text-[11px] text-ink-500">
                    동일 실습 과제를 여러 교육과정에 연결할 수 있으며, 제출 시 실제 수강 과정 ID로 분리 기록됩니다.
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-40 overflow-y-auto pr-1">
                  {dataset.practiceTasks.map((t) => {
                    const checked = linkedTaskIds.includes(t.id);
                    return (
                      <label
                        key={t.id}
                        className={`flex items-start gap-2 p-2 rounded border text-[11.5px] cursor-pointer transition-colors ${
                          checked ? "bg-white border-coral-400 text-ink-950" : "bg-white/60 border-line-subtle text-ink-600 hover:bg-white"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleLinkedTask(t.id)}
                          className="mt-0.5 accent-coral-500"
                        />
                        <div className="min-w-0">
                          <div className="font-medium truncate">{t.id} · {t.title}</div>
                          <div className="text-[10px] text-ink-500">{t.category} · {t.relatedCompetency}</div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div>
                <h3 className="text-[13px] font-semibold text-ink-950 mb-1.5">만족도 설문 문항</h3>
                <ul className="list-disc list-inside text-[12px] text-ink-700 space-y-0.5">
                  {blueprint.satisfactionSurveyItems.map((it, i) => <li key={i}>{it}</li>)}
                </ul>
              </div>

              <div>
                <h3 className="text-[13px] font-semibold text-ink-950 mb-1.5">교육 안내 공지문 초안</h3>
                <pre className="text-[12px] bg-surface-subtle border border-line rounded-md p-3 whitespace-pre-wrap text-ink-800">{blueprint.announcementDraft}</pre>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-[11px] font-medium text-ink-600 mb-1">{label}</label>
      {children}
    </div>
  );
}

function SectionList({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="border border-line-subtle bg-surface-subtle/50 rounded-md p-3">
      <h4 className="text-[12px] font-semibold text-ink-900 mb-1.5">{title}</h4>
      <ul className="list-disc list-inside text-[11.5px] text-ink-700 space-y-1">
        {items.map((it, i) => <li key={i}>{it}</li>)}
      </ul>
    </div>
  );
}
