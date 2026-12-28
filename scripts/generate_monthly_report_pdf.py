"""
LearnOps AI — Sample Monthly HRD Operations Report PDF Generator
Builds a crisp A4 Korean PDF directly from src/data/seed-dataset.json using Headless Chrome.
"""
from __future__ import annotations

import json
import os
import subprocess
from collections import Counter, defaultdict
from pathlib import Path

BASE = Path(__file__).resolve().parent.parent
SEED = BASE / "src" / "data" / "seed-dataset.json"
OUT_DIR = BASE / "reports"
OUT_DIR.mkdir(parents=True, exist_ok=True)
OUT_HTML = OUT_DIR / "LearnOps_Monthly_Report_Sample.html"
OUT_PDF = OUT_DIR / "LearnOps_Monthly_Report_Sample.pdf"

CHROME_PATHS = [
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
]


def fmt_krw(n: int) -> str:
    if n >= 100_000_000:
        return f"{n / 100_000_000:.2f}억원"
    return f"{round(n / 10_000):,}만원"


def main():
    ds = json.loads(SEED.read_text(encoding="utf-8"))
    emps = ds["employees"]
    courses = ds["courses"]
    enrs = [e for e in ds["enrollments"] if e["status"] != "취소"]
    srvs = ds["surveys"]

    emp_map = {e["id"]: e for e in emps}
    course_map = {c["id"]: c for c in courses}

    unique_enr = len({e["employeeId"] for e in enrs})
    attended = [e for e in enrs if e["status"] == "참석"]
    completed = [e for e in enrs if e["completionStatus"] == "이수"]
    incomplete = [e for e in enrs if e["completionStatus"] == "미이수"]
    noshows = [e for e in enrs if e["status"] == "미참석(노쇼)"]

    avg_sat = round(sum(s["overallScore"] for s in srvs) / len(srvs), 2)
    b_alloc = sum(c["budgetAllocated"] for c in courses)
    b_act = sum(c["budgetActual"] for c in courses)
    exec_rate = round(b_act / b_alloc * 100, 1)
    cpp = round(b_act / len(attended))

    # Dept table
    dept_stats = defaultdict(lambda: {"emps": 0, "enr": 0, "comp": 0, "inc": 0, "mand_inc": 0})
    for e in emps:
        dept_stats[e["department"]]["emps"] += 1
    for en in enrs:
        d = emp_map[en["employeeId"]]["department"]
        dept_stats[d]["enr"] += 1
        if en["completionStatus"] == "이수":
            dept_stats[d]["comp"] += 1
        if en["completionStatus"] == "미이수":
            dept_stats[d]["inc"] += 1
            if course_map[en["courseId"]]["isMandatory"]:
                dept_stats[d]["mand_inc"] += 1

    dept_rows = ""
    for d, v in sorted(dept_stats.items(), key=lambda x: x[1]["comp"] / max(1, x[1]["enr"])):
        rate = v["comp"] / max(1, v["enr"]) * 100
        badge = ' style="color:#d14a2c;font-weight:700;"' if rate < 65 else ""
        dept_rows += f"<tr><td>{d}</td><td class='num'>{v['emps']}명</td><td class='num'>{v['enr']}건</td><td class='num'>{v['comp']}건</td><td class='num'{badge}>{rate:.1f}%</td><td class='num'>{v['mand_inc']}건</td></tr>"

    # Low satisfaction courses
    srv_by_c = defaultdict(list)
    for s in srvs:
        srv_by_c[s["courseId"]].append(s["overallScore"])
    sat_rows = ""
    for cid, vals in sorted(srv_by_c.items(), key=lambda x: sum(x[1]) / len(x[1]))[:6]:
        avg = sum(vals) / len(vals)
        c = course_map[cid]
        style = ' style="color:#d14a2c;font-weight:700;"' if avg < 3.2 else ""
        sat_rows += f"<tr><td>{c['title']}</td><td>{c['instructor']}</td><td class='num'>{len(vals)}건</td><td class='num'{style}>{avg:.2f} / 5.0</td></tr>"

    # Budget overruns
    overruns = [c for c in courses if c["budgetActual"] > c["budgetAllocated"]]
    over_rows = "".join(
        f"<tr><td>{c['title']}</td><td class='num'>{fmt_krw(c['budgetAllocated'])}</td><td class='num'>{fmt_krw(c['budgetActual'])}</td><td class='num' style='color:#d14a2c;font-weight:700;'>+{fmt_krw(c['budgetActual']-c['budgetAllocated'])}</td></tr>"
        for c in overruns
    )

    # Survey negative topics
    kw_map = {
        "실습 부족": ["실습", "예제", "워크숍"],
        "교육 난이도": ["난이도", "어려워", "기초반"],
        "교육 시간": ["시간", "짧아", "분할", "타이트"],
        "강사 전달력": ["강사", "전달력", "발표 속도"],
        "교육 자료": ["자료", "UI", "실습 파일"],
    }
    neg_cnt = Counter()
    for s in srvs:
        if s["overallScore"] <= 3:
            for k, kws in kw_map.items():
                if any(w in s["comment"] for w in kws):
                    neg_cnt[k] += 1
    neg_items = "".join(f"<li><strong>{k}:</strong> 부정 응답(3점 이하) {v}건 확인</li>" for k, v in neg_cnt.most_common())

    html = f"""<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8" />
<title>LearnOps AI — 월간 교육 성과 보고서 샘플</title>
<style>
  @page {{ size: A4; margin: 16mm 15mm; }}
  body {{ font-family: 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif; color: #111827; font-size: 9.5pt; line-height: 1.5; margin: 0; }}
  .header {{ border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: flex-end; }}
  .brand {{ font-size: 10pt; font-weight: 700; color: #e85d3f; letter-spacing: 0.4px; }}
  h1 {{ font-size: 17pt; margin: 4px 0 0; color: #0f172a; }}
  .meta {{ font-size: 8.5pt; color: #6b7280; text-align: right; }}
  .notice {{ background: #fff4f1; border: 1px solid #fccbc0; border-left: 3px solid #e85d3f; padding: 7px 10px; font-size: 8.3pt; color: #7c2d12; margin-bottom: 14px; border-radius: 4px; }}
  .kpi-grid {{ display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 16px; }}
  .kpi {{ border: 1px solid #e5e7eb; border-radius: 6px; padding: 9px 10px; background: #f9fafb; }}
  .kpi .lbl {{ font-size: 7.8pt; color: #6b7280; }}
  .kpi .val {{ font-size: 14pt; font-weight: 700; color: #0f172a; margin-top: 2px; }}
  .kpi .sub {{ font-size: 7.5pt; color: #9ca3af; margin-top: 2px; }}
  h2 {{ font-size: 11pt; color: #0f172a; border-left: 3px solid #e85d3f; padding-left: 7px; margin: 16px 0 7px; }}
  table {{ width: 100%; border-collapse: collapse; font-size: 8.5pt; margin-bottom: 10px; }}
  th, td {{ border-bottom: 1px solid #e5e7eb; padding: 6px 7px; text-align: left; }}
  th {{ background: #f3f4f6; font-weight: 700; color: #374151; font-size: 8pt; }}
  .num {{ text-align: right; font-variant-numeric: tabular-nums; }}
  ul {{ margin: 4px 0 8px 18px; padding: 0; font-size: 8.8pt; }}
  .footer {{ margin-top: 18px; padding-top: 8px; border-top: 1px solid #e5e7eb; font-size: 7.8pt; color: #6b7280; display: flex; justify-content: space-between; }}
  .pb {{ page-break-before: always; }}
</style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">LEARNOPS AI · HRD OPERATIONS REPORT</div>
      <h1>월간 교육 성과 보고서 (샘플)</h1>
    </div>
    <div class="meta">기간: 2026-07-01 ~ 2026-12-28<br/>기준일: {ds['referenceDate']}</div>
  </div>

  <div class="notice">
    <strong>가상 데이터 및 독립 프로젝트 고지:</strong> 본 보고서는 특정 기업의 공식 내부 자료가 아니며, 개인 포트폴리오 프로젝트(LearnOps AI)에서 생성한 가상 데이터(시드 20261228)로 자동 집계된 샘플 보고서입니다.
  </div>

  <h2>1. Executive Summary & 핵심 지표</h2>
  <div class="kpi-grid">
    <div class="kpi"><div class="lbl">전체 대상자</div><div class="val">{len(emps):,}명</div><div class="sub">9개 부서 가상 임직원</div></div>
    <div class="kpi"><div class="lbl">교육 이수율</div><div class="val">{len(completed)/len(enrs)*100:.1f}%</div><div class="sub">이수 {len(completed):,} / 유효 {len(enrs):,}건</div></div>
    <div class="kpi"><div class="lbl">평균 만족도</div><div class="val">{avg_sat:.2f} / 5.0</div><div class="sub">응답 {len(srvs):,}건</div></div>
    <div class="kpi"><div class="lbl">예산 집행률</div><div class="val">{exec_rate:.1f}%</div><div class="sub">1인당 {fmt_krw(cpp)}</div></div>
    <div class="kpi"><div class="lbl">인원 신청률</div><div class="val">{unique_enr/len(emps)*100:.1f}%</div><div class="sub">1회 이상 신청자 기준</div></div>
    <div class="kpi"><div class="lbl">참여율 (출석)</div><div class="val">{len(attended)/len(enrs)*100:.1f}%</div><div class="sub">참석 {len(attended):,}건</div></div>
    <div class="kpi"><div class="lbl">노쇼 비율</div><div class="val">{len(noshows)/len(enrs)*100:.1f}%</div><div class="sub">미참석 {len(noshows):,}건</div></div>
    <div class="kpi"><div class="lbl">미이수 건수</div><div class="val" style="color:#d14a2c;">{len(incomplete):,}건</div><div class="sub">리마인드 대상 포함</div></div>
  </div>

  <h2>2. 부서별 교육 현황 (이수율 낮은 순)</h2>
  <table>
    <thead><tr><th>부서</th><th class="num">인원</th><th class="num">유효 신청</th><th class="num">이수</th><th class="num">이수율</th><th class="num">필수 미이수</th></tr></thead>
    <tbody>{dept_rows}</tbody>
  </table>

  <h2>3. 교육과정별 만족도 하위 6개 과정</h2>
  <table>
    <thead><tr><th>교육과정명</th><th>강사</th><th class="num">응답 수</th><th class="num">평균 만족도</th></tr></thead>
    <tbody>{sat_rows}</tbody>
  </table>

  <div class="pb"></div>
  <div class="header">
    <div>
      <div class="brand">LEARNOPS AI · HRD OPERATIONS REPORT</div>
      <h1>예산 · 설문 원인 분석 및 차월 계획</h1>
    </div>
    <div class="meta">Page 2 / 2</div>
  </div>

  <h2>4. 예산 초과 집행 과정</h2>
  <table>
    <thead><tr><th>교육과정명</th><th class="num">배정 예산</th><th class="num">집행 금액</th><th class="num">초과액</th></tr></thead>
    <tbody>{over_rows}</tbody>
  </table>

  <h2>5. 주관식 설문 부정 의견 주요 분류 (3점 이하)</h2>
  <ul>{neg_items}</ul>
  <p style="font-size:8.2pt;color:#6b7280;">※ 설문 응답률 25% 미만 과정(CRS-025 등)은 미응답 편향 가능성이 있어 단일 원인으로 단정하지 않습니다.</p>

  <h2>6. 우선순위별 개선 과제 및 차월 운영 계획</h2>
  <ul>
    <li><strong>[긴급] 마감 D-3 필수교육 미이수자 집중 안내:</strong> 생산·안전환경 등 이수율 저조 부서를 우선으로 담당자 승인 기반 리마인드 메일(WF-02) 발송 시뮬레이션 및 수강 시간 배정 협의.</li>
    <li><strong>[주의] 만족도 하락 과정 커리큘럼 개편:</strong> <code>CRS-014 AI 에이전트 워크플로우 심화</code>의 이론 비중 축소, 현업 데이터 실습 시간 확대 및 입문/심화 트랙 분리.</li>
    <li><strong>[주의] 정원 초과·일정 충돌 조정:</strong> <code>CRS-006</code> 대기자 수요 대응을 위한 추가 차수 복제 개설 및 <code>CRS-021 ↔ CRS-022</code> 시간대 조정.</li>
    <li><strong>[관리] 예산 통제 기준 점검:</strong> 외부 대관 오프라인 과정의 사내 교육장 전환 또는 강사비·대관비 상한 가이드라인 검토.</li>
    <li><strong>[예정] 2027년 1월 운영:</strong> 신규/주니어 AI 리터러시 모집 홍보 및 신규 입사자 온보딩 필수교육 자동 배정(WF-06) 상시 점검.</li>
  </ul>

  <div class="footer">
    <span>LearnOps AI — Personal HRD Portfolio Project</span>
    <span>Generated from synthetic dataset (seed: 20261228)</span>
  </div>
</body>
</html>
"""
    OUT_HTML.write_text(html, encoding="utf-8")

    chrome = next((p for p in CHROME_PATHS if os.path.exists(p)), None)
    if not chrome:
        print("ERROR: Chrome/Edge executable not found.")
        return

    cmd = [
        chrome,
        "--headless=new",
        "--disable-gpu",
        "--no-pdf-header-footer",
        f"--print-to-pdf={OUT_PDF}",
        OUT_HTML.as_uri(),
    ]
    subprocess.run(cmd, check=True)
    print(f"PDF_CREATED: {OUT_PDF} ({OUT_PDF.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
