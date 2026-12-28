import * as XLSX from "xlsx";
import { Course, Department, Employee, Enrollment, LearnOpsDataset, SurveyResponse } from "./types";

export type UploadTableType =
  | "employees"
  | "courses"
  | "enrollments"
  | "attendance"
  | "completions"
  | "surveys"
  | "budgets";

export interface ValidationIssue {
  row: number;
  field: string;
  value: string;
  reason: string;
  fixHint: string;
}

export interface ValidationResult<T = Record<string, unknown>> {
  table: UploadTableType;
  totalRows: number;
  validRows: T[];
  issues: ValidationIssue[];
}

const VALID_DEPTS: Set<string> = new Set([
  "경영지원", "인사", "재무", "연구개발", "생산", "안전환경", "IT", "영업", "마케팅",
]);
const VALID_ENROLL_STATUS = new Set(["신청", "대기", "참석", "미참석(노쇼)", "취소"]);
const VALID_COMP_STATUS = new Set(["이수", "미이수", "진행중", "취소"]);

function isValidDateStr(v: unknown): boolean {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v.trim())) return false;
  const d = new Date(v.trim() + "T00:00:00Z");
  if (Number.isNaN(d.getTime())) return false;
  const [y, m, day] = v.trim().split("-").map(Number);
  return d.getUTCFullYear() === y && d.getUTCMonth() + 1 === m && d.getUTCDate() === day;
}

export function validateUploadedRows(
  table: UploadTableType,
  rawRows: Record<string, unknown>[],
  ds: LearnOpsDataset
): ValidationResult {
  const issues: ValidationIssue[] = [];
  const validRows: Record<string, unknown>[] = [];
  const existingEmpIds = new Set(ds.employees.map((e) => e.id));
  const existingCourseIds = new Set(ds.courses.map((c) => c.id));
  const empDeptMap = new Map(ds.employees.map((e) => [e.id, e.department]));
  const courseMap = new Map(ds.courses.map((c) => [c.id, c]));

  const seenEmpInUpload = new Set<string>();
  const seenEnrInUpload = new Set<string>();
  const existingEnrKeys = new Set(
    ds.enrollments.filter((e) => e.status !== "취소").map((e) => `${e.employeeId}::${e.courseId}`)
  );

  rawRows.forEach((row, idx) => {
    const rowNo = idx + 2; // Excel row (1 = header)
    const rowIssues: ValidationIssue[] = [];
    const add = (field: string, value: unknown, reason: string, fixHint: string) => {
      rowIssues.push({ row: rowNo, field, value: String(value ?? ""), reason, fixHint });
    };

    if (table === "employees") {
      const id = String(row.id ?? "").trim();
      const name = String(row.name ?? "").trim();
      const dept = String(row.department ?? "").trim();
      const joinDate = String(row.joinDate ?? "").trim();
      if (!id) add("id", id, "사번 누락", "EMP-XXXX 형식으로 입력");
      else if (seenEmpInUpload.has(id) || existingEmpIds.has(id)) add("id", id, "중복 사번", "고유한 신규 사번으로 변경");
      if (!name) add("name", name, "이름 누락", "직원 성명 입력");
      if (!VALID_DEPTS.has(dept)) add("department", dept, "잘못된 부서명", "등록된 9개 부서명 중 선택");
      if (!isValidDateStr(joinDate)) add("joinDate", joinDate, "잘못된 입사일", "YYYY-MM-DD 형식으로 수정");
      if (id) seenEmpInUpload.add(id);
    } else if (table === "courses") {
      const id = String(row.id ?? "").trim();
      const title = String(row.title ?? "").trim();
      const sDate = String(row.startDate ?? "").trim();
      const eDate = String(row.endDate ?? "").trim();
      const cap = Number(row.capacity);
      if (!id) add("id", id, "과정 ID 누락", "CRS-XXX 형식 입력");
      if (!title) add("title", title, "과정명 누락", "교육과정명 입력");
      if (!isValidDateStr(sDate)) add("startDate", sDate, "잘못된 시작일", "YYYY-MM-DD 형식 입력");
      if (!isValidDateStr(eDate)) add("endDate", eDate, "잘못된 종료일", "YYYY-MM-DD 형식 입력");
      if (isValidDateStr(sDate) && isValidDateStr(eDate) && sDate > eDate) {
        add("endDate", eDate, "종료일이 시작일보다 빠름", "시작일 <= 종료일로 조정");
      }
      if (!Number.isFinite(cap) || cap <= 0) add("capacity", row.capacity, "정원 범위 오류", "1 이상의 숫자 입력");
    } else if (table === "enrollments" || table === "attendance" || table === "completions") {
      const empId = String(row.employeeId ?? "").trim();
      const courseId = String(row.courseId ?? "").trim();
      if (!empId) add("employeeId", empId, "필수 사번 누락", "유효한 사번(예: EMP-1001) 입력");
      else if (!existingEmpIds.has(empId)) add("employeeId", empId, "미등록 사번", "임직원 명단에 먼저 등록");
      if (!courseId) add("courseId", courseId, "필수 과정 ID 누락", "유효한 과정 ID 입력");
      else if (!existingCourseIds.has(courseId)) add("courseId", courseId, "존재하지 않는 교육과정", "등록된 CRS-XXX ID 확인");

      if (empId && courseId) {
        const key = `${empId}::${courseId}`;
        if (table === "enrollments") {
          if (seenEnrInUpload.has(key)) add("employeeId/courseId", key, "업로드 파일 내 중복 신청", "중복 행 제거");
          else if (existingEnrKeys.has(key)) add("employeeId/courseId", key, "기존 신청 내역과 중복", "기존 기록 업데이트 또는 중복 제거");
          seenEnrInUpload.add(key);
        }
        const dept = empDeptMap.get(empId);
        const course = courseMap.get(courseId);
        if (dept && course && course.targetDepartments.length > 0 && !course.targetDepartments.includes(dept)) {
          add("department", `${dept} vs ${courseId}`, "부서 및 교육과정 매칭 오류", `대상 부서(${course.targetDepartments.join(",")}) 확인`);
        }
      }

      if (row.enrolledDate !== undefined && String(row.enrolledDate).trim() !== "" && !isValidDateStr(String(row.enrolledDate))) {
        add("enrolledDate", row.enrolledDate, "잘못된 신청 날짜", "YYYY-MM-DD 형식 수정");
      }
      if (row.attendanceRate !== undefined && String(row.attendanceRate).trim() !== "") {
        const att = Number(row.attendanceRate);
        if (!Number.isFinite(att) || att < 0 || att > 100) add("attendanceRate", row.attendanceRate, "출석률 범위 오류", "0~100 사이 숫자 입력");
      }
      if (row.score !== undefined && String(row.score).trim() !== "") {
        const sc = Number(row.score);
        if (!Number.isFinite(sc) || sc < 0 || sc > 100) add("score", row.score, "점수 범위 오류", "0~100 사이 숫자 입력");
      }
      if (row.status !== undefined && String(row.status).trim() !== "" && !VALID_ENROLL_STATUS.has(String(row.status).trim())) {
        add("status", row.status, "잘못된 신청 상태", "신청/대기/참석/미참석(노쇼)/취소 중 입력");
      }
      if (row.completionStatus !== undefined && String(row.completionStatus).trim() !== "" && !VALID_COMP_STATUS.has(String(row.completionStatus).trim())) {
        add("completionStatus", row.completionStatus, "잘못된 이수 상태", "이수/미이수/진행중/취소 중 입력");
      }
    } else if (table === "surveys") {
      const empId = String(row.employeeId ?? "").trim();
      const courseId = String(row.courseId ?? "").trim();
      const overall = Number(row.overallScore);
      if (!empId || !existingEmpIds.has(empId)) add("employeeId", empId, "유효하지 않은 사번", "등록된 EMP-XXXX 입력");
      if (!courseId || !existingCourseIds.has(courseId)) add("courseId", courseId, "존재하지 않는 교육과정", "등록된 CRS-XXX 입력");
      if (!Number.isFinite(overall) || overall < 1 || overall > 5) add("overallScore", row.overallScore, "만족도 점수 범위 오류", "1~5 사이 숫자 입력");
      if (row.submittedDate && !isValidDateStr(String(row.submittedDate))) add("submittedDate", row.submittedDate, "잘못된 제출일", "YYYY-MM-DD 입력");
    } else if (table === "budgets") {
      const courseId = String(row.courseId ?? "").trim();
      const alloc = Number(row.budgetAllocated);
      const act = Number(row.budgetActual);
      if (!courseId || !existingCourseIds.has(courseId)) add("courseId", courseId, "존재하지 않는 교육과정", "등록된 CRS-XXX 입력");
      if (!Number.isFinite(alloc) || alloc < 0) add("budgetAllocated", row.budgetAllocated, "배정 예산 오류", "0 이상 숫자 입력");
      if (!Number.isFinite(act) || act < 0) add("budgetActual", row.budgetActual, "집행 예산 오류", "0 이상 숫자 입력");
    }

    if (rowIssues.length > 0) {
      issues.push(...rowIssues);
    } else {
      validRows.push(row);
    }
  });

  return { table, totalRows: rawRows.length, validRows, issues };
}

export function parseSpreadsheetFile(file: File): Promise<Record<string, unknown>[]> {
  return file.arrayBuffer().then((buf) => {
    const wb = XLSX.read(buf, { type: "array" });
    const firstSheet = wb.SheetNames[0];
    const ws = wb.Sheets[firstSheet];
    return XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: "" });
  });
}

export function downloadAsExcel(rows: Record<string, unknown>[], filename: string, sheetName = "Data") {
  const flat = rows.map((r) => {
    const o: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(r)) {
      o[k] = Array.isArray(v) || (typeof v === "object" && v !== null) ? JSON.stringify(v) : v;
    }
    return o;
  });
  const ws = XLSX.utils.json_to_sheet(flat);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  XLSX.writeFile(wb, filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`);
}

export function downloadAsCsv(rows: Record<string, unknown>[], filename: string) {
  if (!rows.length) return;
  const flat = rows.map((r) => {
    const o: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(r)) {
      o[k] = Array.isArray(v) || (typeof v === "object" && v !== null) ? JSON.stringify(v) : v;
    }
    return o;
  });
  const ws = XLSX.utils.json_to_sheet(flat);
  const csv = "\uFEFF" + XLSX.utils.sheet_to_csv(ws);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename.endsWith(".csv") ? filename : `${filename}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function applyValidRows(
  table: UploadTableType,
  validRows: Record<string, unknown>[],
  ds: LearnOpsDataset
): LearnOpsDataset {
  const next: LearnOpsDataset = {
    ...ds,
    employees: [...ds.employees],
    courses: [...ds.courses],
    enrollments: [...ds.enrollments],
    surveys: [...ds.surveys],
  };

  if (table === "employees") {
    for (const r of validRows) {
      next.employees.push({
        id: String(r.id).trim(),
        name: String(r.name).trim(),
        email: String(r.email || `${String(r.id).toLowerCase()}@demo-learnops.local`),
        department: String(r.department) as Department,
        rank: (String(r.rank || "사원") as Employee["rank"]),
        jobRole: String(r.jobRole || "일반"),
        joinDate: String(r.joinDate),
        isNewHire: String(r.isNewHire) === "true" || String(r.joinDate) >= "2026-10-01",
        skills: r.skills ? String(r.skills).replace(/[\[\]"]/g, "").split(",").map((s) => s.trim()).filter(Boolean) : [],
        interests: [],
        learningGoal: String(r.learningGoal || "직무 역량 강화"),
      });
    }
  } else if (table === "courses") {
    for (const r of validRows) {
      const c: Course = {
        id: String(r.id).trim(),
        title: String(r.title).trim(),
        category: (String(r.category || "직무 역량 강화") as Course["category"]),
        description: String(r.description || ""),
        instructor: String(r.instructor || "배정 예정"),
        deliveryMode: (String(r.deliveryMode || "온라인 실시간") as Course["deliveryMode"]),
        difficulty: (String(r.difficulty || "초급") as Course["difficulty"]),
        isMandatory: String(r.isMandatory) === "true",
        targetDepartments: [],
        targetRanks: [],
        startDate: String(r.startDate),
        endDate: String(r.endDate),
        startTime: String(r.startTime || "14:00"),
        endTime: String(r.endTime || "16:00"),
        deadlineDate: String(r.deadlineDate || r.endDate),
        durationHours: Number(r.durationHours || 2),
        capacity: Number(r.capacity || 30),
        location: String(r.location || "온라인"),
        completionCriteria: { minAttendancePct: 80, minScore: 60, requiresSurvey: true },
        targetSkills: [],
        materials: [],
        budgetAllocated: Number(r.budgetAllocated || 0),
        budgetActual: Number(r.budgetActual || 0),
        status: (String(r.status || "모집중") as Course["status"]),
      };
      next.courses.push(c);
    }
  } else if (table === "enrollments") {
    validRows.forEach((r, idx) => {
      const enr: Enrollment = {
        id: String(r.id || `ENR-UP-${Date.now()}-${idx}`),
        employeeId: String(r.employeeId).trim(),
        courseId: String(r.courseId).trim(),
        enrolledDate: String(r.enrolledDate || ds.referenceDate),
        status: (String(r.status || "신청") as Enrollment["status"]),
        attendanceRate: Number(r.attendanceRate || 0),
        score: r.score === "" || r.score === undefined ? null : Number(r.score),
        completionStatus: (String(r.completionStatus || "진행중") as Enrollment["completionStatus"]),
        completedDate: r.completedDate ? String(r.completedDate) : null,
      };
      next.enrollments.push(enr);
    });
  } else if (table === "attendance" || table === "completions") {
    for (const r of validRows) {
      const empId = String(r.employeeId).trim();
      const courseId = String(r.courseId).trim();
      const targetIdx = next.enrollments.findIndex((e) => e.employeeId === empId && e.courseId === courseId);
      if (targetIdx >= 0) {
        const cur = next.enrollments[targetIdx];
        next.enrollments[targetIdx] = {
          ...cur,
          status: r.status ? (String(r.status) as Enrollment["status"]) : cur.status,
          attendanceRate: r.attendanceRate !== undefined && r.attendanceRate !== "" ? Number(r.attendanceRate) : cur.attendanceRate,
          score: r.score !== undefined && r.score !== "" ? Number(r.score) : cur.score,
          completionStatus: r.completionStatus ? (String(r.completionStatus) as Enrollment["completionStatus"]) : cur.completionStatus,
          completedDate: r.completedDate ? String(r.completedDate) : cur.completedDate,
        };
      }
    }
  } else if (table === "surveys") {
    validRows.forEach((r, idx) => {
      const emp = next.employees.find((e) => e.id === String(r.employeeId).trim());
      const s: SurveyResponse = {
        id: String(r.id || `SRV-UP-${Date.now()}-${idx}`),
        courseId: String(r.courseId).trim(),
        employeeId: String(r.employeeId).trim(),
        department: emp?.department ?? "경영지원",
        submittedDate: String(r.submittedDate || ds.referenceDate),
        overallScore: Number(r.overallScore),
        usefulnessScore: Number(r.usefulnessScore || r.overallScore),
        instructorScore: Number(r.instructorScore || r.overallScore),
        recommendScore: Number(r.recommendScore || Math.min(10, Number(r.overallScore) * 2)),
        comment: String(r.comment || ""),
      };
      next.surveys.push(s);
    });
  } else if (table === "budgets") {
    for (const r of validRows) {
      const cid = String(r.courseId).trim();
      const idx = next.courses.findIndex((c) => c.id === cid);
      if (idx >= 0) {
        next.courses[idx] = {
          ...next.courses[idx],
          budgetAllocated: Number(r.budgetAllocated),
          budgetActual: Number(r.budgetActual),
        };
      }
    }
  }

  return next;
}
