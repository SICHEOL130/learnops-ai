const fs = require("fs");
const path = require("path");
const XLSX = require("xlsx");

const base = path.resolve(__dirname, "..");
const seed = JSON.parse(fs.readFileSync(path.join(base, "src/data/seed-dataset.json"), "utf8"));
const outDir = path.join(base, "sample_data");

function flatten(rows) {
  return rows.map((r) => {
    const o = {};
    for (const [k, v] of Object.entries(r)) {
      o[k] = Array.isArray(v) || (v && typeof v === "object") ? JSON.stringify(v) : v;
    }
    return o;
  });
}

// 1. Existing v1.0 + v2.0 unified workbook
const wb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(flatten(seed.employees)), "01_employees");
XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(flatten(seed.courses)), "02_courses");
XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(flatten(seed.enrollments)), "03_enrollments");
XLSX.utils.book_append_sheet(
  wb,
  XLSX.utils.json_to_sheet(
    seed.enrollments.map((e) => ({
      enrollmentId: e.id,
      employeeId: e.employeeId,
      courseId: e.courseId,
      status: e.status,
      attendanceRate: e.attendanceRate,
      score: e.score ?? "",
    }))
  ),
  "04_attendance"
);
XLSX.utils.book_append_sheet(
  wb,
  XLSX.utils.json_to_sheet(
    seed.enrollments
      .filter((e) => e.completionStatus === "이수" || e.completionStatus === "미이수")
      .map((e) => ({
        enrollmentId: e.id,
        employeeId: e.employeeId,
        courseId: e.courseId,
        completionStatus: e.completionStatus,
        completedDate: e.completedDate ?? "",
      }))
  ),
  "05_completions"
);
XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(flatten(seed.surveys)), "06_surveys");
XLSX.utils.book_append_sheet(
  wb,
  XLSX.utils.json_to_sheet(
    seed.courses.map((c) => ({
      courseId: c.id,
      title: c.title,
      category: c.category,
      budgetAllocated: c.budgetAllocated,
      budgetActual: c.budgetActual,
    }))
  ),
  "07_budgets"
);
XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(flatten(seed.competencyTargets || [])), "08_comp_targets");
XLSX.utils.book_append_sheet(
  wb,
  XLSX.utils.json_to_sheet(
    (seed.competencyAssessments || []).slice(0, 300).map((a) => ({
      id: a.id,
      employeeId: a.employeeId,
      period: a.period,
      assessedDate: a.assessedDate,
      source: a.source,
      ...Object.fromEntries(Object.entries(a.scores || {}).map(([k, v]) => [`score_${k}`, v])),
    }))
  ),
  "09_comp_assessments"
);
XLSX.utils.book_append_sheet(
  wb,
  XLSX.utils.json_to_sheet(
    (seed.followupSurveys || []).slice(0, 300).map((f) => ({
      id: f.id,
      courseId: f.courseId,
      employeeId: f.employeeId,
      checkpointDays: f.checkpointDays,
      submittedDate: f.submittedDate,
      appliedToWork: f.appliedToWork,
      applicationScore: f.applicationScore,
      weeklySavedMinutes: f.weeklySavedMinutes ?? 0,
      continuedLearning: f.continuedLearning,
      unappliedReasons: (f.unappliedReasons || []).join(","),
      applicationCase: f.applicationCase || "",
    }))
  ),
  "10_followup_surveys"
);
XLSX.writeFile(wb, path.join(outDir, "learnops_sample_bundle.xlsx"));

// 2. Dirty Excel sample for v1.0 enrollment upload validation test (preserved)
const dirtyWb = XLSX.utils.book_new();
const dirtyRows = [
  { employeeId: "EMP-1001", courseId: "CRS-032", enrolledDate: "2026-12-20", status: "신청", attendanceRate: 0, score: "", completionStatus: "진행중" },
  { employeeId: "", courseId: "CRS-006", enrolledDate: "2026-12-20", status: "신청", attendanceRate: 0, score: "", completionStatus: "진행중" },
  { employeeId: "EMP-1002", courseId: "CRS-999", enrolledDate: "2026-12-20", status: "신청", attendanceRate: 0, score: "", completionStatus: "진행중" },
  { employeeId: "EMP-1003", courseId: "CRS-006", enrolledDate: "2026-13-45", status: "신청", attendanceRate: 150, score: 120, completionStatus: "이상상태" },
  { employeeId: "EMP-1001", courseId: "CRS-032", enrolledDate: "2026-12-20", status: "신청", attendanceRate: 0, score: "", completionStatus: "진행중" },
];
XLSX.utils.book_append_sheet(dirtyWb, XLSX.utils.json_to_sheet(dirtyRows), "dirty_enrollments");
XLSX.writeFile(dirtyWb, path.join(outDir, "08_dirty_upload_test.xlsx"));

// 3. Dedicated v2.0 Upload Template + Dirty Impact Validation Excel
const tplWb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(
  tplWb,
  XLSX.utils.json_to_sheet([
    { department: "인사", rank: "선임", competency: "업무 자동화", targetScore: 80, importance: 5, strategicPriority: 5 },
  ]),
  "competencyTargets"
);
XLSX.utils.book_append_sheet(
  tplWb,
  XLSX.utils.json_to_sheet([
    { employeeId: "EMP-1053", period: "2026-Q4", assessedDate: "2026-12-28", competency: "업무 자동화", score: 78, source: "관리자검토" },
  ]),
  "competencyAssessments"
);
XLSX.utils.book_append_sheet(
  tplWb,
  XLSX.utils.json_to_sheet([
    { courseId: "CRS-004", employeeId: "EMP-1001", checkpointDays: 30, submittedDate: "2026-08-25", appliedToWork: "true", applicationScore: 5, weeklySavedMinutes: 90, continuedLearning: "true", unappliedReasons: "", applicationCase: "주간 보고서 초안 자동화에 적용" },
  ]),
  "followupSurveys"
);
XLSX.writeFile(tplWb, path.join(outDir, "learnops_v2_upload_template.xlsx"));

const dirtyV2Wb = XLSX.utils.book_new();
const dirtyV2Rows = [
  { courseId: "CRS-004", employeeId: "EMP-1001", checkpointDays: 30, submittedDate: "2026-09-01", appliedToWork: "true", applicationScore: 4, weeklySavedMinutes: 60, continuedLearning: "true", unappliedReasons: "" },
  { courseId: "CRS-004", employeeId: "EMP-9999", checkpointDays: 30, submittedDate: "2026-09-01", appliedToWork: "true", applicationScore: 4, weeklySavedMinutes: 60, continuedLearning: "true", unappliedReasons: "" },
  { courseId: "CRS-004", employeeId: "EMP-1002", checkpointDays: 30, submittedDate: "2026-07-10", appliedToWork: "true", applicationScore: 4, weeklySavedMinutes: 60, continuedLearning: "true", unappliedReasons: "" },
  { courseId: "CRS-004", employeeId: "EMP-1003", checkpointDays: 15, submittedDate: "2026-09-01", appliedToWork: "true", applicationScore: 9, weeklySavedMinutes: -20, continuedLearning: "true", unappliedReasons: "" },
];
XLSX.utils.book_append_sheet(dirtyV2Wb, XLSX.utils.json_to_sheet(dirtyV2Rows), "dirty_v2_followups");
XLSX.writeFile(dirtyV2Wb, path.join(outDir, "13_dirty_v2_impact_test.xlsx"));

console.log("EXCEL_SAMPLES_V2_GENERATED_OK");
