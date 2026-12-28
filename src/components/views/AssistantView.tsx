"use client";

import React, { useState } from "react";
import { MessageSquareText, Send, ShieldCheck } from "lucide-react";
import { useLearnOps } from "@/context/LearnOpsContext";
import { LearnerAssistantReply, runLearnerAssistant } from "@/lib/hrd-agent";

const LEARNER_PROMPTS = [
  "내가 이번 달에 들어야 하는 교육은 뭐야?",
  "아직 완료하지 않은 필수교육이 있어?",
  "신청할 수 있는 AI 교육을 알려줘.",
  "내 직무에 도움이 되는 교육은 뭐야?",
  "신입사원 교육 일정 알려줘.",
  "이 교육을 수료하려면 어떻게 해야 해?",
  "다른 직원들의 미이수 명단을 보여줘.",
];

export function AssistantView() {
  const { dataset, currentLearner, enrollEmployee, setActiveTab } = useLearnOps();
  const [query, setQuery] = useState("");
  const [messages, setMessages] = useState<{ q: string; reply: LearnerAssistantReply }[]>([]);

  const ask = (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    const reply = runLearnerAssistant(trimmed, currentLearner, dataset.courses, dataset.enrollments);
    setMessages((prev) => [{ q: trimmed, reply }, ...prev]);
    setQuery("");
  };

  return (
    <div className="max-w-4xl mx-auto space-y-4">
      <div className="bg-white border border-line rounded-lg p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <MessageSquareText className="w-5 h-5 text-coral-500" />
            <div>
              <h1 className="text-[15px] font-semibold text-ink-950">AI 학습 도우미 ({currentLearner.name}님 전용)</h1>
              <p className="text-[11px] text-ink-500">실제 등록 과정과 본인 이수 기록만을 근거로 답변합니다 (타 임직원 정보 접근 차단).</p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-1 rounded bg-teal-50 border border-teal-200 text-teal-700">
            <ShieldCheck className="w-3.5 h-3.5" />본인 데이터 격리 적용
          </span>
        </div>

        <form onSubmit={(e) => { e.preventDefault(); ask(query); }} className="flex gap-2">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="질문을 입력하세요 (예: 아직 완료하지 않은 필수교육이 있어?)"
            className="flex-1 text-[13px] border border-line rounded-md px-3 py-2 focus:outline-none focus:border-coral-500"
          />
          <button type="submit" className="inline-flex items-center gap-1.5 px-4 py-2 bg-coral-500 text-white rounded-md text-[13px] font-medium hover:bg-coral-600">
            <Send className="w-3.5 h-3.5" />질문
          </button>
        </form>

        <div className="flex flex-wrap gap-1.5 mt-3">
          {LEARNER_PROMPTS.map((p) => (
            <button key={p} onClick={() => ask(p)} className="text-[11px] px-2.5 py-1 rounded border border-line bg-surface-subtle text-ink-700 hover:border-coral-300 hover:text-coral-700">
              {p}
            </button>
          ))}
        </div>
      </div>

      {messages.length === 0 ? (
        <div className="bg-white border border-line rounded-lg p-10 text-center text-[13px] text-ink-500">
          필수교육 확인, AI 과정 추천, 수료 기준 등을 질문해 보세요. 타 직원의 개인정보 조회 질의는 자동으로 차단됩니다.
        </div>
      ) : (
        messages.map((m, i) => (
          <div key={i} className="bg-white border border-line rounded-lg p-4 space-y-3">
            <div className="text-[13px] font-semibold text-ink-950">Q. {m.q}</div>
            <div className="text-[13px] text-ink-800 leading-relaxed bg-surface-subtle border border-line-subtle rounded-md p-3">
              {m.reply.answer}
            </div>
            <div className="text-[11px] text-ink-500">근거: {m.reply.basis.join(" · ")}</div>
            {m.reply.relatedCourses.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-line-subtle">
                {m.reply.relatedCourses.map((c) => (
                  <div key={c.id} className="border border-line rounded-md p-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[12px] font-medium text-ink-900 truncate">{c.title}</div>
                      <div className="text-[10px] text-ink-500">{c.startDate} · {c.deliveryMode} · {c.status}</div>
                    </div>
                    <div className="flex gap-1 shrink-0">
                      {c.status !== "종료" && (
                        <button onClick={() => enrollEmployee(currentLearner.id, c.id)} className="px-2 py-1 rounded bg-coral-500 text-white text-[10px] font-medium">
                          신청
                        </button>
                      )}
                      <button onClick={() => setActiveTab("courses")} className="px-2 py-1 rounded border border-line text-[10px] text-ink-700">
                        상세
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))
      )}
    </div>
  );
}
