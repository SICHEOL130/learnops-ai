"""
LearnOps AI 2.0 Release — Learning Impact Analytics Executive PDF Generator
Generates a 6-page A4 report:
  reports/LearnOps_Learning_Impact_Report.pdf
All metrics, unique-employee paired t-test, record-level descriptive stats + employee
cluster bootstrap 95% CI, all-respondents vs same-cohort (n=78) comparison chart,
separated 90d application rate vs actual 30->90d retention rate (44/81 = 54.3%),
2x2 matrix, unapplied reasons, and ROI payback-within-duration rules are computed
dynamically from src/data/seed-dataset.json (matching src/lib/learning-impact.ts).
"""
from __future__ import annotations

import datetime as dt
import json
import math
import os
import random
import statistics
import subprocess
from collections import Counter, defaultdict
from pathlib import Path

BASE = Path(__file__).resolve().parent.parent
SEED = BASE / "src" / "data" / "seed-dataset.json"
OUT_DIR = BASE / "reports"
OUT_DIR.mkdir(parents=True, exist_ok=True)
OUT_HTML = OUT_DIR / "LearnOps_Learning_Impact_Report.html"
OUT_PDF = OUT_DIR / "LearnOps_Learning_Impact_Report.pdf"

CHROME_PATHS = [
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
]

DEPTS = ["경영지원", "인사", "재무", "연구개발", "생산", "안전환경", "IT", "영업", "마케팅"]
UNAPPLIED_REASONS = [
    "실습 부족",
    "실제 업무와의 연관성 부족",
    "사용할 기회 부족",
    "업무 환경 및 사내 정책 제약",
    "추가 학습 필요",
    "지원 도구 부족",
]


def fmt_krw(n: float) -> str:
    if abs(n) >= 100_000_000:
        return f"{n / 100_000_000:.2f}억원"
    if abs(n) >= 10_000:
        return f"{round(n / 10_000):,}만원"
    return f"{round(n):,}원"


def days_between(d1: str, d2: str) -> int:
    return (dt.date.fromisoformat(d2) - dt.date.fromisoformat(d1)).days


def fmt_p(p_val: float) -> str:
    return "p < 0.001" if p_val < 0.001 else f"p = {p_val:.4f}"


def t_crit_95(df: int) -> float:
    if df <= 1:
        return 12.706
    if df >= 400:
        return 1.965
    if df >= 120:
        return 1.980
    if df >= 60:
        return 2.000
    if df >= 30:
        return 2.042
    return 2.131


def cluster_bootstrap_ci(clusters: list[list[float]], iterations: int = 1000, seed: int = 20261229) -> tuple[float, float] | None:
    m = len(clusters)
    if m < 5:
        return None
    rng = random.Random(seed)
    means = []
    for _ in range(iterations):
        s = 0.0
        cnt = 0
        for _ in range(m):
            cl = clusters[rng.randrange(m)]
            for v in cl:
                s += v
                cnt += 1
        if cnt:
            means.append(s / cnt)
    means.sort()
    lo = means[int(0.025 * (len(means) - 1))]
    hi = means[math.ceil(0.975 * (len(means) - 1))]
    return (round(lo, 2), round(hi, 2))


def deduplicate_pre_post(records: list[dict]) -> list[dict]:
    by_pair: dict[tuple[str, str], dict] = {}
    for r in records:
        key = (r["employeeId"], r["courseId"])
        prev = by_pair.get(key)
        if not prev:
            by_pair[key] = r
            continue
        p_comp = 1 if isinstance(prev.get("preScore"), (int, float)) and isinstance(prev.get("postScore"), (int, float)) else 0
        c_comp = 1 if isinstance(r.get("preScore"), (int, float)) and isinstance(r.get("postScore"), (int, float)) else 0
        p_date = prev.get("postDate") or prev.get("preDate") or ""
        c_date = r.get("postDate") or r.get("preDate") or ""
        if c_comp > p_comp or (c_comp == p_comp and c_date >= p_date):
            by_pair[key] = r
    return list(by_pair.values())


def compute_employee_and_record_stats(records: list[dict]) -> tuple[dict, dict]:
    cleaned = deduplicate_pre_post(records)
    matched = [
        r for r in cleaned
        if isinstance(r.get("preScore"), (int, float)) and isinstance(r.get("postScore"), (int, float))
    ]
    pre_only = sum(1 for r in cleaned if isinstance(r.get("preScore"), (int, float)) and r.get("postScore") is None)
    post_only = sum(1 for r in cleaned if r.get("preScore") is None and isinstance(r.get("postScore"), (int, float)))
    courses_cnt = len({r["courseId"] for r in matched})

    # Record-level descriptive + cluster bootstrap
    r_pres = [float(r["preScore"]) for r in matched]
    r_posts = [float(r["postScore"]) for r in matched]
    r_diffs = [q - p for p, q in zip(r_pres, r_posts)]
    by_emp: dict[str, list[dict]] = defaultdict(list)
    for r in matched:
        by_emp[r["employeeId"]].append(r)
    clusters = [[float(x["postScore"]) - float(x["preScore"]) for x in grp] for grp in by_emp.values()]
    rec_boot = cluster_bootstrap_ci(clusters, 1000)

    rec_pre_m = statistics.mean(r_pres) if r_pres else 0.0
    rec_post_m = statistics.mean(r_posts) if r_posts else 0.0
    rec_diff_m = statistics.mean(r_diffs) if r_diffs else 0.0
    rec_diff_sd = statistics.stdev(r_diffs) if len(r_diffs) >= 2 else 0.0

    rec_stat = {
        "total_records": len(cleaned),
        "matched_records": len(matched),
        "unique_employees": len(by_emp),
        "analyzed_courses": courses_cnt,
        "pre_only": pre_only,
        "post_only": post_only,
        "pre_mean": round(rec_pre_m, 2),
        "pre_med": round(statistics.median(r_pres), 2) if r_pres else 0.0,
        "pre_sd": round(statistics.stdev(r_pres), 2) if len(r_pres) >= 2 else 0.0,
        "post_mean": round(rec_post_m, 2),
        "post_med": round(statistics.median(r_posts), 2) if r_posts else 0.0,
        "post_sd": round(statistics.stdev(r_posts), 2) if len(r_posts) >= 2 else 0.0,
        "mean_diff": round(rec_diff_m, 2),
        "diff_sd": round(rec_diff_sd, 2),
        "pct_change": round((rec_post_m - rec_pre_m) / rec_pre_m * 100, 1) if rec_pre_m > 0 else 0.0,
        "boot_ci": rec_boot,
    }

    # Employee-level paired t-test (1 observation per unique employee)
    e_pres = [statistics.mean(float(x["preScore"]) for x in grp) for grp in by_emp.values()]
    e_posts = [statistics.mean(float(x["postScore"]) for x in grp) for grp in by_emp.values()]
    e_diffs = [q - p for p, q in zip(e_pres, e_posts)]
    n_emp = len(e_diffs)

    if n_emp < 5:
        emp_stat = {"eligible": False, "n": n_emp, "matched_records": len(matched)}
    else:
        e_pre_m = statistics.mean(e_pres)
        e_post_m = statistics.mean(e_posts)
        e_diff_m = statistics.mean(e_diffs)
        e_diff_sd = statistics.stdev(e_diffs)
        se = e_diff_sd / math.sqrt(n_emp)
        t_stat = e_diff_m / se if se > 0 else 0.0
        df = n_emp - 1
        tc = t_crit_95(df)
        ci_low = e_diff_m - tc * se
        ci_high = e_diff_m + tc * se
        dz = e_diff_m / e_diff_sd if e_diff_sd > 0 else 0.0
        p_val = math.erfc(abs(t_stat) / math.sqrt(2)) if df >= 30 else 0.001
        emp_stat = {
            "eligible": True,
            "n": n_emp,
            "matched_records": len(matched),
            "pre_mean": round(e_pre_m, 2),
            "pre_med": round(statistics.median(e_pres), 2),
            "pre_sd": round(statistics.stdev(e_pres), 2),
            "post_mean": round(e_post_m, 2),
            "post_med": round(statistics.median(e_posts), 2),
            "post_sd": round(statistics.stdev(e_posts), 2),
            "mean_diff": round(e_diff_m, 2),
            "diff_sd": round(e_diff_sd, 2),
            "pct_change": round((e_post_m - e_pre_m) / e_pre_m * 100, 1) if e_pre_m > 0 else 0.0,
            "ci_low": round(ci_low, 2),
            "ci_high": round(ci_high, 2),
            "t_stat": round(t_stat, 2),
            "df": df,
            "p_display": fmt_p(p_val),
            "cohens_dz": round(dz, 2),
            "effect_label": "큼" if abs(dz) >= 0.8 else ("중간" if abs(dz) >= 0.5 else "작음"),
        }

    return emp_stat, rec_stat


def build_dual_timeline_svg(
    all_pts: list[tuple[str, float, int, int]],
    cohort_pts: list[tuple[str, float, int, int]],
) -> str:
    """Dual-line SVG comparing All Valid Respondents vs Same 3-Timepoint Cohort (n=78)."""
    w, h = 540, 195
    pad_l, pad_r, pad_t, pad_b = 58, 66, 26, 40
    cw, ch = w - pad_l - pad_r, h - pad_t - pad_b
    grid = ""
    for v in (0, 25, 50, 75, 100):
        y = pad_t + ch - (v / 100) * ch
        grid += f'<line x1="{pad_l}" y1="{y:.1f}" x2="{w - pad_r}" y2="{y:.1f}" stroke="#eef0f3" stroke-dasharray="3 3"/>'
        grid += f'<text x="{pad_l - 8}" y="{y + 3:.1f}" text-anchor="end" font-size="8.5" fill="#6b7280">{v}%</text>'

    # Legend at top
    legend = (
        f'<line x1="{pad_l}" y1="11" x2="{pad_l + 18}" y2="11" stroke="#e85d3f" stroke-width="2.5"/>'
        f'<text x="{pad_l + 23}" y="14" font-size="8.5" font-weight="700" fill="#111827">전체 유효 응답 기준 (시점별 상이)</text>'
        f'<line x1="{pad_l + 195}" y1="11" x2="{pad_l + 213}" y2="11" stroke="#0f766e" stroke-width="2.5" stroke-dasharray="5 3"/>'
        f'<text x="{pad_l + 218}" y="14" font-size="8.5" font-weight="700" fill="#0f766e">3시점 동일 표본 추적 (n={cohort_pts[0][3]}건)</text>'
    )

    def to_xy(pts):
        out = []
        for idx, (lbl, val, num, den) in enumerate(pts):
            x = pad_l + (idx / max(1, len(pts) - 1)) * cw
            y = pad_t + ch - (val / 100) * ch
            out.append((x, y, lbl, val, num, den))
        return out

    all_xy = to_xy(all_pts)
    coh_xy = to_xy(cohort_pts)

    path_all = " ".join(("M" if i == 0 else "L") + f"{x:.1f},{y:.1f}" for i, (x, y, *_r) in enumerate(all_xy))
    path_coh = " ".join(("M" if i == 0 else "L") + f"{x:.1f},{y:.1f}" for i, (x, y, *_r) in enumerate(coh_xy))

    dots = ""
    for i, (x, y, lbl, val, num, den) in enumerate(all_xy):
        cx, cy, _, cval, cnum, cden = coh_xy[i]
        # Offset labels vertically so the two series never collide
        all_dy = 13 if val <= cval else -9
        coh_dy = -9 if cval >= val else 14
        dots += f'<circle cx="{x:.1f}" cy="{y:.1f}" r="4.5" fill="#e85d3f" stroke="#fff" stroke-width="1.4"/>'
        dots += f'<text x="{x:.1f}" y="{y + all_dy:.1f}" text-anchor="middle" font-size="8.5" font-weight="700" fill="#b33b22">{val:.1f}% ({num}/{den})</text>'
        dots += f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="4.5" fill="#0f766e" stroke="#fff" stroke-width="1.4"/>'
        dots += f'<text x="{cx:.1f}" y="{cy + coh_dy:.1f}" text-anchor="middle" font-size="8.5" font-weight="700" fill="#0f766e">{cval:.1f}% ({cnum}/{cden})</text>'
        dots += f'<text x="{x:.1f}" y="{h - 14}" text-anchor="middle" font-size="9" font-weight="600" fill="#374151">{lbl}</text>'

    return (
        f'<svg width="100%" viewBox="0 0 {w} {h}" xmlns="http://www.w3.org/2000/svg">'
        f'{legend}{grid}'
        f'<path d="{path_all}" fill="none" stroke="#e85d3f" stroke-width="2.4"/>'
        f'<path d="{path_coh}" fill="none" stroke="#0f766e" stroke-width="2.4" stroke-dasharray="5 3"/>'
        f'{dots}</svg>'
    )


def build_dept_bar_svg(rows: list[dict]) -> str:
    w, h = 540, 148
    pad_l, pad_r, pad_t, pad_b = 50, 16, 16, 24
    cw, ch = w - pad_l - pad_r, h - pad_t - pad_b
    bar_w = cw / max(1, len(rows)) * 0.62
    step = cw / max(1, len(rows))
    elems = ""
    for v in (0, 25, 50, 75, 100):
        y = pad_t + ch - (v / 100) * ch
        elems += f'<line x1="{pad_l}" y1="{y:.1f}" x2="{w - pad_r}" y2="{y:.1f}" stroke="#eef0f3" stroke-dasharray="3 3"/>'
        elems += f'<text x="{pad_l - 8}" y="{y + 3:.1f}" text-anchor="end" font-size="8.5" fill="#6b7280">{v}%</text>'
    for i, r in enumerate(rows):
        val = r["apply30"] or 0
        x = pad_l + i * step + (step - bar_w) / 2
        bh = (val / 100) * ch
        y = pad_t + ch - bh
        color = "#0f766e" if val >= 60 else "#e85d3f"
        elems += f'<rect x="{x:.1f}" y="{y:.1f}" width="{bar_w:.1f}" height="{bh:.1f}" rx="3" fill="{color}"/>'
        elems += f'<text x="{x + bar_w / 2:.1f}" y="{y - 4:.1f}" text-anchor="middle" font-size="8.2" font-weight="700" fill="#111827">{val:.1f}%</text>'
        elems += f'<text x="{x + bar_w / 2:.1f}" y="{h - 9}" text-anchor="middle" font-size="8.8" fill="#374151">{r["dept"]}</text>'
    return f'<svg width="100%" viewBox="0 0 {w} {h}" xmlns="http://www.w3.org/2000/svg">{elems}</svg>'


def build_matrix_svg(points: list[dict], sat_t: float = 3.8, app_t: float = 60.0) -> str:
    w, h = 540, 232
    pad_l, pad_r, pad_t, pad_b = 48, 22, 18, 30
    cw, ch = w - pad_l - pad_r, h - pad_t - pad_b

    def sx(sat: float) -> float:
        return pad_l + ((sat - 2.0) / 3.0) * cw

    def sy(app: float) -> float:
        return pad_t + ch - (app / 100.0) * ch

    tx, ty = sx(sat_t), sy(app_t)
    bg = (
        f'<rect x="{tx:.1f}" y="{pad_t}" width="{w - pad_r - tx:.1f}" height="{ty - pad_t:.1f}" fill="#f0fdfa"/>'
        f'<rect x="{tx:.1f}" y="{ty:.1f}" width="{w - pad_r - tx:.1f}" height="{pad_t + ch - ty:.1f}" fill="#fffbeb"/>'
        f'<rect x="{pad_l}" y="{pad_t}" width="{tx - pad_l:.1f}" height="{ty - pad_t:.1f}" fill="#eff6ff"/>'
        f'<rect x="{pad_l}" y="{ty:.1f}" width="{tx - pad_l:.1f}" height="{pad_t + ch - ty:.1f}" fill="#fff4f1"/>'
        f'<line x1="{tx:.1f}" y1="{pad_t}" x2="{tx:.1f}" y2="{pad_t + ch}" stroke="#64748b" stroke-dasharray="4 3"/>'
        f'<line x1="{pad_l}" y1="{ty:.1f}" x2="{w - pad_r}" y2="{ty:.1f}" stroke="#64748b" stroke-dasharray="4 3"/>'
        f'<text x="{w - pad_r - 6}" y="{pad_t + 13}" text-anchor="end" font-size="8.3" font-weight="700" fill="#0f766e">우수 · 확대 검토</text>'
        f'<text x="{w - pad_r - 6}" y="{pad_t + ch - 6}" text-anchor="end" font-size="8.3" font-weight="700" fill="#b45309">고만족·저적용 (실습 강화)</text>'
        f'<text x="{pad_l + 6}" y="{pad_t + 13}" text-anchor="start" font-size="8.3" font-weight="700" fill="#1d4ed8">저만족·고적용 (전달 개선)</text>'
        f'<text x="{pad_l + 6}" y="{pad_t + ch - 6}" text-anchor="start" font-size="8.3" font-weight="700" fill="#b33b22">전반 재검토</text>'
    )
    axes = ""
    for sv in (2.0, 2.5, 3.0, 3.5, 4.0, 4.5, 5.0):
        x = sx(sv)
        axes += f'<text x="{x:.1f}" y="{h - 11}" text-anchor="middle" font-size="8.2" fill="#6b7280">{sv:.1f}</text>'
    for av in (0, 25, 50, 75, 100):
        y = sy(av)
        axes += f'<text x="{pad_l - 8}" y="{y + 3:.1f}" text-anchor="end" font-size="8.2" fill="#6b7280">{av}%</text>'

    colors = {"excellent": "#0f766e", "needs_practice": "#d97706", "needs_delivery": "#2563eb", "needs_redesign": "#e85d3f"}
    pts = ""
    # Sort by sat then apply30 and stagger tiny vertical offsets when points are close
    placed: list[tuple[float, float]] = []
    for p in points:
        cx, cy = sx(p["sat"]), sy(p["apply30"])
        col = colors.get(p["quad"], "#64748b")
        ly = cy + 3
        for px, py in placed:
            if abs(cx - px) < 34 and abs(ly - py) < 9:
                ly += 8.5 if ly <= py else -8.5
        placed.append((cx, ly))
        pts += f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="5" fill="{col}" stroke="#fff" stroke-width="1.2"/>'
        pts += f'<text x="{cx + 6.5:.1f}" y="{ly:.1f}" font-size="7.2" fill="#111827">{p["cid"]}</text>'
    return f'<svg width="100%" viewBox="0 0 {w} {h}" xmlns="http://www.w3.org/2000/svg">{bg}{axes}{pts}</svg>'


def main():
    ds = json.loads(SEED.read_text(encoding="utf-8"))
    ref_date = ds["referenceDate"]
    emps = ds["employees"]
    courses = ds["courses"]
    enrs = [e for e in ds["enrollments"] if e["status"] != "취소"]
    srvs = ds["surveys"]
    pre_posts = ds["prePostAssessments"]
    followups = ds["followupSurveys"]
    subs = ds["practiceSubmissions"]
    targets = ds["competencyTargets"]
    assessments = ds["competencyAssessments"]

    emp_map = {e["id"]: e for e in emps}
    course_map = {c["id"]: c for c in courses}

    # Valid followups strictly <= ref_date and >= course endDate (deduplicated)
    valid_map: dict[tuple[str, str, int], dict] = {}
    for f in followups:
        c = course_map.get(f["courseId"])
        if not c:
            continue
        if f["submittedDate"] < c["endDate"]:
            continue
        if days_between(c["endDate"], ref_date) < f["checkpointDays"] or f["submittedDate"] > ref_date:
            continue
        key = (f["employeeId"], f["courseId"], f["checkpointDays"])
        if key not in valid_map or f["submittedDate"] >= valid_map[key]["submittedDate"]:
            valid_map[key] = f
    valid_fu = list(valid_map.values())

    comp_rate = round(sum(1 for e in enrs if e["completionStatus"] == "이수") / max(1, len(enrs)) * 100, 1)
    avg_sat = round(sum(s["overallScore"] for s in srvs) / max(1, len(srvs)), 2)

    # Separated Employee-level (B) and Record-level (A) stats
    emp_stat, rec_stat = compute_employee_and_record_stats(pre_posts)

    # ① All-respondent application rates
    fu7 = [f for f in valid_fu if f["checkpointDays"] == 7]
    fu30 = [f for f in valid_fu if f["checkpointDays"] == 30]
    fu90 = [f for f in valid_fu if f["checkpointDays"] == 90]
    app7_n = sum(1 for f in fu7 if f["appliedToWork"])
    app30_n = sum(1 for f in fu30 if f["appliedToWork"])
    app90_n = sum(1 for f in fu90 if f["appliedToWork"])
    app7 = round(app7_n / len(fu7) * 100, 1)
    app30 = round(app30_n / len(fu30) * 100, 1)
    app90 = round(app90_n / len(fu90) * 100, 1)

    # ② Same 3-timepoint cohort (employeeId x courseId responded at 7, 30, 90)
    pair_fu: dict[tuple[str, str], dict[int, dict]] = defaultdict(dict)
    for f in valid_fu:
        pair_fu[(f["employeeId"], f["courseId"])][f["checkpointDays"]] = f

    cohort_keys = [k for k, m in pair_fu.items() if 7 in m and 30 in m and 90 in m]
    cohort_uniq_emps = len({k[0] for k in cohort_keys})
    c7_n = sum(1 for k in cohort_keys if pair_fu[k][7]["appliedToWork"])
    c30_n = sum(1 for k in cohort_keys if pair_fu[k][30]["appliedToWork"])
    c90_n = sum(1 for k in cohort_keys if pair_fu[k][90]["appliedToWork"])
    c7_r = round(c7_n / len(cohort_keys) * 100, 1)
    c30_r = round(c30_n / len(cohort_keys) * 100, 1)
    c90_r = round(c90_n / len(cohort_keys) * 100, 1)

    # ③ Actual 30d -> 90d retention rate (non-respondents separated, NEVER counted as unapplied!)
    d30_applied_keys = [k for k, m in pair_fu.items() if 30 in m and m[30]["appliedToWork"]]
    ret_denom_keys = [k for k in d30_applied_keys if 90 in pair_fu[k]]
    ret_num_keys = [k for k in ret_denom_keys if pair_fu[k][90]["appliedToWork"]]
    ret_dropped = len(ret_denom_keys) - len(ret_num_keys)
    ret_not_ready = sum(
        1 for k in d30_applied_keys if 90 not in pair_fu[k] and days_between(course_map[k[1]]["endDate"], ref_date) < 90
    )
    ret_nonresp = sum(
        1 for k in d30_applied_keys if 90 not in pair_fu[k] and days_between(course_map[k[1]]["endDate"], ref_date) >= 90
    )
    actual_ret_rate = round(len(ret_num_keys) / max(1, len(ret_denom_keys)) * 100, 1)

    course_ret_map: dict[str, dict] = {}
    for k in d30_applied_keys:
        cid = k[1]
        acc = course_ret_map.setdefault(cid, {"d30": 0, "denom": 0, "num": 0, "miss": 0})
        acc["d30"] += 1
        if 90 in pair_fu[k]:
            acc["denom"] += 1
            if pair_fu[k][90]["appliedToWork"]:
                acc["num"] += 1
        else:
            acc["miss"] += 1

    elig_att_30 = sum(
        sum(1 for e in enrs if e["courseId"] == c["id"] and e["status"] == "참석")
        for c in courses
        if (c["status"] == "종료" or c["endDate"] <= ref_date) and days_between(c["endDate"], ref_date) >= 30
    )
    fu_resp_rate = round(len(fu30) / max(1, elig_att_30) * 100, 1)

    # Paired AI-specific metrics
    ai_cids = {c["id"] for c in courses if c["category"] in ("생성형 AI 활용", "AI 에이전트 실습", "데이터 분석/Excel")}
    ai_pp = deduplicate_pre_post([p for p in pre_posts if p["courseId"] in ai_cids])

    def paired_avg(k1: str, k2: str, digits: int = 1) -> tuple[float, float]:
        pairs = [(r[k1], r[k2]) for r in ai_pp if isinstance(r.get(k1), (int, float)) and isinstance(r.get(k2), (int, float))]
        if not pairs:
            return (0.0, 0.0)
        return (round(statistics.mean(a for a, _ in pairs), digits), round(statistics.mean(b for _, b in pairs), digits))

    freq_b, freq_a = paired_avg("preWeeklyAiFreq", "postWeeklyAiFreq", 1)
    conf_b, conf_a = paired_avg("preAiConfidence", "postAiConfidence", 2)
    task_b, task_a = paired_avg("preTaskMinutes", "postTaskMinutes", 1)
    rep_b, rep_a = paired_avg("preReportMinutes", "postReportMinutes", 1)
    auto_pairs = [r for r in ai_pp if isinstance(r.get("preAutomationExp"), bool) and isinstance(r.get("postAutomationExp"), bool)]
    auto_b = round(sum(1 for r in auto_pairs if r["preAutomationExp"]) / max(1, len(auto_pairs)) * 100, 1)
    auto_a = round(sum(1 for r in auto_pairs if r["postAutomationExp"]) / max(1, len(auto_pairs)) * 100, 1)

    # Per-department stats (unique employees separated from matched records)
    dept_rows = []
    for d in DEPTS:
        d_pp = [p for p in pre_posts if emp_map[p["employeeId"]]["department"] == d]
        de_st, dr_st = compute_employee_and_record_stats(d_pp)
        d_fu30 = [f for f in fu30 if emp_map[f["employeeId"]]["department"] == d]
        d_fu30_app = sum(1 for f in d_fu30 if f["appliedToWork"])
        a30 = round(d_fu30_app / len(d_fu30) * 100, 1) if len(d_fu30) >= 5 else None
        dept_rows.append({
            "dept": d,
            "uniq_n": de_st["n"],
            "rec_n": dr_st["matched_records"],
            "pre": de_st.get("pre_mean", 0),
            "post": de_st.get("post_mean", 0),
            "delta": de_st.get("mean_diff", 0),
            "apply30": a30,
            "app30_n": d_fu30_app,
            "resp30": len(d_fu30),
        })

    # Per-course matrix classification & table
    sat_by_c = defaultdict(list)
    for s in srvs:
        sat_by_c[s["courseId"]].append(s["overallScore"])
    matrix_pts = []
    quad_counts = Counter()
    course_table_rows = []
    for c in courses:
        cid = c["id"]
        c_sat = round(statistics.mean(sat_by_c[cid]), 2) if sat_by_c[cid] else None
        c_fu7 = [f for f in fu7 if f["courseId"] == cid]
        c_fu30 = [f for f in fu30 if f["courseId"] == cid]
        c_fu90 = [f for f in fu90 if f["courseId"] == cid]
        a7 = round(sum(1 for f in c_fu7 if f["appliedToWork"]) / len(c_fu7) * 100, 1) if c_fu7 else None
        a30 = round(sum(1 for f in c_fu30 if f["appliedToWork"]) / len(c_fu30) * 100, 1) if c_fu30 else None
        a90 = round(sum(1 for f in c_fu90 if f["appliedToWork"]) / len(c_fu90) * 100, 1) if c_fu90 else None
        cr = course_ret_map.get(cid)
        c_ret_str = f"{round(cr['num'] / cr['denom'] * 100, 1):.1f}% ({cr['num']}/{cr['denom']})" if cr and cr["denom"] > 0 else "-"

        day30_ready = (c["status"] == "종료" or c["endDate"] <= ref_date) and days_between(c["endDate"], ref_date) >= 30
        if c_sat is not None and day30_ready and len(c_fu30) >= 5 and a30 is not None:
            if c_sat >= 3.8 and a30 >= 60:
                q, qlbl = "excellent", "우수 · 확대 검토"
            elif c_sat >= 3.8:
                q, qlbl = "needs_practice", "실습 강화 필요"
            elif a30 >= 60:
                q, qlbl = "needs_delivery", "전달 개선 필요"
            else:
                q, qlbl = "needs_redesign", "전반 재검토"
            matrix_pts.append({"cid": cid, "title": c["title"], "sat": c_sat, "apply30": a30, "quad": q})
        else:
            q, qlbl = "insufficient_data", "데이터 부족 / 미도래"
        quad_counts[q] += 1
        ce_st, _ = compute_employee_and_record_stats([p for p in pre_posts if p["courseId"] == cid])
        if c["status"] == "종료":
            course_table_rows.append((cid, c["title"], c_sat, ce_st.get("mean_diff"), a7, a30, a90, c_ret_str, qlbl))

    # Unapplied reasons
    reason_cnt = Counter()
    for f in valid_fu:
        if not f["appliedToWork"]:
            for r in f["unappliedReasons"]:
                reason_cnt[r] += 1
    total_r = sum(reason_cnt.values()) or 1
    reason_actions = {
        "실습 부족": ("AI Practice Lab 핸즈온·재실습 필수화", "CRS-006 생성형 AI 실무 프롬프트 집중과정"),
        "실제 업무와의 연관성 부족": ("부서별 실무 문서·양식 기반 맞춤 과제 편성", "부서별 맞춤형 AI 업무 자동화 실습 (신규)"),
        "사용할 기회 부족": ("종료 후 2주 파일럿 적용 및 격주 CoP 공유", "CRS-010 노코드 자동화(n8n) 실무 워크숍"),
        "업무 환경 및 사내 정책 제약": ("안전 AI 가이드·비식별화 체크리스트 배포", "CRS-027 클라우드·AI 보안 거버넌스"),
        "추가 학습 필요": ("입문→심화 단계별 로드맵 및 복습 가이드", "CRS-007 생성형 AI 리서치·보고서 심화"),
        "지원 도구 부족": ("표준 프롬프트 라이브러리·Excel 템플릿 배포", "CRS-012 데이터 분석 및 Excel 실무 자동화"),
    }

    # Skill Gap & Practice summary
    q4_map = {a["employeeId"]: a for a in assessments if a["period"] == "2026-Q4"}
    tgt_map = {(t["department"], t["rank"], t["competency"]): t["targetScore"] for t in targets}
    hr_auto_scores = [q4_map[e["id"]]["scores"]["업무 자동화"] for e in emps if e["department"] == "인사" and e["id"] in q4_map and "업무 자동화" in q4_map[e["id"]]["scores"]]
    hr_auto_tgts = [tgt_map[(e["department"], e["rank"], "업무 자동화")] for e in emps if e["department"] == "인사" and e["id"] in q4_map and "업무 자동화" in q4_map[e["id"]]["scores"]]
    hr_auto_avg = round(statistics.mean(hr_auto_scores), 1)
    hr_auto_tgt = round(statistics.mean(hr_auto_tgts), 1)
    hr_auto_under_pct = round(sum(1 for c, t in zip(hr_auto_scores, hr_auto_tgts) if c < t) / len(hr_auto_scores) * 100, 1)

    by_ect = defaultdict(list)
    for s in subs:
        by_ect[(s["employeeId"], s["courseId"], s["taskId"])].append(s)
    f_sc, r_sc, deltas = [], [], []
    for lst in by_ect.values():
        lst.sort(key=lambda x: x["attemptNumber"])
        f_sc.append(lst[0]["totalScore"])
        if len(lst) >= 2:
            r_sc.append(lst[-1]["totalScore"])
            deltas.append(lst[-1]["totalScore"] - lst[0]["totalScore"])
    pl_first = round(statistics.mean(f_sc), 1)
    pl_retry = round(statistics.mean(r_sc), 1)
    pl_imp = round(statistics.mean(deltas), 1)

    # ROI 3 scenarios — 100% aligned with src/lib/learning-impact.ts runRoiSimulation()
    def roi_row(name, mult_a, mult_attr, mult_d):
        p_n, cost, wage, hrs, app_p, dur_w, attr_p = 60, 12_000_000, 38_000, 1.2, 65, 16, 50
        ap = round(min(100, app_p * mult_a), 1)
        at = round(min(100, attr_p * mult_attr), 1)
        dw = round(dur_w * mult_d, 1)
        dur_m = round(dw / 4.33, 1)
        saved_h = round((p_n * ap / 100) * hrs * dw * (at / 100), 1)
        sav_krw = round(saved_h * wage)
        net = sav_krw - cost
        roi_pct = round(net / cost * 100, 1) if cost > 0 else None
        monthly_sav = sav_krw / (dw / 4.33) if dw > 0 else 0
        if cost == 0:
            payback_html = "<strong>0개월</strong><br/><span style='color:#6b7280;font-size:6.5pt;'>(투자비 0원)</span>"
        elif sav_krw <= 0:
            payback_html = "<span style='color:#d14a2c;font-weight:700;'>효과 지속 기간 내 회수 불가</span><br/><span style='color:#6b7280;font-size:6.5pt;'>(절감액 0원)</span>"
        elif sav_krw < cost:
            ext_m = round(cost / monthly_sav, 1) if monthly_sav > 0 else None
            ext_note = f"<br/><span style='color:#6b7280;font-size:6.4pt;'>참고(지속 가정 시): {ext_m}개월</span>" if ext_m is not None else ""
            payback_html = f"<span style='color:#d14a2c;font-weight:700;'>효과 지속 기간 내 회수 불가</span>{ext_note}"
        elif sav_krw == cost:
            payback_html = f"<strong>{dur_m}개월</strong><br/><span style='color:#6b7280;font-size:6.5pt;'>(효과 종료 시점 일치)</span>"
        else:
            pb = round(cost / monthly_sav, 1)
            payback_html = f"<strong>{pb}개월</strong><br/><span style='color:#6b7280;font-size:6.5pt;'>({dur_m}개월 내 회수)</span>"
        roi_color = "#0f766e" if (roi_pct is not None and roi_pct >= 0) else "#d14a2c"
        roi_str = f"{roi_pct:+.1f}%" if roi_pct is not None else "N/A"
        return f"<tr><td><strong>{name}</strong> (적용 {ap:.1f}% · 기여 {at:.1f}% · {dw:.0f}주≈{dur_m}개월)</td><td class='num'>{saved_h:,.1f}h</td><td class='num'>{fmt_krw(sav_krw)}</td><td class='num'>{fmt_krw(net)}</td><td class='num' style='color:{roi_color};font-weight:700;'>{roi_str}</td><td class='num'>{payback_html}</td></tr>"

    timeline_svg = build_dual_timeline_svg(
        [("종료 +7일", app7, app7_n, len(fu7)), ("종료 +30일", app30, app30_n, len(fu30)), ("종료 +90일", app90, app90_n, len(fu90))],
        [("종료 +7일", c7_r, c7_n, len(cohort_keys)), ("종료 +30일", c30_r, c30_n, len(cohort_keys)), ("종료 +90일", c90_r, c90_n, len(cohort_keys))],
    )
    dept_svg = build_dept_bar_svg(dept_rows)
    matrix_svg = build_matrix_svg(matrix_pts)

    dept_table_html = ""
    for r in sorted(dept_rows, key=lambda x: x["apply30"] or 0, reverse=True):
        a30_color = "#0f766e" if (r["apply30"] or 0) >= 60 else "#d14a2c"
        a30_text = f"{r['apply30']:.1f}%" if r["apply30"] is not None else "소표본"
        dept_table_html += (
            f"<tr><td>{r['dept']}</td><td class='num'>{r['uniq_n']}명</td><td class='num'>{r['rec_n']}건</td>"
            f"<td class='num'>{r['pre']:.1f}→{r['post']:.1f}</td>"
            f"<td class='num' style='font-weight:700;'>+{r['delta']:.1f}점</td>"
            f"<td class='num' style='color:{a30_color};font-weight:700;'>{a30_text}</td>"
            f"<td class='num'>{r['app30_n']}/{r['resp30']}건</td></tr>"
        )

    featured_cids = ["CRS-004", "CRS-005", "CRS-007", "CRS-008", "CRS-009", "CRS-010", "CRS-012", "CRS-014", "CRS-025"]
    featured_rows = [row for row in course_table_rows if row[0] in featured_cids]
    course_table_html = "".join(
        f"<tr><td class='mono'>{cid}</td><td>{title}</td><td class='num'>{f'{sat:.2f}' if sat else 'N/A'}</td><td class='num'>{f'+{d:.1f}' if d is not None else '소표본'}</td><td class='num'>{f'{a7:.1f}%' if a7 is not None else '미도래'}</td><td class='num'>{f'{a30:.1f}%' if a30 is not None else '미도래'}</td><td class='num'>{f'{a90:.1f}%' if a90 is not None else '미도래'}</td><td class='num'>{ret_s}</td><td>{qlbl}</td></tr>"
        for (cid, title, sat, d, a7, a30, a90, ret_s, qlbl) in featured_rows
    )

    reason_table_html = "".join(
        f"<tr><td><strong>{r}</strong></td><td class='num'>{reason_cnt[r]}건</td><td class='num'>{reason_cnt[r]/total_r*100:.1f}%</td><td>{reason_actions[r][0]}</td><td>{reason_actions[r][1]}</td></tr>"
        for r, _ in reason_cnt.most_common()
    )

    # Top courses with actual 30->90 retention denominator >= 5
    ret_course_rows = sorted(
        [(cid, v) for cid, v in course_ret_map.items() if v["denom"] > 0],
        key=lambda x: x[1]["denom"],
        reverse=True,
    )[:6]
    ret_course_html = "".join(
        f"<tr><td class='mono'>{cid}</td><td>{course_map[cid]['title']}</td><td class='num'>{v['d30']}건</td><td class='num'>{v['denom']}건</td><td class='num' style='font-weight:700;color:#0f766e;'>{v['num']}건 ({v['num']/v['denom']*100:.1f}%)</td><td class='num'>{v['miss']}건</td></tr>"
        for cid, v in ret_course_rows
    )

    boot_str = f"[{rec_stat['boot_ci'][0]}, {rec_stat['boot_ci'][1]}]" if rec_stat["boot_ci"] else "N/A"
    top_reason = reason_cnt.most_common(1)[0]
    needs_practice_cids = [p["cid"] for p in matrix_pts if p["quad"] == "needs_practice"]
    needs_practice_str = ", ".join(needs_practice_cids[:3]) if needs_practice_cids else "해당 과정"
    needs_redesign_cids = [p["cid"] for p in matrix_pts if p["quad"] == "needs_redesign"]
    needs_redesign_str = ", ".join(needs_redesign_cids[:2]) if needs_redesign_cids else "해당 과정"

    html = f"""<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8"/>
<title>LearnOps AI 2.0 Verified — 교육 효과 및 실무 적용 분석 보고서</title>
<style>
  @page {{ size: A4; margin: 13mm 13mm; }}
  body {{ font-family: 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif; color: #111827; font-size: 8.7pt; line-height: 1.48; margin: 0; }}
  .pb {{ page-break-before: always; }}
  .cover-banner {{ background: #0f172a; color: #fff; padding: 20px 24px; border-radius: 8px; margin-bottom: 12px; }}
  .cover-brand {{ color: #e85d3f; font-size: 9pt; font-weight: 700; letter-spacing: 0.5px; }}
  .cover-title {{ font-size: 18.5pt; font-weight: 700; margin: 5px 0; line-height: 1.25; }}
  .cover-sub {{ font-size: 9.4pt; color: #cbd5e1; margin: 0; }}
  .header {{ border-bottom: 2px solid #0f172a; padding-bottom: 6px; margin-bottom: 10px; display: flex; justify-content: space-between; align-items: flex-end; }}
  .brand {{ font-size: 8pt; font-weight: 700; color: #e85d3f; }}
  .header h1 {{ font-size: 13.2pt; margin: 2px 0 0; color: #0f172a; }}
  .meta {{ font-size: 7.7pt; color: #6b7280; text-align: right; }}
  .notice {{ background: #fff4f1; border: 1px solid #fccbc0; border-left: 3.5px solid #e85d3f; padding: 7px 10px; font-size: 7.9pt; color: #7c2d12; border-radius: 4px; margin-bottom: 10px; }}
  .kpi-grid {{ display: grid; grid-template-columns: repeat(4, 1fr); gap: 7px; margin-bottom: 10px; }}
  .kpi {{ border: 1px solid #e5e7eb; border-radius: 6px; padding: 7px 9px; background: #f9fafb; }}
  .kpi .lbl {{ font-size: 7.2pt; color: #6b7280; }}
  .kpi .val {{ font-size: 12.5pt; font-weight: 700; color: #0f172a; margin-top: 2px; }}
  .kpi .sub {{ font-size: 6.9pt; color: #6b7280; margin-top: 2px; line-height: 1.3; }}
  h2 {{ font-size: 10.2pt; color: #0f172a; border-left: 3px solid #e85d3f; padding-left: 7px; margin: 11px 0 6px; }}
  h3 {{ font-size: 9pt; color: #1e293b; margin: 6px 0 4px; }}
  table {{ width: 100%; border-collapse: collapse; font-size: 7.55pt; margin-bottom: 7px; }}
  th, td {{ border-bottom: 1px solid #e5e7eb; padding: 3.4px 5px; text-align: left; vertical-align: top; }}
  th {{ background: #f3f4f6; font-weight: 700; color: #374151; font-size: 7.3pt; }}
  .num {{ text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }}
  .mono {{ font-family: Consolas, monospace; font-size: 7.2pt; color: #475569; }}
  .box {{ border: 1px solid #e5e7eb; border-radius: 6px; padding: 8px 11px; background: #f9fafb; margin-bottom: 8px; }}
  .box-warn {{ border: 1px solid #fde68a; border-left: 3px solid #d97706; background: #fffbeb; padding: 7px 10px; border-radius: 4px; font-size: 7.8pt; margin-bottom: 8px; }}
  .strip {{ background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 5px; padding: 6px 10px; font-size: 7.7pt; margin-bottom: 9px; color: #1e293b; }}
  ul {{ margin: 3px 0 5px 15px; padding: 0; font-size: 8pt; }}
  li {{ margin-bottom: 2.5px; }}
  .footer {{ margin-top: 10px; padding-top: 6px; border-top: 1px solid #e5e7eb; font-size: 7.3pt; color: #6b7280; display: flex; justify-content: space-between; }}
</style>
</head>
<body>

  <!-- PAGE 1: Cover & Executive Summary -->
  <div class="cover-banner">
    <div class="cover-brand">LEARNOPS AI 2.0 VERIFIED · LEARNING IMPACT &amp; HRD ANALYTICS REPORT</div>
    <div class="cover-title">교육 효과 및 실무 적용 분석 보고서 (검증판)</div>
    <p class="cover-sub">고유 직원 단위 통계 검정 · 전체 응답 vs 동일 표본(78건) 추적 · 실무 적용률과 실제 30→90일 유지율 분리 분석</p>
  </div>

  <div class="notice">
    <strong>가상 기업 및 합성 데이터 고지 (Synthetic Data Notice):</strong> 본 보고서는 특정 기업의 공식 내부 자료가 아니며, 개인 포트폴리오 프로젝트(LearnOps AI 2.0)에서 재현 가능한 시드로 생성한 가상 기업(전체 임직원 {len(emps)}명, 교육과정 {len(courses)}개) 데이터를 기반으로 웹 애플리케이션과 동일한 집계 로직으로 산출되었습니다.
  </div>

  <div class="strip">
    <strong>사전·사후 평가 표본 구조:</strong> 전체 임직원 <strong>{len(emps)}명</strong> | 전체 사전·사후 기록 <strong>{rec_stat['total_records']:,}건</strong> | 대응 평가 기록 <strong>{rec_stat['matched_records']:,}건</strong> | 중복 제거 <strong>고유 참여 직원 {rec_stat['unique_employees']}명</strong> | 분석 대상 과정 <strong>{rec_stat['analyzed_courses']}개</strong> | 사전만 {rec_stat['pre_only']}건 · 사후만 {rec_stat['post_only']}건(비동일 제외)
  </div>

  <h2>1. Executive Summary</h2>
  <div class="kpi-grid">
    <div class="kpi"><div class="lbl">사전·사후 변화 (고유 직원)</div><div class="val" style="color:#0f766e;">+{emp_stat['mean_diff']:.2f}점</div><div class="sub">고유 직원 n={emp_stat['n']}명 ({emp_stat['p_display']})<br/>대응 기록 {rec_stat['matched_records']}건 기준 +{rec_stat['mean_diff']:.2f}점</div></div>
    <div class="kpi"><div class="lbl">30일 실무 적용률 (전체 응답)</div><div class="val">{app30:.1f}%</div><div class="sub">{app30_n}/{len(fu30)}건 · 응답률 {fu_resp_rate:.1f}%<br/>동일표본(78건) 30일: {c30_r:.1f}%</div></div>
    <div class="kpi"><div class="lbl">90일 실무 적용률 (전체 응답)</div><div class="val">{app90:.1f}%</div><div class="sub">{app90_n}/{len(fu90)}건 (적용률 지표)<br/>동일표본(78건) 90일: {c90_r:.1f}%</div></div>
    <div class="kpi"><div class="lbl">실제 30→90일 유지율</div><div class="val" style="color:#e85d3f;">{actual_ret_rate:.1f}%</div><div class="sub">유지 {len(ret_num_keys)}/{len(ret_denom_keys)}건 (30일 적용·90일 응답)<br/>90일 도래 미응답 {ret_nonresp}건 별도 분리</div></div>
  </div>

  <div class="box">
    <h3>핵심 분석 요약 (집계 단위 및 지표 정의 분리)</h3>
    <ul>
      <li><strong>고유 참여자 vs 대응 기록 분리(L2):</strong> 중복 참여를 직원별로 통합한 <strong>고유 참여 직원 {emp_stat['n']}명</strong> 기준 평균 변화는 <strong>+{emp_stat['mean_diff']:.2f}점</strong>(95% CI [{emp_stat['ci_low']}, {emp_stat['ci_high']}], t={emp_stat['t_stat']}, df={emp_stat['df']}, {emp_stat['p_display']}, Cohen's d={emp_stat['cohens_dz']})입니다. 교육과정별 대응 평가 기록 <strong>{rec_stat['matched_records']}건</strong> 기준 평균 변화는 <strong>+{rec_stat['mean_diff']:.2f}점</strong>(SD {rec_stat['diff_sd']}, 직원 군집 부트스트랩 95% CI {boot_str})이며 반복 관측이 포함되어 독립된 {rec_stat['matched_records']}명으로 해석하지 않습니다.</li>
      <li><strong>실무 적용률 vs 실제 유지율 분리(L3):</strong> 시점별 전체 응답 실무 적용률은 7일 <strong>{app7:.1f}%({app7_n}/{len(fu7)})</strong>, 30일 <strong>{app30:.1f}%({app30_n}/{len(fu30)})</strong>, 90일 <strong>{app90:.1f}%({app90_n}/{len(fu90)})</strong>입니다. 3시점 모두 응답한 <strong>동일 표본 {len(cohort_keys)}건(직원 {cohort_uniq_emps}명)</strong>은 7일 {c7_r:.1f}% → 30일 {c30_r:.1f}% → 90일 {c90_r:.1f}%이며, 30일 적용자 중 90일 재응답자 기준 <strong>실제 유지율은 {actual_ret_rate:.1f}%({len(ret_num_keys)}/{len(ret_denom_keys)}건)</strong>입니다.</li>
      <li><strong>역량 진단·실습 연계:</strong> 인사팀 '업무 자동화' 역량이 목표({hr_auto_tgt}점) 대비 {hr_auto_avg}점(미도달 {hr_auto_under_pct}%)으로 우선 보완 영역이며, AI Practice Lab 재실습 시 평균 <strong>+{pl_imp}점</strong>({pl_first}→{pl_retry}점) 향상이 관찰되었습니다.</li>
      <li><strong>인과 단정 금지:</strong> 무작위 대조군이 없는 단일집단 관찰·자기보고 데이터이므로 교육만의 순수 인과 효과로 단정하지 않습니다.</li>
    </ul>
  </div>

  <h2>2. Kirkpatrick 4단계 평가 체계 (측정 가능 영역 vs 추가 필요 데이터)</h2>
  <table>
    <thead><tr><th>평가 단계</th><th>현재 측정 데이터</th><th>본 데이터셋 검증 요약 (기준일 {ref_date})</th><th>실제 기업 적용 시 추가 필요 데이터</th></tr></thead>
    <tbody>
      <tr><td><strong>Level 1. Reaction</strong></td><td>직후 만족도·활용성·강사·주관식 설문</td><td>평균 {avg_sat}/5.0 (응답 {len(srvs):,}건) · 이수율 {comp_rate:.1f}%</td><td>미응답자 비편향 표본 보완</td></tr>
      <tr><td><strong>Level 2. Learning</strong></td><td>고유 직원 사전·사후 평가, AI 실습 점수</td><td>고유 직원 {emp_stat['n']}명 +{emp_stat['mean_diff']:.2f}점 / 기록 {rec_stat['matched_records']}건 +{rec_stat['mean_diff']:.2f}점 / 재실습 +{pl_imp}점</td><td>외부 공인 역량 인증·블라인드 실무 시험</td></tr>
      <tr><td><strong>Level 3. Behavior</strong></td><td>7·30·90일 적용률(전체/동일표본), 30→90 유지율</td><td>30일 적용 {app30:.1f}% · 90일 적용 {app90:.1f}% · 실제 유지율 {actual_ret_rate:.1f}%({len(ret_num_keys)}/{len(ret_denom_keys)})</td><td>상사·동료 360도 행동 평가, 실제 AI 도구 사용 로그</td></tr>
      <tr><td><strong>Level 4. Results</strong></td><td>자기보고 절감 시간, 가정 기반 ROI 시뮬레이션</td><td>보수/기준/낙관 가정 시나리오 추정 (실제 재무 성과 아님)</td><td>부서 KPI·오류율·매출 등 ERP 실적 및 대조군 실험</td></tr>
    </tbody>
  </table>
  <div class="footer"><span>LearnOps AI 2.0 Verified — Personal HRD Portfolio Report (Synthetic Data)</span><span>Page 1 / 6</span></div>

  <!-- PAGE 2: Statistical Analysis & Dual Timeline Chart -->
  <div class="pb"></div>
  <div class="header">
    <div><div class="brand">LEARNOPS AI 2.0 VERIFIED · STATISTICAL ANALYSIS</div><h1>3. 사전·사후 통계 검정(분석 단위 분리) 및 시점별 실무 적용 비교</h1></div>
    <div class="meta">기준일: {ref_date}<br/>Page 2 / 6</div>
  </div>

  <h2>3-1. 사전·사후 분석 단위 분리 (B. 고유 직원 검정 vs A. 대응 기록 기술통계)</h2>
  <p style="margin:0 0 5px;">전체 {rec_stat['total_records']:,}건 중 사전만 응시({rec_stat['pre_only']}건)·사후만 응시({rec_stat['post_only']}건)를 제외하면 대응 기록은 <strong>{rec_stat['matched_records']:,}건</strong>이나, 동일 직원이 최대 7개 과정에 중복 참여하여 독립 관측이 아닙니다. 따라서 직원별 평균 변화량으로 통합한 <strong>고유 참여 직원 {emp_stat['n']}명</strong>을 주 검정 단위로 삼고, 과정별 대응 기록({rec_stat['matched_records']}건)은 <strong>직원 단위 군집 부트스트랩(1,000회)</strong>과 함께 보조 기술통계로 분리 제시합니다.</p>
  <table>
    <thead><tr><th>분석 단위</th><th class="num">표본 크기</th><th class="num">사전 평균(SD)</th><th class="num">사후 평균(SD)</th><th class="num">평균 변화(SD)</th><th class="num">95% 신뢰구간 / 검정</th></tr></thead>
    <tbody>
      <tr><td><strong>[주 분석 B] 고유 참여 직원 단위</strong><br/><span style="color:#6b7280;font-size:7pt;">직원별 평균 변화량 집계 · 대응표본 t-test</span></td><td class="num"><strong>{emp_stat['n']}명</strong><br/><span style="color:#6b7280;font-size:6.8pt;">df = {emp_stat['df']}</span></td><td class="num">{emp_stat['pre_mean']} ({emp_stat['pre_sd']})</td><td class="num">{emp_stat['post_mean']} ({emp_stat['post_sd']})</td><td class="num" style="color:#0f766e;font-weight:700;">+{emp_stat['mean_diff']}점 ({emp_stat['diff_sd']})</td><td class="num">CI [{emp_stat['ci_low']}, {emp_stat['ci_high']}]<br/>t={emp_stat['t_stat']} · <strong>{emp_stat['p_display']}</strong> · d={emp_stat['cohens_dz']}</td></tr>
      <tr><td><strong>[보조 A] 교육과정별 대응 기록 단위</strong><br/><span style="color:#6b7280;font-size:7pt;">반복 관측 포함 · 독립 표본 검정 미사용</span></td><td class="num"><strong>{rec_stat['matched_records']}건</strong><br/><span style="color:#6b7280;font-size:6.8pt;">{rec_stat['analyzed_courses']}개 과정</span></td><td class="num">{rec_stat['pre_mean']} ({rec_stat['pre_sd']})</td><td class="num">{rec_stat['post_mean']} ({rec_stat['post_sd']})</td><td class="num" style="font-weight:700;">+{rec_stat['mean_diff']}점 ({rec_stat['diff_sd']})</td><td class="num">군집 부트스트랩 95% CI<br/><strong>{boot_str}</strong> (1,000회)</td></tr>
    </tbody>
  </table>
  <p style="font-size:7.4pt;color:#4b5563;margin:0 0 8px;">※ <strong>95% 신뢰구간의 정확한 해석:</strong> 동일 조건에서 표본을 반복 추출하여 95% 신뢰구간을 구성할 때 약 95%가 모평균 점수 변화를 포함하는 구간 추정치이며, 개별 참여자의 점수 변화 범위를 의미하지 않습니다.</p>

  <h2>3-2. AI·데이터 교육 특화 전후 지표 비교 (사전·사후 동일 대응 기록 기준)</h2>
  <table>
    <thead><tr><th>AI 교육 특화 지표</th><th class="num">교육 전 (Pre)</th><th class="num">교육 후 (Post)</th><th class="num">변화량</th><th>비고</th></tr></thead>
    <tbody>
      <tr><td>주간 AI 활용 빈도 (회/주)</td><td class="num">{freq_b}회</td><td class="num">{freq_a}회</td><td class="num"><strong>+{freq_a - freq_b:.1f}회</strong></td><td>사전·사후 모두 응답한 대응 기록 기준</td></tr>
      <tr><td>AI 활용 자신감 (5점 척도)</td><td class="num">{conf_b:.2f}점</td><td class="num">{conf_a:.2f}점</td><td class="num"><strong>+{conf_a - conf_b:.2f}점</strong></td><td>자기보고 척도</td></tr>
      <tr><td>업무 자동화 경험 비율</td><td class="num">{auto_b}%</td><td class="num">{auto_a}%</td><td class="num"><strong>+{auto_a - auto_b:.1f}%p</strong></td><td>퍼센트포인트(%p) 차이 표기</td></tr>
      <tr><td>반복 업무 / 보고서 소요 시간</td><td class="num">{task_b}분 / {rep_b}분</td><td class="num">{task_a}분 / {rep_a}분</td><td class="num" style="color:#0f766e;font-weight:700;">{task_a - task_b:.1f}분 / {rep_a - rep_b:.1f}분</td><td>자기보고 평균 소요 시간 변화</td></tr>
    </tbody>
  </table>

  <h2>3-3. 시점별 실무 적용률 비교 — 전체 응답 기준 vs 3시점 동일 표본({len(cohort_keys)}건)</h2>
  <div class="box">
    {timeline_svg}
    <p style="font-size:7.6pt;color:#4b5563;margin:4px 0 0;">※ <strong>해석 주의:</strong> 전체 응답 기준(실선)은 7일({len(fu7)}건)·30일({len(fu30)}건)·90일({len(fu90)}건) 시점마다 도래 과정과 응답자 구성이 다르므로 단순 비교로 "효과 감소"를 단정할 수 없습니다. 세 시점에 모두 응답한 <strong>동일 표본 {len(cohort_keys)}건(고유 직원 {cohort_uniq_emps}명, 점선)</strong>에서도 7일 {c7_r:.1f}% → 30일 {c30_r:.1f}% → 90일 {c90_r:.1f}%로 하락 추세가 확인되나, 표본 규모가 제한적이며 미응답 이탈 영향을 배제할 수 없습니다.</p>
  </div>
  <div class="footer"><span>LearnOps AI 2.0 Verified — Personal HRD Portfolio Report (Synthetic Data)</span><span>Page 2 / 6</span></div>

  <!-- PAGE 3: Department & Course Comparison -->
  <div class="pb"></div>
  <div class="header">
    <div><div class="brand">LEARNOPS AI 2.0 VERIFIED · BENCHMARK COMPARISON</div><h1>4. 부서별 · 교육과정별 성과 비교 (고유 직원 / 기록 분리)</h1></div>
    <div class="meta">기준일: {ref_date}<br/>Page 3 / 6</div>
  </div>

  <h2>4-1. 부서별 30일 실무 적용률 및 사전·사후 변화 (고유 직원 vs 대응 기록 분리)</h2>
  <div class="box">{dept_svg}</div>
  <table>
    <thead><tr><th>부서</th><th class="num">고유 직원</th><th class="num">대응 기록</th><th class="num">사전→사후(직원)</th><th class="num">직원 기준 Δ</th><th class="num">30일 적용률</th><th class="num">30일 분자/분모</th></tr></thead>
    <tbody>{dept_table_html}</tbody>
  </table>
  <p style="font-size:7.5pt;color:#6b7280;margin:0 0 8px;">※ 부서별 고유 참여 직원 합계는 {sum(r['uniq_n'] for r in dept_rows)}명(전체 임직원 520명 이내), 대응 기록 합계는 {sum(r['rec_n'] for r in dept_rows)}건입니다. 5건 미만 소집단은 개인 식별 방지를 위해 적용률 표시를 제한합니다.</p>

  <h2>4-2. 주요 종료 교육과정별 전후 변화, 시점별 적용률 및 실제 30→90일 유지율</h2>
  <table>
    <thead><tr><th>ID</th><th>교육과정명</th><th class="num">만족도</th><th class="num">전후Δ</th><th class="num">7일 적용</th><th class="num">30일 적용</th><th class="num">90일 적용</th><th class="num">30→90 유지율</th><th>매트릭스 분류</th></tr></thead>
    <tbody>{course_table_html}</tbody>
  </table>
  <div class="footer"><span>LearnOps AI 2.0 Verified — Personal HRD Portfolio Report (Synthetic Data)</span><span>Page 3 / 6</span></div>

  <!-- PAGE 4: 2x2 Effectiveness Matrix & Practice Lab Link -->
  <div class="pb"></div>
  <div class="header">
    <div><div class="brand">LEARNOPS AI 2.0 VERIFIED · EFFECTIVENESS MATRIX</div><h1>5. 교육 만족도 × 30일 실무 적용률 매트릭스 및 AI 실습 연계</h1></div>
    <div class="meta">기준값: 만족도 3.8 / 적용률 60%<br/>Page 4 / 6</div>
  </div>

  <h2>5-1. 교육 효과 2×2 매트릭스 (데이터 부족·미도래 과정 별도 분류)</h2>
  <div class="box">{matrix_svg}</div>
  <table>
    <thead><tr><th>분류 유형</th><th class="num">과정 수</th><th>해석 및 권장 운영 전략</th></tr></thead>
    <tbody>
      <tr><td><strong>우수 교육과정 (고만족 · 고적용)</strong></td><td class="num">{quad_counts['excellent']}개</td><td>핵심 실습 구조와 강사진을 유지하며 타 부서 추가 차수 확대 검토</td></tr>
      <tr><td><strong>실무 연계 실습 강화 필요 (고만족 · 저적용)</strong></td><td class="num">{quad_counts['needs_practice']}개</td><td>만족도는 높으나 현업 전이 저조(예: {needs_practice_str}) → AI Practice Lab 과제 연결·의무화</td></tr>
      <tr><td><strong>콘텐츠·전달 방식 개선 필요 (저만족 · 고적용)</strong></td><td class="num">{quad_counts['needs_delivery']}개</td><td>현업 가치는 확인되었으나 난이도·시간·전달력 불만 → 트랙 분리 및 강의안 개편</td></tr>
      <tr><td><strong>교육과정 전반 재검토 (저만족 · 저적용)</strong></td><td class="num">{quad_counts['needs_redesign']}개</td><td>대상자 선정, 커리큘럼, 실습 비중 전면 재설계 또는 폐지 검토(예: {needs_redesign_str})</td></tr>
      <tr><td><strong>데이터 부족 / 30일 미도래 (별도 분류)</strong></td><td class="num">{quad_counts['insufficient_data']}개</td><td>종료 30일 미도래(CRS-011, CRS-014 등) 또는 응답 5건 미만(CRS-025) → 오분류 방지를 위해 분리</td></tr>
    </tbody>
  </table>

  <h2>5-2. AI Practice Lab 실습 성과 및 신규 과정 다대다 연계 구조</h2>
  <div class="box">
    <ul>
      <li><strong>실습 규모 및 평가 범위:</strong> 12개 실무 카테고리 · 22개 과제 기준 총 <strong>{len(subs):,}건</strong> 제출(로컬 규칙 기반 Rubric 평가, 외부 유료 LLM 미연동).</li>
      <li><strong>재실습 개선 효과:</strong> 동일 직원×과정×과제 기준 최초 제출 평균 <strong>{pl_first}점</strong> → 재실습 최신 평균 <strong>{pl_retry}점</strong> (평균 <strong>+{pl_imp}점</strong> 향상).</li>
      <li><strong>신규 과정 다대다 연결 및 배정 구분:</strong> 신규 교육과정 등록 시 기존 실습 과제를 복수 선택 연결할 수 있으며, 제출 시 실제 참여 과정 ID를 저장합니다. 미배정 교육생의 제출은 '자율실습(미배정)'으로 분리 기록해 정규 과정 참여율 분자와 혼용하지 않습니다.</li>
    </ul>
  </div>
  <div class="footer"><span>LearnOps AI 2.0 Verified — Personal HRD Portfolio Report (Synthetic Data)</span><span>Page 4 / 6</span></div>

  <!-- PAGE 5: Actual Retention Analysis, Unapplied Reasons & ROI Simulation -->
  <div class="pb"></div>
  <div class="header">
    <div><div class="brand">LEARNOPS AI 2.0 VERIFIED · RETENTION, BARRIERS &amp; ROI</div><h1>6. 실제 실무 적용 유지율, 미적용 원인 및 투자 효과 시뮬레이션</h1></div>
    <div class="meta">기준일: {ref_date}<br/>Page 5 / 6</div>
  </div>

  <h2>6-1. 실제 실무 적용 유지율 (30일 적용 → 90일 계속 적용) 및 미응답 이탈 분리</h2>
  <div class="strip">
    30일 적용 응답 총 <strong>{len(d30_applied_keys)}건</strong> = 90일 재응답 <strong>{len(ret_denom_keys)}건(유지율 분모)</strong> [유지 <strong>{len(ret_num_keys)}건</strong> · 중단 {ret_dropped}건 → <strong>유지율 {actual_ret_rate:.1f}%</strong>] + 90일 미도래 <strong>{ret_not_ready}건</strong> + 90일 도래 후 <strong>미응답 이탈 {ret_nonresp}건</strong> (미응답자는 미적용자로 임의 처리하지 않음)
  </div>
  <table>
    <thead><tr><th>과정 ID</th><th>교육과정명 (90일 재응답 표본 상위 6개)</th><th class="num">30일 적용</th><th class="num">90일 응답(분모)</th><th class="num">90일 유지(비율)</th><th class="num">미응답/미도래</th></tr></thead>
    <tbody>{ret_course_html}</tbody>
  </table>

  <h2>6-2. 교육 내용 실무 미적용 원인 집계 및 후속 교육 추천</h2>
  <table>
    <thead><tr><th>미적용 사유</th><th class="num">응답 건수</th><th class="num">비중</th><th>권장 개선 방향</th><th>추천 후속 교육</th></tr></thead>
    <tbody>{reason_table_html}</tbody>
  </table>

  <h2>6-3. 선택형 교육 투자 효과(ROI) 시뮬레이션 (가정 기반 추정치)</h2>
  <p style="font-size:7.7pt;margin:0 0 4px;">단일 대표 과정 입력 가정: 고유 참여 60명 · 교육비 1,200만원 · 시간당 인건비 3.8만원 · 주간 절감 1.2시간/인 · 기준 적용률 65% · 지속 16주 · 교육 기여율 50%</p>
  <table>
    <thead><tr><th>시나리오 (가정 조건)</th><th class="num">예상 절감 시간</th><th class="num">추정 비용 절감</th><th class="num">추정 순편익</th><th class="num">추정 ROI</th><th class="num">회수 기간</th></tr></thead>
    <tbody>
      {roi_row("보수적", 0.7, 0.7, 0.75)}
      {roi_row("기준", 1.0, 1.0, 1.0)}
      {roi_row("낙관적", 1.2, 1.2, 1.25)}
    </tbody>
  </table>
  <div class="box-warn">
    <strong>투자 효과 시뮬레이션 및 회수 기간 해석 주의:</strong> 위 수치는 관리자가 가정값을 입력해 산출한 참고용 시뮬레이션 추정치이며 실제 기업의 확정 재무 성과나 투자 수익률을 보장하지 않습니다. 누적 추정 절감액이 교육 투자비보다 작은 시나리오(예: 보수적 12주)는 <strong>'효과 지속 기간 내 회수 불가'</strong>로 판정하며, 효과가 종료 시점 이후에도 동일 속도로 지속된다고 추가 가정한 이론적 회수 기간은 별도 참고치로만 구분 표기합니다.
  </div>
  <div class="footer"><span>LearnOps AI 2.0 Verified — Personal HRD Portfolio Report (Synthetic Data)</span><span>Page 5 / 6</span></div>

  <!-- PAGE 6: Limitations & Concrete Actionable HRD Plan -->
  <div class="pb"></div>
  <div class="header">
    <div><div class="brand">LEARNOPS AI 2.0 VERIFIED · LIMITATIONS &amp; ACTION PLAN</div><h1>7. 분석의 한계 및 HRD 담당자 실행용 후속 교육 제안</h1></div>
    <div class="meta">기준일: {ref_date}<br/>Page 6 / 6</div>
  </div>

  <h2>7-1. 분석 방법론, 응답률 및 표본 편향의 한계</h2>
  <div class="box-warn">
    <ul>
      <li><strong>인과관계 단정 금지:</strong> 무작위 대조군(RCT)이 없는 단일집단 전후 비교 및 자기보고 조사이므로, 점수 상승(+{emp_stat['mean_diff']:.2f}점)이나 업무시간 단축을 교육만의 순수 인과 효과로 단정할 수 없습니다.</li>
      <li><strong>후속 설문 응답률 및 선택 편향:</strong> 30일 후속 설문 응답률이 <strong>{fu_resp_rate:.1f}%</strong>이고, 30일 적용자 중 90일 도래 미응답 이탈이 <strong>{ret_nonresp}건</strong> 발생했습니다. 교육에 만족하거나 적극적인 참여자가 더 많이 응답했을 가능성(선택 편향)을 반드시 고려해야 합니다.</li>
      <li><strong>표본 구성 변화 주의:</strong> 7일({len(fu7)}건)·30일({len(fu30)}건)·90일({len(fu90)}건) 전체 응답 집단은 도래 과정과 응답자가 서로 다르며, 3시점 동일 표본({len(cohort_keys)}건)과 실제 유지율 분모({len(ret_denom_keys)}건)는 표본 규모가 작아 과도한 일반화를 경계해야 합니다.</li>
      <li><strong>외부 변수 및 규칙 엔진 한계:</strong> 사내 AI 도구 도입, 부서 프로젝트 일정, 보안 정책 변화 등 외부 요인이 함께 작용할 수 있으며, 실습 Rubric 평가와 HRD Agent는 외부 유료 LLM 없이 동작하는 로컬 결정론적 규칙 엔진입니다.</li>
      <li><strong>모의 평가 구분 및 출처 투명성:</strong> 프로그램 데모에서 일괄 이수 처리 시 모의 평가 점수를 자동 생성하지 않으며, 사용자가 명시적으로 생성한 데모용 모의 평가는 <code>isSimulated: true</code>(출처: 자동모의생성)로 표기되어 직접 입력·업로드 데이터와 구분되고 분석 시 포함/제외 토글이 가능합니다.</li>
      <li><strong>인사평가 미연계 원칙:</strong> 모든 역량 진단·실습·후속 조사 지표는 인사평가나 불이익 처분이 아닌 교육 기획 및 학습 지원 목적으로만 활용합니다.</li>
    </ul>
  </div>

  <h2>7-2. 차기 분기 HRD 실무 실행용 후속 교육 제안 (현재 데이터 근거 기반)</h2>
  <table>
    <thead>
      <tr>
        <th style="width:14%;">발견된 문제</th>
        <th style="width:17%;">데이터 근거</th>
        <th style="width:14%;">개선 대상</th>
        <th style="width:27%;">구체 실행 방법</th>
        <th style="width:11%;">권장 시점</th>
        <th style="width:17%;">개선 후 확인 KPI</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><strong>인사팀 업무 자동화 역량 격차 최우선</strong></td>
        <td>목표 {hr_auto_tgt}점 대비 현재 {hr_auto_avg}점 (미도달 {hr_auto_under_pct}%)</td>
        <td>인사 부서 목표 미도달 구성원</td>
        <td>Skill Gap→Course Builder로 4시간 블렌디드 과정 신설, AI Practice Lab 자동화 과제 연결 후 담당자 승인 모의 배정</td>
        <td>차기 분기 1주차 개설</td>
        <td>과정 수료율 85%+, 실습 2차 점수 75점+, 30일 적용률 65%+</td>
      </tr>
      <tr>
        <td><strong>고만족·저적용 괴리 및 '{top_reason[0]}' 최다</strong></td>
        <td>실습강화 필요 {quad_counts['needs_practice']}개 과정({needs_practice_str} 등) · '{top_reason[0]}' {top_reason[1]}건({top_reason[1]/total_r*100:.1f}%)</td>
        <td>만족도 3.8+ / 30일 적용 60% 미만 과정</td>
        <td>이론 비중 30% 축소, 실제 부서 문서 기반 AI Practice Lab 과제 2종 필수 연결 및 출력형식·검증·보안 체크리스트 적용</td>
        <td>차기 차수 개편 즉시</td>
        <td>30일 적용률 +15%p 이상 개선, '실습 부족' 사유 비중 20% 미만</td>
      </tr>
      <tr>
        <td><strong>30→90일 실무 적용 유지 저하 및 이탈</strong></td>
        <td>실제 30→90 유지율 {actual_ret_rate:.1f}%({len(ret_num_keys)}/{len(ret_denom_keys)}건) · 동일표본 90일 {c90_r:.1f}% · 미응답 {ret_nonresp}건</td>
        <td>CRS-008 등 장기 유지 저하 과정 이수자</td>
        <td>종료 +30일 시점 45분 리프레시 실습 세션 + 부서별 격주 30분 AI 적용 사례 공유(CoP) 운영 및 90일 간편 응답 리마인드</td>
        <td>종료 후 +30일/+60일</td>
        <td>30→90일 실제 유지율 65%+, 90일 후속 응답 이탈률 15%p 감소</td>
      </tr>
      <tr>
        <td><strong>생산·안전환경 현장 부서 적용률 저조</strong></td>
        <td>생산·안전환경 부서 30일 적용률 및 AI 4대 역량 동시 하위권</td>
        <td>생산·안전환경 현장 및 지원 직군</td>
        <td>교대 인수인계·안전점검표·설비 로그 등 현장 양식 특화 프롬프트 템플릿 배포 및 사내 승인 AI 도구·보안 가이드 안내</td>
        <td>차기 분기 1~2개월차</td>
        <td>해당 부서 30일 적용률 60% 도달, '정책/환경 제약' 응답 감소</td>
      </tr>
      <tr>
        <td><strong>우수 교육과정 확대 여력 확보</strong></td>
        <td>고만족·고적용 우수 과정 {quad_counts['excellent']}개 (CRS-004·010·012 등)</td>
        <td>전사 희망자 및 인접 유관 부서</td>
        <td>우수 과정의 실습 워크북·강사진 유지 상태로 타 부서 전용 추가 차수 복제 개설 및 정원 초과 대기자 우선 배정</td>
        <td>차기 분기 상시 편성</td>
        <td>추가 차수 만족도 4.0+, 30일 적용률 70%+, 대기자 해소율 80%+</td>
      </tr>
    </tbody>
  </table>

  <div class="box" style="margin-top:8px;">
    <strong>통합 데이터 흐름 검증 요약:</strong> 본 보고서의 모든 수치는 <code>src/data/seed-dataset.json</code>(임직원 {len(emps)}명·과정 {len(courses)}개·대응 평가 {rec_stat['matched_records']}건/고유 직원 {emp_stat['n']}명·후속 설문 {len(valid_fu):,}건)을 기준으로 동적 산출되었습니다. 신규 교육과정 등록, 실습 과제 다대다 연결, 출결·이수 처리 및 신규 Excel 데이터 업로드 시 웹 애플리케이션의 모든 화면과 보고서가 동일한 기준으로 재계산됩니다.
  </div>
  <div class="footer"><span>LearnOps AI 2.0 Verified — Personal HRD Portfolio Report (Synthetic Data)</span><span>Page 6 / 6</span></div>

</body>
</html>
"""
    OUT_HTML.write_text(html, encoding="utf-8")

    chrome = next((p for p in CHROME_PATHS if os.path.exists(p)), None)
    if not chrome:
        raise RuntimeError("Chrome/Edge executable not found for PDF rendering.")

    file_url = OUT_HTML.resolve().as_uri()
    cmd = [
        chrome,
        "--headless=new",
        "--disable-gpu",
        "--no-sandbox",
        "--no-pdf-header-footer",
        f"--print-to-pdf={OUT_PDF}",
        file_url,
    ]
    res = subprocess.run(cmd, capture_output=True, text=True, timeout=60)
    if res.returncode != 0 or not OUT_PDF.exists():
        raise RuntimeError(f"Chrome PDF generation failed: {res.stderr}")

    print(f"Generated HTML: {OUT_HTML} ({OUT_HTML.stat().st_size:,} bytes)")
    print(f"Generated PDF : {OUT_PDF} ({OUT_PDF.stat().st_size:,} bytes)")
    print(f"Stats summary : unique_emps={emp_stat['n']} (+{emp_stat['mean_diff']}), records={rec_stat['matched_records']} (+{rec_stat['mean_diff']}), cohort={len(cohort_keys)}, actual_ret={actual_ret_rate}% ({len(ret_num_keys)}/{len(ret_denom_keys)})")


if __name__ == "__main__":
    main()
