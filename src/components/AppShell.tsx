"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Bot,
  CalendarClock,
  CheckCircle2,
  Compass,
  Database,
  FileBarChart2,
  FlaskConical,
  GraduationCap,
  LayoutDashboard,
  Menu,
  MessageSquareText,
  Sparkles,
  Target,
  TrendingUp,
  UserCheck,
  Workflow,
  X,
} from "lucide-react";
import { useLearnOps } from "@/context/LearnOpsContext";
import { AppTab } from "@/lib/types";

interface NavItem {
  id: AppTab;
  label: string;
  sublabel: string;
  icon: React.ComponentType<{ className?: string }>;
  group: string;
}

const ADMIN_NAV: NavItem[] = [
  { id: "overview", label: "Overview", sublabel: "통합 대시보드", icon: LayoutDashboard, group: "운영 현황" },
  { id: "skill-gap", label: "Skill Gap Intelligence", sublabel: "조직 역량 분석", icon: Target, group: "교육 전·진단" },
  { id: "courses", label: "Training Management", sublabel: "교육과정 관리", icon: BookOpen, group: "교육 중·운영" },
  { id: "practice-lab", label: "AI Practice Lab", sublabel: "AI 실무 실습", icon: FlaskConical, group: "교육 중·운영" },
  { id: "course-builder", label: "AI Course Builder", sublabel: "교육과정 기획", icon: Sparkles, group: "교육 중·운영" },
  { id: "learning-impact", label: "Learning Impact Analytics", sublabel: "교육 효과 분석", icon: TrendingUp, group: "교육 후·성과" },
  { id: "surveys", label: "Survey Intelligence", sublabel: "만족도 분석", icon: BarChart3, group: "교육 후·성과" },
  { id: "agent", label: "AI HRD Agent", sublabel: "운영 AI 에이전트", icon: Bot, group: "AI 자동화" },
  { id: "automation", label: "Automation Center", sublabel: "반복 업무 자동화", icon: Workflow, group: "AI 자동화" },
  { id: "reports", label: "Reports", sublabel: "운영·성과 보고서", icon: FileBarChart2, group: "리포트·데이터" },
  { id: "data-center", label: "Data Center", sublabel: "데이터 관리", icon: Database, group: "리포트·데이터" },
];

const LEARNER_NAV: NavItem[] = [
  { id: "recommendations", label: "Personalized Learning", sublabel: "맞춤 교육 추천", icon: Compass, group: "내 학습" },
  { id: "courses", label: "My Courses", sublabel: "신청·일정·이수", icon: CalendarClock, group: "내 학습" },
  { id: "practice-lab", label: "AI Practice Lab", sublabel: "AI 실무 실습", icon: FlaskConical, group: "내 학습" },
  { id: "assistant", label: "Learning Assistant", sublabel: "AI 학습 도우미", icon: MessageSquareText, group: "내 학습" },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    role,
    setRole,
    activeTab,
    setActiveTab,
    dataset,
    learnerId,
    setLearnerId,
    currentLearner,
    toast,
    storageStatus,
    dismissStorageError,
  } = useLearnOps();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems = role === "admin" ? ADMIN_NAV : LEARNER_NAV;
  const groups = Array.from(new Set(navItems.map((i) => i.group)));
  const learnerCandidates = React.useMemo(() => {
    const newHires = dataset.employees.filter((e) => e.isNewHire).slice(0, 8);
    const others = dataset.employees.filter((e) => !e.isNewHire).slice(0, 6);
    const combined = [currentLearner, ...newHires, ...others];
    const seen = new Set<string>();
    return combined.filter((e) => {
      if (seen.has(e.id)) return false;
      seen.add(e.id);
      return true;
    });
  }, [dataset.employees, currentLearner]);

  const currentNav = navItems.find((n) => n.id === activeTab) ?? navItems[0];

  const SidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-line">
      {/* Brand */}
      <div className="px-5 py-4 border-b border-line flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-ink-950 flex items-center justify-center">
            <GraduationCap className="w-4.5 h-4.5 text-coral-500" />
          </div>
          <div>
            <div className="text-[14px] font-semibold tracking-tight text-ink-950 leading-none">
              LearnOps <span className="text-coral-500">AI 2.0</span>
            </div>
            <div className="text-[10.5px] text-ink-500 mt-1 leading-none">HRD Operations & Impact</div>
          </div>
        </div>
        <button
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1 rounded hover:bg-surface-muted text-ink-500"
          aria-label="메뉴 닫기"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Role Switcher */}
      <div className="px-4 py-3 border-b border-line-subtle bg-surface-subtle/60">
        <div className="text-[11px] font-medium text-ink-500 mb-1.5">데모 계정 관점</div>
        <div className="grid grid-cols-2 gap-1 p-0.5 bg-white border border-line rounded-md">
          <button
            onClick={() => setRole("admin")}
            className={`text-[12px] py-1.5 rounded font-medium transition-colors ${
              role === "admin"
                ? "bg-ink-950 text-white"
                : "text-ink-700 hover:bg-surface-muted"
            }`}
          >
            운영 담당자
          </button>
          <button
            onClick={() => setRole("learner")}
            className={`text-[12px] py-1.5 rounded font-medium transition-colors ${
              role === "learner"
                ? "bg-coral-500 text-white"
                : "text-ink-700 hover:bg-surface-muted"
            }`}
          >
            교육생
          </button>
        </div>

        {role === "learner" && (
          <div className="mt-2">
            <select
              value={learnerId}
              onChange={(e) => setLearnerId(e.target.value)}
              className="w-full text-[12px] bg-white border border-line rounded px-2 py-1.5 text-ink-900 focus:outline-none focus:border-coral-500"
            >
              {learnerCandidates.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name} ({emp.department} · {emp.rank}{emp.isNewHire ? " · 신입" : ""})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
        {groups.map((grp) => (
          <div key={grp}>
            <div className="px-2.5 mb-1.5 text-[11px] font-medium text-ink-400 tracking-wide">
              {grp}
            </div>
            <div className="space-y-0.5">
              {navItems
                .filter((i) => i.group === grp)
                .map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        setActiveTab(item.id);
                        setMobileOpen(false);
                        window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
                      }}
                      className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-left transition-colors ${
                        active
                          ? "bg-coral-50 text-coral-700 font-medium border border-coral-200/70"
                          : "text-ink-700 hover:bg-surface-muted border border-transparent"
                      }`}
                    >
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          active ? "text-coral-500" : "text-ink-400"
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="text-[13px] leading-tight truncate">{item.sublabel}</div>
                        <div className={`text-[10px] leading-tight mt-0.5 truncate ${active ? "text-coral-600/80" : "text-ink-400"}`}>
                          {item.label}
                        </div>
                      </div>
                    </button>
                  );
                })}
            </div>
          </div>
        ))}
      </nav>

      {/* Footer Disclaimer */}
      <div className="px-4 py-3 border-t border-line bg-surface-subtle text-[11px] text-ink-500 leading-relaxed">
        <div className="flex items-center gap-1.5 font-medium text-ink-700">
          <UserCheck className="w-3.5 h-3.5 text-coral-500" />
          개인 포트폴리오 데모
        </div>
        <p className="mt-1">
          가상 데이터 {dataset.employees.length}명 · {dataset.courses.length}과정 기반 로컬 데모(서버 인증 아님). 인사평가 미연계.
        </p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-surface-subtle">
      {/* Desktop sidebar */}
      <aside className="hidden lg:block w-[248px] shrink-0 sticky top-0 h-screen no-print">
        {SidebarContent}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-ink-950/30" onClick={() => setMobileOpen(false)} />
          <div className="relative w-[260px] max-w-[85vw] h-full">{SidebarContent}</div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-14 bg-white border-b border-line px-4 lg:px-6 flex items-center justify-between no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 rounded-md border border-line text-ink-700"
              aria-label="메뉴 열기"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="text-[14px] font-semibold text-ink-950 truncate">
                {currentNav.sublabel}
                <span className="ml-2 text-[12px] font-normal text-ink-400 hidden sm:inline">
                  {currentNav.label}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-line bg-surface-subtle text-[11px] font-medium text-ink-700">
              가상 데이터 (SYNTHETIC)
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-coral-200 bg-coral-50 text-[11px] font-medium text-coral-700">
              {role === "admin" ? "HRD 운영 담당자" : `교육생 · ${currentLearner.name}`}
            </span>
          </div>
        </header>

        {/* Browser Storage Quota Warning Banner */}
        {!storageStatus.ok && storageStatus.lastError && (
          <div
            role="alert"
            className="bg-amber-50 border-b border-amber-300 px-4 lg:px-6 py-2.5 flex items-start justify-between gap-3 text-[12px] text-amber-900 no-print"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold">브라우저 저장 공간(localStorage) 저장 실패: </span>
                <span>{storageStatus.lastError}</span>
                <span className="ml-1.5 text-amber-700 font-mono text-[11px]">
                  (현재 직렬화 크기 약 {(storageStatus.approxBytes / 1024 / 1024).toFixed(2)} MB)
                </span>
              </div>
            </div>
            <button
              onClick={dismissStorageError}
              className="p-1 rounded hover:bg-amber-100 text-amber-700 shrink-0"
              aria-label="저장 경고 닫기"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Workspace */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 bg-ink-950 text-white px-4 py-2.5 rounded-lg border border-ink-700 text-[13px] no-print">
          <CheckCircle2 className="w-4 h-4 text-coral-500 shrink-0" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
