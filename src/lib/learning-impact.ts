import { daysBetween } from "./analytics";
import {
  Course,
  DataEntrySource,
  Department,
  FollowupSurvey,
  LearnOpsDataset,
  PrePostAssessment,
  Rank,
  SimulationFilterMode,
  UNAPPLIED_REASONS,
  UnappliedReason,
} from "./types";

export function isAutoSimulatedRecord(r: {
  id: string;
  isSimulated?: boolean;
  dataSource?: DataEntrySource;
}): boolean {
  if (r.dataSource === "자동모의생성") return true;
  if (r.isSimulated === true && /^(PP|SRV|FU)-BATCH-/.test(r.id)) return true;
  return false;
}

export function isUserEnteredRecord(r: {
  isSimulated?: boolean;
  dataSource?: DataEntrySource;
}): boolean {
  return r.dataSource === "직접입력" || r.dataSource === "업로드" || r.isSimulated === false;
}

// ──────────────────── Statistical Primitives (Pure TypeScript) ────────────────────

export function mean(vals: number[]): number {
  if (!vals.length) return 0;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

export function median(vals: number[]): number {
  if (!vals.length) return 0;
  const s = [...vals].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? (s[mid - 1] + s[mid]) / 2 : s[mid];
}

export function sampleStdDev(vals: number[]): number {
  if (vals.length < 2) return 0;
  const m = mean(vals);
  const variance = vals.reduce((acc, x) => acc + (x - m) ** 2, 0) / (vals.length - 1);
  return Math.sqrt(variance);
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}
function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

export function formatPValueDisplay(pValue: number): string {
  if (!Number.isFinite(pValue)) return "N/A";
  return pValue < 0.001 ? "p < 0.001" : `p = ${pValue.toFixed(4)}`;
}

function logGamma(z: number): number {
  const p = [
    676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012,
    9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (z < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  }
  const zm = z - 1;
  let x = 0.99999999999980993;
  for (let i = 0; i < p.length; i++) x += p[i] / (zm + i + 1);
  const t = zm + p.length - 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (zm + 0.5) * Math.log(t) - t + Math.log(x);
}

function betacf(a: number, b: number, x: number): number {
  const MAXIT = 200;
  const EPS = 3e-7;
  const FPMIN = 1e-30;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= MAXIT; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}

function regularizedIncompleteBeta(a: number, b: number, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(
    logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x)
  );
  if (x < (a + 1) / (a + b + 2)) {
    return (bt * betacf(a, b, x)) / a;
  }
  return 1 - (bt * betacf(b, a, 1 - x)) / b;
}

export function twoTailedTPValue(tStat: number, df: number): number {
  if (df <= 0 || !Number.isFinite(tStat)) return 1;
  if (tStat === 0) return 1;
  const x = df / (df + tStat * tStat);
  return Math.max(0, Math.min(1, regularizedIncompleteBeta(df / 2, 0.5, x)));
}

function tCritical95(df: number): number {
  const table: Record<number, number> = {
    1: 12.706, 2: 4.303, 3: 3.182, 4: 2.776, 5: 2.571,
    6: 2.447, 7: 2.365, 8: 2.306, 9: 2.262, 10: 2.228,
    12: 2.179, 15: 2.131, 20: 2.086, 25: 2.060, 30: 2.042,
    40: 2.021, 60: 2.000, 120: 1.980, 400: 1.966,
  };
  if (df <= 1) return 12.706;
  if (df >= 400) return 1.965;
  const keys = Object.keys(table).map(Number).sort((a, b) => a - b);
  for (let i = 0; i < keys.length - 1; i++) {
    const k1 = keys[i];
    const k2 = keys[i + 1];
    if (df >= k1 && df <= k2) {
      const ratio = (df - k1) / (k2 - k1);
      return table[k1] + ratio * (table[k2] - table[k1]);
    }
  }
  return 1.96;
}

function normalCdf(z: number): number {
  const sign = z < 0 ? -1 : 1;
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const y =
    1 -
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t) *
      Math.exp(-x * x);
  return 0.5 * (1 + sign * y);
}

// Deterministic Mulberry32 PRNG for reproducible cluster bootstrap
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Employee-level cluster bootstrap (resamples unique employees with replacement)
 * so repeated observations from the same employee do not artificially narrow the CI.
 */
export function computeClusterBootstrapCi(
  employeeClusters: number[][],
  iterations = 1000,
  seed = 20261229
): { ci95Low: number; ci95High: number; iterations: number } | null {
  const m = employeeClusters.length;
  if (m < 5) return null;
  const rng = mulberry32(seed);
  const bootMeans: number[] = [];
  for (let b = 0; b < iterations; b++) {
    let sum = 0;
    let cnt = 0;
    for (let i = 0; i < m; i++) {
      const idx = Math.floor(rng() * m);
      const cluster = employeeClusters[idx];
      for (let j = 0; j < cluster.length; j++) {
        sum += cluster[j];
        cnt++;
      }
    }
    if (cnt > 0) bootMeans.push(sum / cnt);
  }
  bootMeans.sort((a, b) => a - b);
  const loIdx = Math.floor(0.025 * (bootMeans.length - 1));
  const hiIdx = Math.ceil(0.975 * (bootMeans.length - 1));
  return {
    ci95Low: round2(bootMeans[loIdx]),
    ci95High: round2(bootMeans[hiIdx]),
    iterations,
  };
}

/**
 * Deduplicate duplicate (employeeId, courseId) pre/post assessment rows
 * by keeping the most complete / latest record per employee-course pair.
 */
export function deduplicatePrePostRecords(records: PrePostAssessment[]): {
  cleaned: PrePostAssessment[];
  deduplicatedCount: number;
} {
  const byPair = new Map<string, PrePostAssessment>();
  let deduplicatedCount = 0;

  for (const r of records) {
    const key = `${r.employeeId}::${r.courseId}`;
    const prev = byPair.get(key);
    if (!prev) {
      byPair.set(key, r);
      continue;
    }
    deduplicatedCount++;
    const prevComplete = typeof prev.preScore === "number" && typeof prev.postScore === "number" ? 1 : 0;
    const curComplete = typeof r.preScore === "number" && typeof r.postScore === "number" ? 1 : 0;
    const prevDate = prev.postDate ?? prev.preDate ?? "";
    const curDate = r.postDate ?? r.preDate ?? "";
    if (curComplete > prevComplete || (curComplete === prevComplete && curDate >= prevDate)) {
      byPair.set(key, r);
    }
  }
  return { cleaned: [...byPair.values()], deduplicatedCount };
}

export interface PairedStatTestResult {
  eligible: boolean;
  zeroVariance?: boolean;
  insufficientReason?: string;
  analysisUnit: "unique_employee" | "course_participant" | "course_record_descriptive";
  unitLabel: "명" | "건";
  matchedCount: number; // n for this test unit (unique employees for employee-level, matched participants for course-level)
  matchedRecordCount: number; // underlying matched (employee x course) records
  uniqueEmployeeCount: number; // distinct employees in matched records
  analyzedCourseCount: number; // distinct courses with >= 1 matched record
  totalRecords: number; // all pre/post records (matched + preOnly + postOnly + neither)
  preOnlyCount: number;
  postOnlyCount: number;
  deduplicatedCount: number;
  preMean: number;
  preMedian: number;
  preSd: number;
  postMean: number;
  postMedian: number;
  postSd: number;
  meanDiff: number;
  medianDiff: number;
  diffSd: number;
  pctChange: number;
  ci95Low: number;
  ci95High: number;
  bootstrapCi95Low: number | null;
  bootstrapCi95High: number | null;
  tStat: number;
  df: number;
  pValue: number;
  pValueDisplay: string;
  cohensDz: number;
  effectSizeLabel: "작음" | "중간" | "큼" | "미산출";
  wilcoxonW: number | null;
  wilcoxonPValue: number | null;
  recommendedTest:
    | "대응표본 t-test (고유 직원 단위)"
    | "대응표본 t-test"
    | "Wilcoxon 부호순위 검정(병행)"
    | "표본 부족(검정 미실시)"
    | "분산 0(검정 불가)"
    | "기술통계·군집 부트스트랩(반복 관측 포함)";
  plainLanguageExplanation: string;
}

export interface RecordLevelPrePostSummary {
  totalRecords: number;
  matchedRecords: number;
  uniqueMatchedEmployees: number;
  analyzedCourseCount: number;
  preOnlyCount: number;
  postOnlyCount: number;
  deduplicatedCount: number;
  preMean: number;
  preMedian: number;
  preSd: number;
  postMean: number;
  postMedian: number;
  postSd: number;
  meanDiff: number;
  medianDiff: number;
  diffSd: number;
  pctChange: number;
  clusterBootstrapCi95Low: number | null;
  clusterBootstrapCi95High: number | null;
  bootstrapIterations: number;
  note: string;
}

function runCorePairedTest(
  pres: number[],
  posts: number[],
  meta: {
    analysisUnit: PairedStatTestResult["analysisUnit"];
    unitLabel: "명" | "건";
    matchedRecordCount: number;
    uniqueEmployeeCount: number;
    analyzedCourseCount: number;
    totalRecords: number;
    preOnlyCount: number;
    postOnlyCount: number;
    deduplicatedCount: number;
    bootstrapCi: { ci95Low: number; ci95High: number } | null;
  }
): PairedStatTestResult {
  const n = pres.length;
  const diffs = pres.map((pre, i) => posts[i] - pre);

  if (n < 5) {
    return {
      eligible: false,
      zeroVariance: false,
      insufficientReason: `동일 참여자(사전·사후 모두 응시) 표본이 ${n}${meta.unitLabel}으로 최소 기준(5${meta.unitLabel}) 미만이어서 통계적 검정과 신뢰구간을 표시하지 않습니다.`,
      analysisUnit: meta.analysisUnit,
      unitLabel: meta.unitLabel,
      matchedCount: n,
      matchedRecordCount: meta.matchedRecordCount,
      uniqueEmployeeCount: meta.uniqueEmployeeCount,
      analyzedCourseCount: meta.analyzedCourseCount,
      totalRecords: meta.totalRecords,
      preOnlyCount: meta.preOnlyCount,
      postOnlyCount: meta.postOnlyCount,
      deduplicatedCount: meta.deduplicatedCount,
      preMean: n ? round2(mean(pres)) : 0,
      preMedian: n ? round2(median(pres)) : 0,
      preSd: n >= 2 ? round2(sampleStdDev(pres)) : 0,
      postMean: n ? round2(mean(posts)) : 0,
      postMedian: n ? round2(median(posts)) : 0,
      postSd: n >= 2 ? round2(sampleStdDev(posts)) : 0,
      meanDiff: n ? round2(mean(diffs)) : 0,
      medianDiff: n ? round2(median(diffs)) : 0,
      diffSd: n >= 2 ? round2(sampleStdDev(diffs)) : 0,
      pctChange: n && mean(pres) > 0 ? round1(((mean(posts) - mean(pres)) / mean(pres)) * 100) : 0,
      ci95Low: 0,
      ci95High: 0,
      bootstrapCi95Low: null,
      bootstrapCi95High: null,
      tStat: 0,
      df: Math.max(0, n - 1),
      pValue: 1,
      pValueDisplay: "N/A",
      cohensDz: 0,
      effectSizeLabel: "미산출",
      wilcoxonW: null,
      wilcoxonPValue: null,
      recommendedTest: "표본 부족(검정 미실시)",
      plainLanguageExplanation: `동일 참여자 표본(${n}${meta.unitLabel})이 부족해 통계적 유의성을 판단할 수 없습니다. 추가 응답 수집 후 재분석이 필요합니다.`,
    };
  }

  const preM = mean(pres);
  const postM = mean(posts);
  const diffM = mean(diffs);
  const diffS = sampleStdDev(diffs);
  const pctChange = preM > 0 ? round1(((postM - preM) / preM) * 100) : 0;

  // Guard: zero variance (all differences identical) -> cannot compute t-statistic / Cohen's d
  if (diffS === 0 || !Number.isFinite(diffS)) {
    return {
      eligible: false,
      zeroVariance: true,
      insufficientReason: `사전·사후 변화량의 표준편차가 0(모든 참여자의 변화량이 ${round2(diffM)}점으로 동일)이어서 t-통계량과 효과크기(Cohen's d)를 산출할 수 없습니다.`,
      analysisUnit: meta.analysisUnit,
      unitLabel: meta.unitLabel,
      matchedCount: n,
      matchedRecordCount: meta.matchedRecordCount,
      uniqueEmployeeCount: meta.uniqueEmployeeCount,
      analyzedCourseCount: meta.analyzedCourseCount,
      totalRecords: meta.totalRecords,
      preOnlyCount: meta.preOnlyCount,
      postOnlyCount: meta.postOnlyCount,
      deduplicatedCount: meta.deduplicatedCount,
      preMean: round2(preM),
      preMedian: round2(median(pres)),
      preSd: round2(sampleStdDev(pres)),
      postMean: round2(postM),
      postMedian: round2(median(posts)),
      postSd: round2(sampleStdDev(posts)),
      meanDiff: round2(diffM),
      medianDiff: round2(median(diffs)),
      diffSd: 0,
      pctChange,
      ci95Low: round2(diffM),
      ci95High: round2(diffM),
      bootstrapCi95Low: round2(diffM),
      bootstrapCi95High: round2(diffM),
      tStat: 0,
      df: n - 1,
      pValue: 1,
      pValueDisplay: "N/A (분산 0)",
      cohensDz: 0,
      effectSizeLabel: "미산출",
      wilcoxonW: null,
      wilcoxonPValue: null,
      recommendedTest: "분산 0(검정 불가)",
      plainLanguageExplanation: `동일 참여자 ${n}${meta.unitLabel}의 점수 변화가 모두 ${diffM > 0 ? "+" : ""}${round1(diffM)}점으로 분산이 0이므로 대응표본 t-검정을 적용할 수 없습니다.`,
    };
  }

  const se = diffS / Math.sqrt(n);
  const df = n - 1;
  const tStat = diffM / se;
  const pValue = twoTailedTPValue(tStat, df);
  const pValueDisplay = formatPValueDisplay(pValue);
  const tCrit = tCritical95(df);
  const ciLow = diffM - tCrit * se;
  const ciHigh = diffM + tCrit * se;
  const cohensDz = diffM / diffS;
  const absD = Math.abs(cohensDz);
  const effectSizeLabel: PairedStatTestResult["effectSizeLabel"] =
    absD >= 0.8 ? "큼" : absD >= 0.5 ? "중간" : "작음";

  // Wilcoxon signed-rank test (non-parametric complement)
  const nonZero = diffs.filter((d) => d !== 0).map((d) => ({ sign: d > 0 ? 1 : -1, abs: Math.abs(d) }));
  nonZero.sort((a, b) => a.abs - b.abs);
  let wPlus = 0;
  let wMinus = 0;
  let i = 0;
  while (i < nonZero.length) {
    let j = i;
    while (j + 1 < nonZero.length && nonZero[j + 1].abs === nonZero[i].abs) j++;
    const avgRank = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) {
      if (nonZero[k].sign > 0) wPlus += avgRank;
      else wMinus += avgRank;
    }
    i = j + 1;
  }
  const nr = nonZero.length;
  let wilcoxonP: number | null = null;
  if (nr >= 6) {
    const muW = (nr * (nr + 1)) / 4;
    const sigmaW = Math.sqrt((nr * (nr + 1) * (2 * nr + 1)) / 24);
    const zW = sigmaW > 0 ? (Math.abs(wPlus - muW) - 0.5) / sigmaW : 0;
    wilcoxonP = round4(Math.max(0, Math.min(1, 2 * (1 - normalCdf(zW)))));
  }

  const recommendedTest: PairedStatTestResult["recommendedTest"] =
    n < 30
      ? "Wilcoxon 부호순위 검정(병행)"
      : meta.analysisUnit === "unique_employee"
      ? "대응표본 t-test (고유 직원 단위)"
      : "대응표본 t-test";

  const unitPhrase =
    meta.analysisUnit === "unique_employee"
      ? `중복 참여를 직원별로 통합한 고유 참여 직원 ${n}명(대응 기록 ${meta.matchedRecordCount}건)`
      : `동일 과정 참여자 ${n}${meta.unitLabel}`;

  const sigText =
    pValue < 0.05
      ? `${unitPhrase}의 평균 점수가 ${round2(preM)}점에서 ${round2(postM)}점으로 평균 ${diffM > 0 ? "+" : ""}${round2(diffM)}점 변화했습니다(95% 신뢰구간 [${round2(ciLow)}, ${round2(ciHigh)}]점, ${pValueDisplay}, 효과크기 '${effectSizeLabel}', Cohen's d=${round2(cohensDz)}).`
      : `${unitPhrase}의 평균 변화는 ${diffM > 0 ? "+" : ""}${round2(diffM)}점이나(${pValueDisplay}), 통계적으로 뚜렷한 차이라고 단정하기 어렵습니다.`;

  return {
    eligible: true,
    zeroVariance: false,
    analysisUnit: meta.analysisUnit,
    unitLabel: meta.unitLabel,
    matchedCount: n,
    matchedRecordCount: meta.matchedRecordCount,
    uniqueEmployeeCount: meta.uniqueEmployeeCount,
    analyzedCourseCount: meta.analyzedCourseCount,
    totalRecords: meta.totalRecords,
    preOnlyCount: meta.preOnlyCount,
    postOnlyCount: meta.postOnlyCount,
    deduplicatedCount: meta.deduplicatedCount,
    preMean: round2(preM),
    preMedian: round2(median(pres)),
    preSd: round2(sampleStdDev(pres)),
    postMean: round2(postM),
    postMedian: round2(median(posts)),
    postSd: round2(sampleStdDev(posts)),
    meanDiff: round2(diffM),
    medianDiff: round2(median(diffs)),
    diffSd: round2(diffS),
    pctChange,
    ci95Low: round2(ciLow),
    ci95High: round2(ciHigh),
    bootstrapCi95Low: meta.bootstrapCi?.ci95Low ?? null,
    bootstrapCi95High: meta.bootstrapCi?.ci95High ?? null,
    tStat: round2(tStat),
    df,
    pValue: round4(pValue),
    pValueDisplay,
    cohensDz: round2(cohensDz),
    effectSizeLabel,
    wilcoxonW: nr >= 6 ? round1(Math.min(wPlus, wMinus)) : null,
    wilcoxonPValue: wilcoxonP,
    recommendedTest,
    plainLanguageExplanation: `${sigText} 95% 신뢰구간은 동일 조건에서 표본을 반복 추출해 추정할 때 모평균 변화를 포함하는 구간 추정치이며 개별 참여자의 변화 범위를 뜻하지 않습니다. 또한 대조군이 없는 단일집단 관찰이므로 교육만의 순수 인과 효과로 단정하지 않습니다.`,
  };
}

/**
 * C. Individual course paired analysis (deduplicates repeated employeeId::courseId pairs).
 * Also supports direct unit testing on single-course assessment arrays.
 */
export function runPairedPrePostAnalysis(records: PrePostAssessment[]): PairedStatTestResult {
  const { cleaned, deduplicatedCount } = deduplicatePrePostRecords(records);
  const matched = cleaned.filter(
    (r) => typeof r.preScore === "number" && Number.isFinite(r.preScore) && typeof r.postScore === "number" && Number.isFinite(r.postScore)
  );
  const preOnlyCount = cleaned.filter((r) => typeof r.preScore === "number" && r.postScore === null).length;
  const postOnlyCount = cleaned.filter((r) => r.preScore === null && typeof r.postScore === "number").length;

  const uniqueEmps = new Set(matched.map((r) => r.employeeId)).size;
  const analyzedCourses = new Set(matched.map((r) => r.courseId)).size;

  // If multiple courses per employee exist, run unique-employee aggregation automatically
  // so repeated observations are never silently treated as independent subjects!
  if (matched.length > uniqueEmps && analyzedCourses > 1) {
    return runEmployeeLevelPrePostAnalysis(records);
  }

  const pres = matched.map((r) => r.preScore!);
  const posts = matched.map((r) => r.postScore!);
  const empClusters = matched.map((r) => [r.postScore! - r.preScore!]);
  const boot = computeClusterBootstrapCi(empClusters, 1000);

  return runCorePairedTest(pres, posts, {
    analysisUnit: "course_participant",
    unitLabel: "명",
    matchedRecordCount: matched.length,
    uniqueEmployeeCount: uniqueEmps,
    analyzedCourseCount: analyzedCourses,
    totalRecords: cleaned.length,
    preOnlyCount,
    postOnlyCount,
    deduplicatedCount,
    bootstrapCi: boot,
  });
}

/**
 * B. Employee-level paired statistical test (aggregates per unique employee first
 * to eliminate repeated-observation dependence across multiple courses).
 */
export function runEmployeeLevelPrePostAnalysis(records: PrePostAssessment[]): PairedStatTestResult {
  const { cleaned, deduplicatedCount } = deduplicatePrePostRecords(records);
  const matched = cleaned.filter(
    (r) => typeof r.preScore === "number" && Number.isFinite(r.preScore) && typeof r.postScore === "number" && Number.isFinite(r.postScore)
  );
  const preOnlyCount = cleaned.filter((r) => typeof r.preScore === "number" && r.postScore === null).length;
  const postOnlyCount = cleaned.filter((r) => r.preScore === null && typeof r.postScore === "number").length;
  const analyzedCourses = new Set(matched.map((r) => r.courseId)).size;

  const byEmp = new Map<string, PrePostAssessment[]>();
  for (const r of matched) {
    if (!byEmp.has(r.employeeId)) byEmp.set(r.employeeId, []);
    byEmp.get(r.employeeId)!.push(r);
  }

  const empPres: number[] = [];
  const empPosts: number[] = [];
  const empMeanDiffClusters: number[][] = [];
  for (const list of byEmp.values()) {
    const pMean = mean(list.map((x) => x.preScore!));
    const qMean = mean(list.map((x) => x.postScore!));
    empPres.push(pMean);
    empPosts.push(qMean);
    empMeanDiffClusters.push([qMean - pMean]);
  }

  const boot = computeClusterBootstrapCi(empMeanDiffClusters, 1000);

  return runCorePairedTest(empPres, empPosts, {
    analysisUnit: "unique_employee",
    unitLabel: "명",
    matchedRecordCount: matched.length,
    uniqueEmployeeCount: byEmp.size,
    analyzedCourseCount: analyzedCourses,
    totalRecords: cleaned.length,
    preOnlyCount,
    postOnlyCount,
    deduplicatedCount,
    bootstrapCi: boot,
  });
}

/**
 * A. Record-level descriptive statistics (course x participant records, e.g., 896 records)
 * paired with employee-cluster bootstrap 95% CI to properly account for repeated measures.
 */
export function runRecordLevelPrePostSummary(records: PrePostAssessment[]): RecordLevelPrePostSummary {
  const { cleaned, deduplicatedCount } = deduplicatePrePostRecords(records);
  const matched = cleaned.filter(
    (r) => typeof r.preScore === "number" && Number.isFinite(r.preScore) && typeof r.postScore === "number" && Number.isFinite(r.postScore)
  );
  const preOnlyCount = cleaned.filter((r) => typeof r.preScore === "number" && r.postScore === null).length;
  const postOnlyCount = cleaned.filter((r) => r.preScore === null && typeof r.postScore === "number").length;

  const byEmpDiffs = new Map<string, number[]>();
  for (const r of matched) {
    if (!byEmpDiffs.has(r.employeeId)) byEmpDiffs.set(r.employeeId, []);
    byEmpDiffs.get(r.employeeId)!.push(r.postScore! - r.preScore!);
  }
  const analyzedCourses = new Set(matched.map((r) => r.courseId)).size;

  const pres = matched.map((r) => r.preScore!);
  const posts = matched.map((r) => r.postScore!);
  const diffs = matched.map((r) => r.postScore! - r.preScore!);
  const preM = mean(pres);
  const postM = mean(posts);
  const diffM = mean(diffs);
  const boot = computeClusterBootstrapCi([...byEmpDiffs.values()], 1000);

  return {
    totalRecords: cleaned.length,
    matchedRecords: matched.length,
    uniqueMatchedEmployees: byEmpDiffs.size,
    analyzedCourseCount: analyzedCourses,
    preOnlyCount,
    postOnlyCount,
    deduplicatedCount,
    preMean: round2(preM),
    preMedian: round2(median(pres)),
    preSd: round2(sampleStdDev(pres)),
    postMean: round2(postM),
    postMedian: round2(median(posts)),
    postSd: round2(sampleStdDev(posts)),
    meanDiff: round2(diffM),
    medianDiff: round2(median(diffs)),
    diffSd: round2(sampleStdDev(diffs)),
    pctChange: preM > 0 ? round1(((postM - preM) / preM) * 100) : 0,
    clusterBootstrapCi95Low: boot?.ci95Low ?? null,
    clusterBootstrapCi95High: boot?.ci95High ?? null,
    bootstrapIterations: boot?.iterations ?? 0,
    note: `교육과정별 대응 평가 기록 ${matched.length}건(고유 참여 직원 ${byEmpDiffs.size}명, 분석 대상 ${analyzedCourses}개 과정) 기준 기술통계입니다. 동일 직원의 복수 과정 참여가 포함되어 독립 표본으로 간주하지 않으며, 직원 단위 군집 부트스트랩(1,000회)으로 95% 신뢰구간을 산출했습니다.`,
  };
}

export function getCheckpointAvailability(course: Course, referenceDate: string) {
  const isEnded = course.status === "종료" || course.endDate <= referenceDate;
  const elapsedDays = isEnded ? daysBetween(course.endDate, referenceDate) : -1;
  return {
    isEnded,
    elapsedDays,
    day7Ready: isEnded && elapsedDays >= 7,
    day30Ready: isEnded && elapsedDays >= 30,
    day90Ready: isEnded && elapsedDays >= 90,
  };
}

export function filterValidFollowupsByDate(
  followups: FollowupSurvey[],
  courses: Course[],
  referenceDate: string
): {
  valid: FollowupSurvey[];
  blockedFutureCount: number;
  blockedBeforeEndCount: number;
  deduplicatedCount: number;
} {
  const courseMap = new Map(courses.map((c) => [c.id, c]));
  const byKey = new Map<string, FollowupSurvey>();
  let blockedFutureCount = 0;
  let blockedBeforeEndCount = 0;
  let deduplicatedCount = 0;

  for (const f of followups) {
    const c = courseMap.get(f.courseId);
    if (!c) continue;
    if (f.submittedDate < c.endDate) {
      blockedBeforeEndCount++;
      continue;
    }
    const elapsed = daysBetween(c.endDate, referenceDate);
    if (elapsed < f.checkpointDays || f.submittedDate > referenceDate) {
      blockedFutureCount++;
      continue;
    }
    const key = `${f.employeeId}::${f.courseId}::${f.checkpointDays}`;
    const prev = byKey.get(key);
    if (prev) {
      deduplicatedCount++;
      if (f.submittedDate >= prev.submittedDate) byKey.set(key, f);
    } else {
      byKey.set(key, f);
    }
  }
  return { valid: [...byKey.values()], blockedFutureCount, blockedBeforeEndCount, deduplicatedCount };
}

export type MatrixQuadrant =
  | "excellent"
  | "needs_practice"
  | "needs_delivery"
  | "needs_redesign"
  | "insufficient_data";

export interface TimelinePoint {
  checkpoint: string;
  checkpointDays: 7 | 30 | 90;
  appliedCount: number;
  responses: number;
  uniqueEmployees: number;
  applyRate: number | null;
  avgScore: number | null;
  eligibleCourses: number;
}

export interface CourseRetentionItem {
  courseId: string;
  title: string;
  day30AppliedCount: number;
  day30AppliedAndDay90Responded: number; // denominator
  day90RetainedCount: number; // numerator
  day90DroppedCount: number;
  day90MissingCount: number; // non-response / not-ready (never counted as unapplied!)
  retentionRate: number | null; // null if denominator === 0
}

export interface RetentionAnalysisResult {
  day30AppliedTotal: number;
  day30AppliedAndDay90Responded: number; // denominator (e.g. 81)
  day90RetainedCount: number; // numerator (e.g. 44)
  day90DroppedCount: number; // 30d applied -> 90d unapplied (e.g. 37)
  day90NotReadyCount: number; // 30d applied, course < 90d elapsed (e.g. 140)
  day90NonResponseCount: number; // 30d applied, course >= 90d elapsed, no 90d response (e.g. 85)
  day90TotalMissingCount: number; // notReady + nonResponse (e.g. 225)
  retentionRate: number | null; // 44/81 = 54.3%
  day7AppliedTotal: number;
  day7AppliedAndDay30Responded: number;
  day30RetainedFromDay7Count: number;
  day7To30RetentionRate: number | null;
  courseRetention: CourseRetentionItem[];
  methodologyNote: string;
}

export interface CourseImpactItem {
  course: Course;
  enrolledCount: number;
  attendedCount: number;
  completedCount: number;
  completionRate: number;
  avgSatisfaction: number | null;
  satisfactionResponses: number;
  statTest: PairedStatTestResult;
  availability: ReturnType<typeof getCheckpointAvailability>;
  day7ApplyRate: number | null;
  day7AppliedCount: number;
  day7Responses: number;
  day30ApplyRate: number | null;
  day30AppliedCount: number;
  day30Responses: number;
  day30ResponseRate: number | null;
  day90ApplyRate: number | null;
  day90AppliedCount: number;
  day90Responses: number;
  actualRetentionRate: number | null; // 30d applied & 90d responded -> 90d applied
  actualRetentionNumerator: number;
  actualRetentionDenominator: number;
  continuedLearningRate: number | null;
  avgWeeklySavedMinutes: number | null;
  quadrant: MatrixQuadrant;
  quadrantLabel: string;
  quadrantAction: string;
  decayDetected: boolean;
  decayBasisNote: string;
}

export interface LearningImpactAnalysisResult {
  referenceDate: string;
  satThreshold: number;
  applyThreshold: number;
  blockedFutureFollowups: number;
  blockedBeforeEndFollowups: number;
  deduplicatedFollowups: number;
  kpi: {
    completionRate: number;
    avgSatisfaction: number;
    // Separated Pre/Post counts (NEVER conflate 896 records with 434 unique employees!)
    totalPrePostRecords: number; // e.g., 1,108
    matchedPrePostRecords: number; // e.g., 896
    uniqueMatchedEmployees: number; // e.g., 434
    analyzedCourseCount: number; // e.g., 25
    preOnlyRecords: number; // e.g., 146
    postOnlyRecords: number; // e.g., 66
    prePostEmployeeMeanDiff: number; // e.g., +15.61 (unique employee basis)
    prePostRecordMeanDiff: number; // e.g., +15.97 (record basis)
    prePostAvgDelta: number; // alias of prePostEmployeeMeanDiff
    totalMatchedPrePost: number; // alias of uniqueMatchedEmployees
    // Separated Application Rate vs Actual Retention Rate!
    day7ApplyRate: number | null; // 419/588 = 71.3%
    day30ApplyRate: number | null; // 306/488 = 62.7%
    day90ApplyRate: number | null; // 115/235 = 48.9% (90d application rate, NOT retention!)
    actualDay90RetentionRate: number | null; // 44/81 = 54.3% (30d applied -> 90d still applied)
    day90RetentionRate: number | null; // alias of actualDay90RetentionRate
    matchedCohortCount: number; // 78 (7d+30d+90d all responded)
    followupResponseRate: number;
    estimatedCostBenefitRatio: string;
    totalAttendedEligible: number;
  };
  kirkpatrick: {
    level: string;
    name: string;
    measurableNow: string;
    measuredSummary: string;
    additionalDataNeeded: string;
  }[];
  aiSpecificMetrics: {
    pairedCount: number;
    aiExperienceRate: number;
    avgWeeklyAiFreqBefore: number;
    avgWeeklyAiFreqAfter: number;
    avgConfidenceBefore: number;
    avgConfidenceAfter: number;
    avgPromptSkillBefore: number;
    avgPromptSkillAfter: number;
    automationExpBeforePct: number;
    automationExpAfterPct: number;
    avgTaskMinutesBefore: number;
    avgTaskMinutesAfter: number;
    avgReportMinutesBefore: number;
    avgReportMinutesAfter: number;
    continuedLearningRate: number;
  };
  // ① All valid respondents per checkpoint (application rate)
  timelineSeries: TimelinePoint[];
  // ② Matched longitudinal cohort (same employeeId x courseId across 7d, 30d, 90d)
  matchedCohortSummary: {
    cohortRecordCount: number;
    cohortUniqueEmployees: number;
    timeline: TimelinePoint[];
    note: string;
  };
  // ③ Actual retention rate (30d applied & 90d responded -> 90d still applied)
  retentionAnalysis: RetentionAnalysisResult;
  // Separated Statistical Analyses (A, B, C)
  recordLevelStats: RecordLevelPrePostSummary; // A: 896 records descriptive + cluster bootstrap
  employeeLevelStats: PairedStatTestResult; // B: 434 unique employees primary paired test
  overallStatTest: PairedStatTestResult; // points to employeeLevelStats (never 896 independent!)
  courseImpacts: CourseImpactItem[]; // C: per-course same-participant analysis
  matrixCounts: Record<MatrixQuadrant, number>;
  byDepartment: {
    department: Department;
    uniqueEmployees: number;
    matchedRecords: number;
    matchedCount: number; // unique employees (consistent with unit '명')
    preMean: number;
    postMean: number;
    scoreDelta: number;
    recordScoreDelta: number;
    day30ApplyRate: number | null;
    day30AppliedCount: number;
    day30Responses: number;
    smallSampleProtected: boolean;
  }[];
  byRank: {
    rank: Rank;
    uniqueEmployees: number;
    matchedRecords: number;
    matchedCount: number; // unique employees
    scoreDelta: number;
    recordScoreDelta: number;
    day30ApplyRate: number | null;
    day30AppliedCount: number;
    day30Responses: number;
    smallSampleProtected: boolean;
  }[];
  unappliedReasons: {
    reason: UnappliedReason;
    count: number;
    sharePct: number;
    improvementAction: string;
    recommendedCourseTitle: string;
  }[];
  applicationCases: {
    courseTitle: string;
    department: Department;
    checkpointDays: number;
    caseText: string;
    weeklySavedMinutes: number;
  }[];
  simulationSummary: {
    filterMode: SimulationFilterMode;
    totalAutoSimulatedPrePost: number;
    totalAutoSimulatedSurveys: number;
    totalAutoSimulatedFollowups: number;
    includedAutoSimulatedPrePost: number;
    includedAutoSimulatedSurveys: number;
    includedAutoSimulatedFollowups: number;
    userEnteredPrePost: number;
    userEnteredSurveys: number;
    userEnteredFollowups: number;
    seedPrePost: number;
    hasAutoSimulatedInAnalysis: boolean;
    notice: string | null;
  };
  limitations: string[];
}

export function analyzeLearningImpact(
  ds: LearnOpsDataset,
  options?: {
    referenceDate?: string;
    department?: Department | "전체";
    rank?: Rank | "전체";
    category?: string | "전체";
    courseId?: string | "전체";
    satThreshold?: number;
    applyThreshold?: number;
    simulationFilter?: SimulationFilterMode;
  }
): LearningImpactAnalysisResult {
  const refDate = options?.referenceDate ?? ds.referenceDate;
  const deptFilter = options?.department ?? "전체";
  const rankFilter = options?.rank ?? "전체";
  const catFilter = options?.category ?? "전체";
  const courseFilter = options?.courseId ?? "전체";
  const satThreshold = options?.satThreshold ?? 3.8;
  const applyThreshold = options?.applyThreshold ?? 60;
  const simulationFilter: SimulationFilterMode = options?.simulationFilter ?? "all";

  const empMap = new Map(ds.employees.map((e) => [e.id, e]));
  const courseMap = new Map(ds.courses.map((c) => [c.id, c]));
  const scopedEmpIds = new Set(
    ds.employees
      .filter(
        (e) =>
          (deptFilter === "전체" || e.department === deptFilter) &&
          (rankFilter === "전체" || e.rank === rankFilter)
      )
      .map((e) => e.id)
  );

  const scopedCourses = ds.courses.filter(
    (c) =>
      (catFilter === "전체" || c.category === catFilter) &&
      (courseFilter === "전체" || c.id === courseFilter)
  );
  const scopedCourseIds = new Set(scopedCourses.map((c) => c.id));

  const scopedEnr = ds.enrollments.filter(
    (e) => e.status !== "취소" && scopedEmpIds.has(e.employeeId) && scopedCourseIds.has(e.courseId)
  );

  const passSimFilter = <T extends { id: string; isSimulated?: boolean; dataSource?: DataEntrySource }>(r: T) => {
    if (simulationFilter === "exclude_auto_simulated") return !isAutoSimulatedRecord(r);
    if (simulationFilter === "user_input_only") return isUserEnteredRecord(r);
    return true;
  };

  const rawScopedSurveys = ds.surveys.filter(
    (s) => scopedEmpIds.has(s.employeeId) && scopedCourseIds.has(s.courseId)
  );
  const rawScopedPrePost = (ds.prePostAssessments ?? []).filter(
    (p) => scopedEmpIds.has(p.employeeId) && scopedCourseIds.has(p.courseId)
  );

  const {
    valid: validFollowupsAll,
    blockedFutureCount,
    blockedBeforeEndCount,
    deduplicatedCount: deduplicatedFollowups,
  } = filterValidFollowupsByDate(ds.followupSurveys ?? [], ds.courses, refDate);
  const rawScopedFollowups = validFollowupsAll.filter(
    (f) => scopedEmpIds.has(f.employeeId) && scopedCourseIds.has(f.courseId)
  );

  const scopedSurveys = rawScopedSurveys.filter(passSimFilter);
  const scopedPrePost = rawScopedPrePost.filter(passSimFilter);
  const scopedFollowups = rawScopedFollowups.filter(passSimFilter);

  const totalAutoSimulatedPrePost = rawScopedPrePost.filter(isAutoSimulatedRecord).length;
  const totalAutoSimulatedSurveys = rawScopedSurveys.filter(isAutoSimulatedRecord).length;
  const totalAutoSimulatedFollowups = rawScopedFollowups.filter(isAutoSimulatedRecord).length;
  const includedAutoSimulatedPrePost = scopedPrePost.filter(isAutoSimulatedRecord).length;
  const includedAutoSimulatedSurveys = scopedSurveys.filter(isAutoSimulatedRecord).length;
  const includedAutoSimulatedFollowups = scopedFollowups.filter(isAutoSimulatedRecord).length;
  const userEnteredPrePost = scopedPrePost.filter(isUserEnteredRecord).length;
  const userEnteredSurveys = scopedSurveys.filter(isUserEnteredRecord).length;
  const userEnteredFollowups = scopedFollowups.filter(isUserEnteredRecord).length;
  const seedPrePost = scopedPrePost.length - includedAutoSimulatedPrePost - userEnteredPrePost;
  const hasAutoSimulatedInAnalysis =
    includedAutoSimulatedPrePost + includedAutoSimulatedSurveys + includedAutoSimulatedFollowups > 0;

  const simulationSummary = {
    filterMode: simulationFilter,
    totalAutoSimulatedPrePost,
    totalAutoSimulatedSurveys,
    totalAutoSimulatedFollowups,
    includedAutoSimulatedPrePost,
    includedAutoSimulatedSurveys,
    includedAutoSimulatedFollowups,
    userEnteredPrePost,
    userEnteredSurveys,
    userEnteredFollowups,
    seedPrePost,
    hasAutoSimulatedInAnalysis,
    notice: hasAutoSimulatedInAnalysis
      ? `현재 분석 결과에는 담당자가 명시적으로 생성한 자동 모의 평가(사전·사후 ${includedAutoSimulatedPrePost}건, 만족도 ${includedAutoSimulatedSurveys}건, 후속 ${includedAutoSimulatedFollowups}건)가 포함되어 있습니다. 상단 필터에서 '자동 생성 모의 평가 제외' 또는 '직접 입력·업로드만 분석'을 선택해 재계산할 수 있습니다.`
      : simulationFilter === "exclude_auto_simulated" &&
        totalAutoSimulatedPrePost + totalAutoSimulatedSurveys + totalAutoSimulatedFollowups > 0
      ? `자동 생성 모의 평가(사전·사후 ${totalAutoSimulatedPrePost}건, 만족도 ${totalAutoSimulatedSurveys}건, 후속 ${totalAutoSimulatedFollowups}건)를 분석에서 제외했습니다.`
      : simulationFilter === "user_input_only"
      ? `초기 가상 시드와 자동 모의 평가를 제외하고 사용자 직접 입력·업로드 데이터(사전·사후 ${userEnteredPrePost}건, 만족도 ${userEnteredSurveys}건, 후속 ${userEnteredFollowups}건)만 분석 중입니다.`
      : null,
  };

  // A. Record-level descriptive + cluster bootstrap & B. Employee-level paired test
  const recordLevelStats = runRecordLevelPrePostSummary(scopedPrePost);
  const employeeLevelStats = runEmployeeLevelPrePostAnalysis(scopedPrePost);
  const overallStatTest = employeeLevelStats;

  // Build (employeeId::courseId) -> { 7?: FollowupSurvey, 30?: FollowupSurvey, 90?: FollowupSurvey }
  const pairFollowups = new Map<string, Partial<Record<7 | 30 | 90, FollowupSurvey>>>();
  for (const f of scopedFollowups) {
    const key = `${f.employeeId}::${f.courseId}`;
    const entry = pairFollowups.get(key) ?? {};
    entry[f.checkpointDays] = f;
    pairFollowups.set(key, entry);
  }

  // ③ Actual Retention Analysis (30d applied & 90d responded -> 90d applied; non-respondents separated!)
  let day30AppliedTotal = 0;
  let day30AppliedAndDay90Responded = 0;
  let day90RetainedCount = 0;
  let day90DroppedCount = 0;
  let day90NotReadyCount = 0;
  let day90NonResponseCount = 0;

  let day7AppliedTotal = 0;
  let day7AppliedAndDay30Responded = 0;
  let day30RetainedFromDay7Count = 0;

  const courseRetAccum = new Map<
    string,
    { d30App: number; denom: number; num: number; dropped: number; missing: number }
  >();

  for (const [key, mapByDay] of pairFollowups.entries()) {
    const courseId = key.split("::")[1];
    const course = courseMap.get(courseId);

    if (mapByDay[7]?.appliedToWork) {
      day7AppliedTotal++;
      if (mapByDay[30]) {
        day7AppliedAndDay30Responded++;
        if (mapByDay[30].appliedToWork) day30RetainedFromDay7Count++;
      }
    }

    if (mapByDay[30]?.appliedToWork) {
      day30AppliedTotal++;
      const acc = courseRetAccum.get(courseId) ?? { d30App: 0, denom: 0, num: 0, dropped: 0, missing: 0 };
      acc.d30App++;

      if (mapByDay[90]) {
        day30AppliedAndDay90Responded++;
        acc.denom++;
        if (mapByDay[90].appliedToWork) {
          day90RetainedCount++;
          acc.num++;
        } else {
          day90DroppedCount++;
          acc.dropped++;
        }
      } else {
        acc.missing++;
        const avail = course ? getCheckpointAvailability(course, refDate) : null;
        if (avail && avail.day90Ready) {
          day90NonResponseCount++;
        } else {
          day90NotReadyCount++;
        }
      }
      courseRetAccum.set(courseId, acc);
    }
  }

  const courseRetention: CourseRetentionItem[] = [...courseRetAccum.entries()]
    .map(([cid, acc]) => ({
      courseId: cid,
      title: courseMap.get(cid)?.title ?? cid,
      day30AppliedCount: acc.d30App,
      day30AppliedAndDay90Responded: acc.denom,
      day90RetainedCount: acc.num,
      day90DroppedCount: acc.dropped,
      day90MissingCount: acc.missing,
      retentionRate: acc.denom > 0 ? round1((acc.num / acc.denom) * 100) : null,
    }))
    .sort((a, b) => b.day30AppliedAndDay90Responded - a.day30AppliedAndDay90Responded);

  const actualRetentionRate =
    day30AppliedAndDay90Responded > 0
      ? round1((day90RetainedCount / day30AppliedAndDay90Responded) * 100)
      : null;

  const retentionAnalysis: RetentionAnalysisResult = {
    day30AppliedTotal,
    day30AppliedAndDay90Responded,
    day90RetainedCount,
    day90DroppedCount,
    day90NotReadyCount,
    day90NonResponseCount,
    day90TotalMissingCount: day90NotReadyCount + day90NonResponseCount,
    retentionRate: actualRetentionRate,
    day7AppliedTotal,
    day7AppliedAndDay30Responded,
    day30RetainedFromDay7Count,
    day7To30RetentionRate:
      day7AppliedAndDay30Responded > 0
        ? round1((day30RetainedFromDay7Count / day7AppliedAndDay30Responded) * 100)
        : null,
    courseRetention,
    methodologyNote:
      "실제 실무 적용 유지율은 '30일 후 실무 적용 응답자 중 90일 후에도 응답한 동일 기록'을 분모로, '90일에도 계속 적용 중인 기록'을 분자로 계산합니다. 90일 미도래·미응답 이탈자는 미적용자로 임의 처리하지 않고 별도 집계합니다.",
  };

  // C. Per-course impact & 2x2 Matrix
  const courseImpacts: CourseImpactItem[] = scopedCourses.map((c) => {
    const cEnr = scopedEnr.filter((e) => e.courseId === c.id);
    const cAtt = cEnr.filter((e) => e.status === "참석");
    const cComp = cEnr.filter((e) => e.completionStatus === "이수");
    const cSrv = scopedSurveys.filter((s) => s.courseId === c.id);
    const avgSat = cSrv.length ? round2(mean(cSrv.map((s) => s.overallScore))) : null;

    const cPP = scopedPrePost.filter((p) => p.courseId === c.id);
    const statTest = runPairedPrePostAnalysis(cPP);
    const availability = getCheckpointAvailability(c, refDate);

    const cFu = scopedFollowups.filter((f) => f.courseId === c.id);
    const fu7 = availability.day7Ready ? cFu.filter((f) => f.checkpointDays === 7) : [];
    const fu30 = availability.day30Ready ? cFu.filter((f) => f.checkpointDays === 30) : [];
    const fu90 = availability.day90Ready ? cFu.filter((f) => f.checkpointDays === 90) : [];

    const appliedOf = (arr: FollowupSurvey[]) => arr.filter((x) => x.appliedToWork).length;
    const rateOf = (arr: FollowupSurvey[]) =>
      arr.length > 0 ? round1((appliedOf(arr) / arr.length) * 100) : null;

    const day7AppliedCount = appliedOf(fu7);
    const day30AppliedCount = appliedOf(fu30);
    const day90AppliedCount = appliedOf(fu90);
    const day7ApplyRate = rateOf(fu7);
    const day30ApplyRate = rateOf(fu30);
    const day90ApplyRate = rateOf(fu90);

    const day30ResponseRate =
      availability.day30Ready && cAtt.length > 0 ? round1((fu30.length / cAtt.length) * 100) : null;
    const continuedLearningRate =
      cFu.length > 0 ? round1((cFu.filter((f) => f.continuedLearning).length / cFu.length) * 100) : null;

    // Exclude null/undefined missing values instead of replacing with 0
    const savedValid = cFu
      .map((f) => f.weeklySavedMinutes)
      .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
    const avgWeeklySavedMinutes = savedValid.length > 0 ? round1(mean(savedValid)) : null;

    const cRet = courseRetAccum.get(c.id);
    const actualRetentionNumerator = cRet?.num ?? 0;
    const actualRetentionDenominator = cRet?.denom ?? 0;
    const courseActualRetentionRate =
      actualRetentionDenominator > 0
        ? round1((actualRetentionNumerator / actualRetentionDenominator) * 100)
        : null;

    // Matrix classification
    let quadrant: MatrixQuadrant = "insufficient_data";
    let quadrantLabel = "데이터 부족 / 30일 미도래";
    let quadrantAction = !availability.day30Ready
      ? `종료 후 30일 미도래(경과 ${Math.max(0, availability.elapsedDays)}일) — 기준일 경과 후 재평가`
      : `30일 후속 응답 부족(${fu30.length}건 < 5건) — 추가 응답 수집 필요`;

    if (avgSat !== null && availability.day30Ready && fu30.length >= 5 && day30ApplyRate !== null) {
      const highSat = avgSat >= satThreshold;
      const highApp = day30ApplyRate >= applyThreshold;
      if (highSat && highApp) {
        quadrant = "excellent";
        quadrantLabel = "우수 교육과정 (확대 검토)";
        quadrantAction = "우수 사례 공유 및 타 부서 확대 편성 검토";
      } else if (highSat && !highApp) {
        quadrant = "needs_practice";
        quadrantLabel = "실무 연계 실습 강화 필요";
        quadrantAction = "강의 만족도는 높으나 현업 전이 낮음 — AI Practice Lab 실습·현업 과제 보강";
      } else if (!highSat && highApp) {
        quadrant = "needs_delivery";
        quadrantLabel = "콘텐츠·전달 방식 개선 필요";
        quadrantAction = "실무 적용성은 확인됨 — 난이도 분리·시간 배분·강사 전달력 개선";
      } else {
        quadrant = "needs_redesign";
        quadrantLabel = "교육과정 전반 재검토 필요";
        quadrantAction = "커리큘럼·대상자 선정·실습 비중 전면 재설계";
      }
    }

    // Check same-participant 7d & 90d pair first to avoid misinterpreting differing sample compositions
    const cPaired7and90 = [...pairFollowups.entries()]
      .filter(([k, m]) => k.endsWith(`::${c.id}`) && m[7] && m[90])
      .map(([, m]) => ({ d7: m[7]!, d90: m[90]! }));
    let decayDetected = false;
    let decayBasisNote = "";
    if (cPaired7and90.length >= 5) {
      const p7 = round1((cPaired7and90.filter((x) => x.d7.appliedToWork).length / cPaired7and90.length) * 100);
      const p90 = round1((cPaired7and90.filter((x) => x.d90.appliedToWork).length / cPaired7and90.length) * 100);
      decayDetected = p7 - p90 >= 20;
      decayBasisNote = `동일 표본 ${cPaired7and90.length}건 기준 7일 ${p7}% → 90일 ${p90}%`;
    } else if (day7ApplyRate !== null && day90ApplyRate !== null && day7ApplyRate - day90ApplyRate >= 20) {
      decayDetected = true;
      decayBasisNote = `전체 응답 기준 7일 ${day7ApplyRate}%(${fu7.length}건) vs 90일 ${day90ApplyRate}%(${fu90.length}건) — 응답 집단 구성 차이 주의`;
    }

    return {
      course: c,
      enrolledCount: cEnr.length,
      attendedCount: cAtt.length,
      completedCount: cComp.length,
      completionRate: cEnr.length ? round1((cComp.length / cEnr.length) * 100) : 0,
      avgSatisfaction: avgSat,
      satisfactionResponses: cSrv.length,
      statTest,
      availability,
      day7ApplyRate,
      day7AppliedCount,
      day7Responses: fu7.length,
      day30ApplyRate,
      day30AppliedCount,
      day30Responses: fu30.length,
      day30ResponseRate,
      day90ApplyRate,
      day90AppliedCount,
      day90Responses: fu90.length,
      actualRetentionRate: courseActualRetentionRate,
      actualRetentionNumerator,
      actualRetentionDenominator,
      continuedLearningRate,
      avgWeeklySavedMinutes,
      quadrant,
      quadrantLabel,
      quadrantAction,
      decayDetected,
      decayBasisNote,
    };
  });

  const matrixCounts: Record<MatrixQuadrant, number> = {
    excellent: 0,
    needs_practice: 0,
    needs_delivery: 0,
    needs_redesign: 0,
    insufficient_data: 0,
  };
  for (const ci of courseImpacts) matrixCounts[ci.quadrant]++;

  // ① All valid respondents timeline (Application Rate per checkpoint)
  const timelineSeries: TimelinePoint[] = ([7, 30, 90] as const).map((cp) => {
    const arr = scopedFollowups.filter((f) => f.checkpointDays === cp);
    const applied = arr.filter((x) => x.appliedToWork).length;
    const eligibleCourses = courseImpacts.filter((ci) =>
      cp === 7 ? ci.availability.day7Ready : cp === 30 ? ci.availability.day30Ready : ci.availability.day90Ready
    ).length;
    return {
      checkpoint: `종료 +${cp}일`,
      checkpointDays: cp,
      appliedCount: applied,
      responses: arr.length,
      uniqueEmployees: new Set(arr.map((x) => x.employeeId)).size,
      applyRate: arr.length ? round1((applied / arr.length) * 100) : null,
      avgScore: arr.length ? round2(mean(arr.map((x) => x.applicationScore))) : null,
      eligibleCourses,
    };
  });

  // ② Matched longitudinal cohort (same employeeId x courseId responding at 7d, 30d, AND 90d)
  const cohortEntries = [...pairFollowups.entries()].filter(([, m]) => Boolean(m[7] && m[30] && m[90]));
  const cohortUniqueEmployees = new Set(cohortEntries.map(([k]) => k.split("::")[0])).size;
  const cohortEligibleCourses = new Set(cohortEntries.map(([k]) => k.split("::")[1])).size;
  const matchedCohortTimeline: TimelinePoint[] = ([7, 30, 90] as const).map((cp) => {
    const arr = cohortEntries.map(([, m]) => m[cp]!);
    const applied = arr.filter((x) => x.appliedToWork).length;
    return {
      checkpoint: `종료 +${cp}일`,
      checkpointDays: cp,
      appliedCount: applied,
      responses: arr.length,
      uniqueEmployees: cohortUniqueEmployees,
      applyRate: arr.length ? round1((applied / arr.length) * 100) : null,
      avgScore: arr.length ? round2(mean(arr.map((x) => x.applicationScore))) : null,
      eligibleCourses: cohortEligibleCourses,
    };
  });

  const matchedCohortSummary = {
    cohortRecordCount: cohortEntries.length,
    cohortUniqueEmployees,
    timeline: matchedCohortTimeline,
    note:
      cohortEntries.length > 0
        ? `7일·30일·90일 세 시점에 모두 응답한 동일 표본(직원×과정) ${cohortEntries.length}건(고유 직원 ${cohortUniqueEmployees}명)만 추적한 결과입니다. 시점별 전체 응답자 집단과 표본 구성이 다르므로 분리 해석해야 합니다.`
        : "현재 필터 조건에서 7일·30일·90일 세 시점에 모두 응답한 동일 표본이 없습니다.",
  };

  // Department & Rank breakdown (unique employees separated from matched records)
  const depts: Department[] = ["경영지원", "인사", "재무", "연구개발", "생산", "안전환경", "IT", "영업", "마케팅"];
  const byDepartment = depts
    .filter((d) => deptFilter === "전체" || d === deptFilter)
    .map((dept) => {
      const dPP = scopedPrePost.filter((p) => empMap.get(p.employeeId)?.department === dept);
      const dEmpStat = runEmployeeLevelPrePostAnalysis(dPP);
      const dRecStat = runRecordLevelPrePostSummary(dPP);
      const dFu30 = scopedFollowups.filter(
        (f) => f.checkpointDays === 30 && empMap.get(f.employeeId)?.department === dept
      );
      const dFu30Applied = dFu30.filter((f) => f.appliedToWork).length;
      const smallSampleProtected = dFu30.length > 0 && dFu30.length < 5;
      return {
        department: dept,
        uniqueEmployees: dEmpStat.uniqueEmployeeCount,
        matchedRecords: dRecStat.matchedRecords,
        matchedCount: dEmpStat.uniqueEmployeeCount,
        preMean: dEmpStat.preMean,
        postMean: dEmpStat.postMean,
        scoreDelta: dEmpStat.meanDiff,
        recordScoreDelta: dRecStat.meanDiff,
        day30ApplyRate: dFu30.length >= 5 ? round1((dFu30Applied / dFu30.length) * 100) : null,
        day30AppliedCount: dFu30Applied,
        day30Responses: dFu30.length,
        smallSampleProtected,
      };
    });

  const ranks: Rank[] = ["사원", "선임", "책임", "수석", "팀장"];
  const byRank = ranks
    .filter((r) => rankFilter === "전체" || r === rankFilter)
    .map((rank) => {
      const rPP = scopedPrePost.filter((p) => empMap.get(p.employeeId)?.rank === rank);
      const rEmpStat = runEmployeeLevelPrePostAnalysis(rPP);
      const rRecStat = runRecordLevelPrePostSummary(rPP);
      const rFu30 = scopedFollowups.filter(
        (f) => f.checkpointDays === 30 && empMap.get(f.employeeId)?.rank === rank
      );
      const rFu30Applied = rFu30.filter((f) => f.appliedToWork).length;
      const smallSampleProtected = rFu30.length > 0 && rFu30.length < 5;
      return {
        rank,
        uniqueEmployees: rEmpStat.uniqueEmployeeCount,
        matchedRecords: rRecStat.matchedRecords,
        matchedCount: rEmpStat.uniqueEmployeeCount,
        scoreDelta: rEmpStat.meanDiff,
        recordScoreDelta: rRecStat.meanDiff,
        day30ApplyRate: rFu30.length >= 5 ? round1((rFu30Applied / rFu30.length) * 100) : null,
        day30AppliedCount: rFu30Applied,
        day30Responses: rFu30.length,
        smallSampleProtected,
      };
    });

  // Unapplied reasons aggregation
  const reasonMap = new Map<UnappliedReason, number>();
  for (const r of UNAPPLIED_REASONS) reasonMap.set(r, 0);
  for (const f of scopedFollowups) {
    if (!f.appliedToWork) {
      for (const r of f.unappliedReasons) {
        if (reasonMap.has(r)) reasonMap.set(r, (reasonMap.get(r) ?? 0) + 1);
      }
    }
  }
  const totalReasonMentions = [...reasonMap.values()].reduce((a, b) => a + b, 0) || 1;
  const reasonRecommendations: Record<UnappliedReason, { action: string; course: string }> = {
    "실습 부족": {
      action: "이론 비중을 축소하고 AI Practice Lab 기반 반복 실습·피드백 세션 의무화",
      course: "생성형 AI 실무 프롬프트 집중과정 (CRS-006)",
    },
    "실제 업무와의 연관성 부족": {
      action: "공통 사례 대신 부서별 실제 문서·데이터 템플릿 기반 맞춤 과제 편성",
      course: "부서별 맞춤형 AI 업무 자동화 실습 (신규 기획 권장)",
    },
    "사용할 기회 부족": {
      action: "교육 종료 후 2주간 팀 내 파일럿 적용 과제 및 격주 CoP 사례 공유 운영",
      course: "노코드 자동화(n8n) 실무 워크숍 (CRS-010)",
    },
    "업무 환경 및 사내 정책 제약": {
      action: "안전한 AI 활용 가이드·비식별화 체크리스트 배포 및 승인 도구 접근성 점검",
      course: "클라우드·AI 보안 거버넌스 (CRS-027)",
    },
    "추가 학습 필요": {
      action: "입문→중급 단계별 후속 학습 로드맵 안내 및 학습 도우미 복습 자료 제공",
      course: "생성형 AI 리서치·보고서 심화 (CRS-007)",
    },
    "지원 도구 부족": {
      action: "부서별 표준 프롬프트 라이브러리·Excel 자동화 템플릿 패키지 제공",
      course: "데이터 분석 및 Excel 실무 자동화 (CRS-012)",
    },
  };

  const unappliedReasons = UNAPPLIED_REASONS.map((reason) => {
    const cnt = reasonMap.get(reason) ?? 0;
    return {
      reason,
      count: cnt,
      sharePct: round1((cnt / totalReasonMentions) * 100),
      improvementAction: reasonRecommendations[reason].action,
      recommendedCourseTitle: reasonRecommendations[reason].course,
    };
  }).sort((a, b) => b.count - a.count);

  // AI-specific indicators: strictly paired pre & post on the same record (prevents mismatched sample drift)
  const aiCourseIds = new Set(
    scopedCourses
      .filter((c) => ["생성형 AI 활용", "AI 에이전트 실습", "데이터 분석/Excel"].includes(c.category))
      .map((c) => c.id)
  );
  const aiPP = deduplicatePrePostRecords(scopedPrePost.filter((p) => aiCourseIds.has(p.courseId))).cleaned;
  const aiFu = scopedFollowups.filter((f) => aiCourseIds.has(f.courseId));

  const pairedMetricMean = (
    pickPre: (p: PrePostAssessment) => number | null | undefined,
    pickPost: (p: PrePostAssessment) => number | null | undefined,
    digits: 1 | 2 = 1
  ): [number, number] => {
    const pairs = aiPP.filter((p) => {
      const a = pickPre(p);
      const b = pickPost(p);
      return typeof a === "number" && Number.isFinite(a) && typeof b === "number" && Number.isFinite(b);
    });
    if (!pairs.length) return [0, 0];
    const mPre = mean(pairs.map((p) => pickPre(p)!));
    const mPost = mean(pairs.map((p) => pickPost(p)!));
    return digits === 2 ? [round2(mPre), round2(mPost)] : [round1(mPre), round1(mPost)];
  };

  const [avgWeeklyAiFreqBefore, avgWeeklyAiFreqAfter] = pairedMetricMean(
    (p) => p.preWeeklyAiFreq,
    (p) => p.postWeeklyAiFreq,
    1
  );
  const [avgConfidenceBefore, avgConfidenceAfter] = pairedMetricMean(
    (p) => p.preAiConfidence,
    (p) => p.postAiConfidence,
    2
  );
  const [avgPromptSkillBefore, avgPromptSkillAfter] = pairedMetricMean(
    (p) => p.prePromptSkill,
    (p) => p.postPromptSkill,
    1
  );
  const [avgTaskMinutesBefore, avgTaskMinutesAfter] = pairedMetricMean(
    (p) => p.preTaskMinutes,
    (p) => p.postTaskMinutes,
    1
  );
  const [avgReportMinutesBefore, avgReportMinutesAfter] = pairedMetricMean(
    (p) => p.preReportMinutes,
    (p) => p.postReportMinutes,
    1
  );
  const pairedAutoList = aiPP.filter(
    (p) => typeof p.preAutomationExp === "boolean" && typeof p.postAutomationExp === "boolean"
  );

  const aiSpecificMetrics = {
    pairedCount: aiPP.filter((p) => typeof p.preScore === "number" && typeof p.postScore === "number").length,
    aiExperienceRate: aiFu.length
      ? round1((aiFu.filter((f) => f.aiExperienceActive).length / aiFu.length) * 100)
      : 0,
    avgWeeklyAiFreqBefore,
    avgWeeklyAiFreqAfter,
    avgConfidenceBefore,
    avgConfidenceAfter,
    avgPromptSkillBefore,
    avgPromptSkillAfter,
    automationExpBeforePct: pairedAutoList.length
      ? round1((pairedAutoList.filter((p) => p.preAutomationExp).length / pairedAutoList.length) * 100)
      : 0,
    automationExpAfterPct: pairedAutoList.length
      ? round1((pairedAutoList.filter((p) => p.postAutomationExp).length / pairedAutoList.length) * 100)
      : 0,
    avgTaskMinutesBefore,
    avgTaskMinutesAfter,
    avgReportMinutesBefore,
    avgReportMinutesAfter,
    continuedLearningRate: aiFu.length
      ? round1((aiFu.filter((f) => f.continuedLearning).length / aiFu.length) * 100)
      : 0,
  };

  // KPI Summary
  const completionRate = scopedEnr.length
    ? round1((scopedEnr.filter((e) => e.completionStatus === "이수").length / scopedEnr.length) * 100)
    : 0;
  const avgSatisfaction = scopedSurveys.length ? round2(mean(scopedSurveys.map((s) => s.overallScore))) : 0;
  const fu30All = scopedFollowups.filter((f) => f.checkpointDays === 30);
  const day7ApplyRate = timelineSeries[0].applyRate;
  const day30ApplyRate = timelineSeries[1].applyRate;
  const day90ApplyRate = timelineSeries[2].applyRate;

  const eligibleAttended30 = courseImpacts
    .filter((ci) => ci.availability.day30Ready)
    .reduce((a, ci) => a + ci.attendedCount, 0);
  const followupResponseRate =
    eligibleAttended30 > 0 ? round1((fu30All.length / eligibleAttended30) * 100) : 0;

  // Conservative illustrative cost-benefit using unique 30d respondents to prevent double-counting savings
  const totalCostScoped = scopedCourses.reduce((a, c) => a + c.budgetActual, 0);
  const fu30SavedValid = fu30All
    .map((f) => f.weeklySavedMinutes)
    .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  const avgSavedMin30 = fu30SavedValid.length ? mean(fu30SavedValid) : 0;
  const uniqueFu30Emps = new Set(fu30All.map((f) => f.employeeId)).size;
  const estBenefit = (avgSavedMin30 / 60) * 35_000 * 12 * uniqueFu30Emps * 0.5;
  const estimatedCostBenefitRatio =
    totalCostScoped > 0 && uniqueFu30Emps > 0
      ? `추정 ${(estBenefit / totalCostScoped).toFixed(2)}x (가정치)`
      : "산출 불가";

  const kirkpatrick = [
    {
      level: "Level 1",
      name: "Reaction (반응 및 만족도)",
      measurableNow: "직후 만족도 설문(전반·활용성·강사·추천·주관식)",
      measuredSummary: `평균 만족도 ${avgSatisfaction}/5.0 (응답 ${scopedSurveys.length}건)`,
      additionalDataNeeded: "미응답자 대상 비편향 표본 보완",
    },
    {
      level: "Level 2",
      name: "Learning (지식 및 역량 습득)",
      measurableNow: "고유 직원 단위 사전·사후 평가 및 AI Practice Lab 실습 점수",
      measuredSummary: employeeLevelStats.eligible
        ? `고유 직원 ${employeeLevelStats.uniqueEmployeeCount}명 평균 ${employeeLevelStats.meanDiff > 0 ? "+" : ""}${employeeLevelStats.meanDiff}점 (대응 기록 ${recordLevelStats.matchedRecords}건 기준 +${recordLevelStats.meanDiff}점)`
        : `표본 부족(${employeeLevelStats.uniqueEmployeeCount}명)`,
      additionalDataNeeded: "외부 공인 역량 인증 또는 블라인드 실무 시험",
    },
    {
      level: "Level 3",
      name: "Behavior (실제 업무 적용 및 유지)",
      measurableNow: "종료 후 7·30·90일 실무 적용률(전체·동일표본) 및 30→90일 실제 유지율",
      measuredSummary: `30일 적용률 ${day30ApplyRate !== null ? `${day30ApplyRate}% (${timelineSeries[1].appliedCount}/${timelineSeries[1].responses})` : "미도래"} · 90일 적용률 ${day90ApplyRate !== null ? `${day90ApplyRate}%` : "미도래"} · 실제 유지율 ${actualRetentionRate !== null ? `${actualRetentionRate}% (${day90RetainedCount}/${day30AppliedAndDay90Responded})` : "미도래"}`,
      additionalDataNeeded: "상사·동료 360도 행동 관찰 평가 및 실제 도구 사용 로그",
    },
    {
      level: "Level 4",
      name: "Results (조직 및 업무 성과)",
      measurableNow: "자기보고 절감 시간 및 선택형 가정 기반 ROI 시뮬레이션",
      measuredSummary: `참고 추정치 ${estimatedCostBenefitRatio} (실제 기업 성과 아님)`,
      additionalDataNeeded: "부서 생산성 KPI, 품질 오류율, 매출·원가 등 실제 ERP/업무 시스템 성과 데이터 및 대조군 실험",
    },
  ];

  // Privacy-safe application cases (department only, NO employee name/ID!)
  const applicationCases = scopedFollowups
    .filter((f) => f.appliedToWork && f.applicationCase)
    .slice(0, 8)
    .map((f) => ({
      courseTitle: courseMap.get(f.courseId)?.title ?? f.courseId,
      department: empMap.get(f.employeeId)?.department ?? "경영지원",
      checkpointDays: f.checkpointDays,
      caseText: f.applicationCase!,
      weeklySavedMinutes: f.weeklySavedMinutes ?? 0,
    }));

  const limitations: string[] = [
    "교육 전후 점수 차이와 실무 적용률은 무작위 대조군(RCT)이 없는 단일집단 관찰·자기보고 데이터로, 교육만의 순수 인과 효과로 단정할 수 없습니다.",
    `후속 설문 응답률(${followupResponseRate}%)이 완전하지 않으며, 30일 적용자 중 90일 도래 미응답 이탈(${day90NonResponseCount}건) 등 응답자 선택 편향 가능성이 존재합니다.`,
    "전체 응답 기준 시점별 적용률(7일·30일·90일)은 도래 과정과 응답자 구성이 시점마다 다르므로, 시간 경과 변화는 동일 표본(78건) 및 실제 유지율(30→90일)과 함께 해석해야 합니다.",
    "업무 환경 변화, 신규 사내 도구 도입, 팀 프로젝트 일정 등 외부 요인이 실무 적용률에 함께 영향을 미칠 수 있습니다.",
    "개인 식별을 방지하기 위해 표본이 5명 미만인 소규모 집단(부서·직급·과정)은 통계 검정 및 세부 적용률을 제한합니다.",
  ];
  if (recordLevelStats.preOnlyCount + recordLevelStats.postOnlyCount > 0) {
    limitations.push(
      `사전·사후 비동일 기록(사전만 ${recordLevelStats.preOnlyCount}건, 사후만 ${recordLevelStats.postOnlyCount}건)은 표본 왜곡을 막기 위해 대응 분석에서 분리 제외했습니다.`
    );
  }
  if (simulationSummary.notice) {
    limitations.unshift(simulationSummary.notice);
  }

  return {
    referenceDate: refDate,
    satThreshold,
    applyThreshold,
    blockedFutureFollowups: blockedFutureCount,
    blockedBeforeEndFollowups: blockedBeforeEndCount,
    deduplicatedFollowups,
    kpi: {
      completionRate,
      avgSatisfaction,
      totalPrePostRecords: recordLevelStats.totalRecords,
      matchedPrePostRecords: recordLevelStats.matchedRecords,
      uniqueMatchedEmployees: recordLevelStats.uniqueMatchedEmployees,
      analyzedCourseCount: recordLevelStats.analyzedCourseCount,
      preOnlyRecords: recordLevelStats.preOnlyCount,
      postOnlyRecords: recordLevelStats.postOnlyCount,
      prePostEmployeeMeanDiff: employeeLevelStats.meanDiff,
      prePostRecordMeanDiff: recordLevelStats.meanDiff,
      prePostAvgDelta: employeeLevelStats.meanDiff,
      totalMatchedPrePost: recordLevelStats.uniqueMatchedEmployees,
      day7ApplyRate,
      day30ApplyRate,
      day90ApplyRate,
      actualDay90RetentionRate: actualRetentionRate,
      day90RetentionRate: actualRetentionRate,
      matchedCohortCount: cohortEntries.length,
      followupResponseRate,
      estimatedCostBenefitRatio,
      totalAttendedEligible: eligibleAttended30,
    },
    kirkpatrick,
    aiSpecificMetrics,
    timelineSeries,
    matchedCohortSummary,
    retentionAnalysis,
    recordLevelStats,
    employeeLevelStats,
    overallStatTest,
    courseImpacts,
    matrixCounts,
    byDepartment,
    byRank,
    unappliedReasons,
    applicationCases,
    simulationSummary,
    limitations,
  };
}

// ──────────────────── Optional ROI Simulator (Strict Guardrails) ────────────────────

export interface RoiSimulationInput {
  participants: number;
  trainingCostKrw: number;
  hourlyWageKrw: number;
  weeklySavedHoursPerPerson: number;
  applicationRatePct: number;
  durationWeeks: number;
  attributionRatePct: number;
}

export interface RoiScenarioResult {
  scenario: "보수적" | "기준" | "낙관적";
  effectiveParticipants: number;
  appliedRatePct: number;
  attributionPct: number;
  durationWeeks: number;
  durationMonths: number;
  totalSavedHours: number;
  estimatedCostSavingsKrw: number;
  netBenefitKrw: number;
  roiPct: number | null;
  recoverableWithinDuration: boolean;
  paybackMonths: number | null; // null if NOT recoverable within durationWeeks!
  paybackLabel: string;
  theoreticalExtendedPaybackMonths: number | null; // optional reference if savings continued indefinitely beyond durationWeeks
}

export interface RoiSimulationOutput {
  valid: boolean;
  errors: string[];
  disclaimer: string;
  scenarios: RoiScenarioResult[];
}

export function runRoiSimulation(input: RoiSimulationInput): RoiSimulationOutput {
  const errors: string[] = [];
  if (!Number.isFinite(input.participants) || input.participants <= 0) {
    errors.push("교육 참여 인원은 1명 이상이어야 합니다.");
  }
  if (!Number.isFinite(input.trainingCostKrw) || input.trainingCostKrw < 0) {
    errors.push("교육 비용은 0원 이상이어야 합니다(음수 불가).");
  }
  if (!Number.isFinite(input.hourlyWageKrw) || input.hourlyWageKrw < 0) {
    errors.push("시간당 인건비는 0원 이상이어야 합니다.");
  }
  if (
    !Number.isFinite(input.weeklySavedHoursPerPerson) ||
    input.weeklySavedHoursPerPerson < 0 ||
    input.weeklySavedHoursPerPerson > 40
  ) {
    errors.push("1인당 주간 업무시간 절감 추정치는 0~40시간 범위여야 합니다.");
  }
  if (
    !Number.isFinite(input.applicationRatePct) ||
    input.applicationRatePct < 0 ||
    input.applicationRatePct > 100
  ) {
    errors.push("실제 적용 인원 비율은 0~100% 범위여야 합니다.");
  }
  if (
    !Number.isFinite(input.durationWeeks) ||
    input.durationWeeks <= 0 ||
    input.durationWeeks > 104
  ) {
    errors.push("효과 지속 기간은 1~104주(최대 2년) 범위여야 합니다.");
  }
  if (
    !Number.isFinite(input.attributionRatePct) ||
    input.attributionRatePct < 0 ||
    input.attributionRatePct > 100
  ) {
    errors.push("교육 효과 기여율은 0~100% 범위여야 합니다.");
  }

  const disclaimer =
    "본 시뮬레이션 결과는 관리자가 입력한 가정값에 따른 추정치이며 실제 기업의 확정 재무 성과나 투자 수익률을 보장하지 않습니다. 투자비 회수 기간은 설정된 효과 지속 기간 내 누적 절감액이 투자비 이상인 경우에만 산출하며, 미만이면 '효과 지속 기간 내 회수 불가'로 표시합니다.";

  if (errors.length > 0) {
    return { valid: false, errors, disclaimer, scenarios: [] };
  }

  const calc = (
    scenario: RoiScenarioResult["scenario"],
    appMult: number,
    attrMult: number,
    durMult: number
  ): RoiScenarioResult => {
    const appPct = round1(Math.min(100, Math.max(0, input.applicationRatePct * appMult)));
    const attrPct = round1(Math.min(100, Math.max(0, input.attributionRatePct * attrMult)));
    const durW = round1(Math.max(1, input.durationWeeks * durMult));
    const durMonthsRaw = durW / 4.33;
    const durationMonths = round1(durMonthsRaw);
    const effParticipants = round1(input.participants * (appPct / 100));
    const totalSavedHours = round1(
      effParticipants * input.weeklySavedHoursPerPerson * durW * (attrPct / 100)
    );
    const savingsKrw = Math.round(totalSavedHours * input.hourlyWageKrw);
    const netBenefitKrw = Math.round(savingsKrw - input.trainingCostKrw);
    const roiPct =
      input.trainingCostKrw > 0 ? round1((netBenefitKrw / input.trainingCostKrw) * 100) : null;

    const monthlySavings = durMonthsRaw > 0 ? savingsKrw / durMonthsRaw : 0;

    let recoverableWithinDuration = false;
    let paybackMonths: number | null = null;
    let paybackLabel = "효과 지속 기간 내 회수 불가";
    let theoreticalExtendedPaybackMonths: number | null = null;

    if (input.trainingCostKrw === 0) {
      recoverableWithinDuration = true;
      paybackMonths = 0;
      paybackLabel = "0개월 (투자비 0원)";
      theoreticalExtendedPaybackMonths = 0;
    } else if (savingsKrw <= 0) {
      recoverableWithinDuration = false;
      paybackMonths = null;
      paybackLabel = "효과 지속 기간 내 회수 불가 (절감액 0원)";
      theoreticalExtendedPaybackMonths = null;
    } else if (savingsKrw < input.trainingCostKrw) {
      recoverableWithinDuration = false;
      paybackMonths = null;
      paybackLabel = "효과 지속 기간 내 회수 불가";
      theoreticalExtendedPaybackMonths =
        monthlySavings > 0 ? round1(input.trainingCostKrw / monthlySavings) : null;
    } else {
      // savingsKrw >= input.trainingCostKrw -> recoverable within durationWeeks!
      recoverableWithinDuration = true;
      const exactBoundary = savingsKrw === input.trainingCostKrw;
      const rawPayback = exactBoundary ? durMonthsRaw : Math.min(durMonthsRaw, input.trainingCostKrw / monthlySavings);
      paybackMonths = round1(rawPayback);
      paybackLabel = exactBoundary
        ? `${paybackMonths}개월 (효과 종료 시점 일치)`
        : `${paybackMonths}개월`;
      theoreticalExtendedPaybackMonths = paybackMonths;
    }

    return {
      scenario,
      effectiveParticipants: effParticipants,
      appliedRatePct: appPct,
      attributionPct: attrPct,
      durationWeeks: durW,
      durationMonths,
      totalSavedHours,
      estimatedCostSavingsKrw: savingsKrw,
      netBenefitKrw,
      roiPct,
      recoverableWithinDuration,
      paybackMonths,
      paybackLabel,
      theoreticalExtendedPaybackMonths,
    };
  };

  return {
    valid: true,
    errors: [],
    disclaimer,
    scenarios: [
      calc("보수적", 0.7, 0.7, 0.75),
      calc("기준", 1.0, 1.0, 1.0),
      calc("낙관적", 1.2, 1.2, 1.25),
    ],
  };
}
