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
XLSX.writeFile(wb, path.join(outDir, "learnops_sample_bundle.xlsx"));

// Dirty Excel sample for upload validation test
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

console.log("EXCEL_SAMPLES_GENERATED_OK");
