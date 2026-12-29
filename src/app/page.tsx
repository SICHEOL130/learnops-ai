"use client";

import React from "react";
import { AppShell } from "@/components/AppShell";
import { AgentView } from "@/components/views/AgentView";
import { AssistantView } from "@/components/views/AssistantView";
import { AutomationView } from "@/components/views/AutomationView";
import { CourseBuilderView } from "@/components/views/CourseBuilderView";
import { CoursesView } from "@/components/views/CoursesView";
import { DataCenterView } from "@/components/views/DataCenterView";
import { LearningImpactView } from "@/components/views/LearningImpactView";
import { OverviewView } from "@/components/views/OverviewView";
import { PracticeLabView } from "@/components/views/PracticeLabView";
import { RecommendationsView } from "@/components/views/RecommendationsView";
import { ReportsView } from "@/components/views/ReportsView";
import { SkillGapView } from "@/components/views/SkillGapView";
import { SurveysView } from "@/components/views/SurveysView";
import { useLearnOps } from "@/context/LearnOpsContext";

export default function HomePage() {
  const { role, activeTab } = useLearnOps();

  const renderContent = () => {
    // Strict RBAC routing guard for learner mode
    if (role === "learner") {
      if (activeTab === "courses") return <CoursesView />;
      if (activeTab === "practice-lab") return <PracticeLabView />;
      if (activeTab === "assistant") return <AssistantView />;
      return <RecommendationsView />;
    }

    switch (activeTab) {
      case "overview":
        return <OverviewView />;
      case "skill-gap":
        return <SkillGapView />;
      case "courses":
        return <CoursesView />;
      case "practice-lab":
        return <PracticeLabView />;
      case "learning-impact":
        return <LearningImpactView />;
      case "agent":
        return <AgentView />;
      case "course-builder":
        return <CourseBuilderView />;
      case "automation":
        return <AutomationView />;
      case "surveys":
        return <SurveysView />;
      case "reports":
        return <ReportsView />;
      case "data-center":
        return <DataCenterView />;
      default:
        return <OverviewView />;
    }
  };

  return <AppShell>{renderContent()}</AppShell>;
}
