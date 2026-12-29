"""
LearnOps AI — Deterministic Synthetic HRD Dataset Generator
Generates realistic, privacy-safe virtual corporate L&D data with deliberate anomalies
for testing detection, analytics, recommendation, automation, and AI agent tools.

Output:
- src/data/seed-dataset.json
- sample_data/*.csv (7 domain tables + 1 dirty upload validation sample)
- sample_data/learnops_sample_bundle.xlsx (multi-sheet Excel sample)
"""
from __future__ import annotations

import csv
import datetime as dt
import json
import os
import random
from pathlib import Path

SEED = 20261228
REF_DATE = dt.date(2026, 12, 28)

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_OUT = BASE_DIR / "src" / "data"
SAMPLE_OUT = BASE_DIR / "sample_data"
DATA_OUT.mkdir(parents=True, exist_ok=True)
SAMPLE_OUT.mkdir(parents=True, exist_ok=True)

DEPARTMENTS = [
    ("경영지원", 52, ["총무/시설", "법무/컴플라이언스", "경영기획"]),
    ("인사", 38, ["HRD/역량개발", "채용/온보딩", "보상/노무"]),
    ("재무", 46, ["회계/결산", "자금/세무", "재무기획"]),
    ("연구개발", 84, ["공정R&D", "소재분석", "AI모델링"]),
    ("생산", 92, ["공정운영", "품질관리", "설비보전"]),
    ("안전환경", 42, ["안전관리", "환경규제", "ESG대응"]),
    ("IT", 64, ["백엔드/인프라", "데이터엔지니어", "보안/거버넌스"]),
    ("영업", 58, ["B2B영업", "해외영업", "기술영업"]),
    ("마케팅", 44, ["브랜드/콘텐츠", "디지털마케팅", "시장분석"]),
]

RANKS = ["사원", "선임", "책임", "수석", "팀장"]
RANK_WEIGHTS = [0.24, 0.28, 0.26, 0.14, 0.08]

LAST_NAMES = ["김", "이", "박", "최", "정", "강", "조", "윤", "장", "임", "한", "오", "서", "신", "권", "황", "안", "송", "전", "홍"]
FIRST_SYL_1 = ["민", "서", "지", "도", "하", "유", "수", "현", "주", "예", "태", "준", "은", "다", "시", "건", "채", "승", "정", "성"]
FIRST_SYL_2 = ["준", "연", "우", "윤", "빈", "아", "진", "호", "원", "서", "훈", "민", "희", "영", "철", "혁", "림", "재", "은", "수"]

SKILL_POOL = {
    "경영지원": ["문서작성", "생성형AI기초", "프로젝트관리", "Excel자동화", "정보보안"],
    "인사": ["HR애널리틱스", "퍼실리테이션", "생성형AI기초", "AI에이전트", "리더십코칭"],
    "재무": ["재무모델링", "Excel자동화", "SQL기초", "리스크관리", "데이터시각화"],
    "연구개발": ["Python분석", "AI에이전트", "생성형AI기초", "실험설계", "특허/보안"],
    "생산": ["공정안전", "품질통계", "설비진단", "Excel자동화", "정보보안"],
    "안전환경": ["공정안전", "ESG리포팅", "법규컴플라이언스", "위험성평가", "보고서작성"],
    "IT": ["Python분석", "AI에이전트", "SQL기초", "클라우드보안", "자동화설계"],
    "영업": ["제안서작성", "협상전략", "생성형AI기초", "데이터시각화", "CRM분석"],
    "마케팅": ["콘텐츠기획", "생성형AI기초", "데이터시각화", "퍼포먼스분석", "고객조사"],
}

CATEGORIES = [
    "신입사원 온보딩",
    "생성형 AI 활용",
    "AI 에이전트 실습",
    "데이터 분석/Excel",
    "리더십",
    "직무 역량 강화",
    "정보보안",
    "안전 및 윤리",
]

GOAL_TEMPLATES = [
    "반복 보고서 작성 시간을 줄이기 위한 생성형 AI·자동화 역량 확보",
    "실무 데이터를 직접 분석·시각화하여 의사결정 근거 강화",
    "AI 에이전트 도구 호출 워크플로우를 부서 업무에 시범 적용",
    "팀 내 피드백·코칭 역량 및 조직 협업 리더십 강화",
    "필수 컴플라이언스·정보보안·안전 기준 숙지 및 리스크 예방",
    "신규 직무 적응 및 사내 핵심 프로세스 빠른 이해",
]

COMMENTS_BY_CAT = {
    "positive": [
        ("실습 비중이 높아 바로 업무 프롬프트와 엑셀 수식에 적용할 수 있었습니다.", 5),
        ("강사님이 실제 현업 예시를 들어 설명해 주어 이해가 빠르고 전달력이 좋았습니다.", 5),
        ("교육 자료가 체계적으로 정리되어 있어 사후 복습 자료로도 매우 유용합니다.", 4),
        ("교육 운영 안내가 제때 와서 일정 조율이 쉬웠고 실습 환경도 안정적이었습니다.", 4),
    ],
    "difficulty": [
        ("초급 과정이라고 안내되었으나 사전 설명 없이 용어가 어려워 난이도 조절이 필요합니다.", 2),
        ("비개발 직군 기준으로는 코드와 개념 난이도가 다소 높게 느껴졌습니다.", 2),
        ("기초반과 심화반으로 난이도를 분리 운영하면 훨씬 도움이 될 것 같습니다.", 3),
    ],
    "practice": [
        ("이론 설명 비중이 커서 직접 해보는 실습 시간이 부족했습니다.", 2),
        ("실습 예제가 적어서 끝나고 현업에 바로 적용하기에 연습이 더 필요합니다.", 2),
        ("실습 부족 문제가 아쉽고, 실제 데이터 기반 워크숍 시간을 늘려주면 좋겠습니다.", 3),
    ],
    "duration": [
        ("다루는 내용 대비 교육 시간이 너무 짧아 후반부 핵심 실습이 급하게 끝났습니다.", 2),
        ("오후 집중 시간이 길어 교육 시간을 2회차로 분할 운영하면 좋겠습니다.", 3),
        ("전체 시간 배분이 타이트해 질의응답 시간이 부족했습니다.", 2),
    ],
    "instructor": [
        ("강사 전달력이 다소 빠르고 질문에 대한 구체적 피드백이 아쉬웠습니다.", 2),
        ("발표 속도가 일정하지 않고 슬라이드를 그대로 읽는 구간이 많아 집중이 어려웠습니다.", 2),
    ],
    "material": [
        ("교육 자료 일부가 최신 버전 UI와 달라 따라가는 데 혼선이 있었습니다.", 3),
        ("사전 배포 자료와 당일 실습 파일 구성이 일치하지 않아 보완이 필요합니다.", 2),
    ],
    "ops": [
        ("강의장 좌석과 네트워크 연결이 불안정해 실습 파일 다운로드가 지연되었습니다.", 2),
        ("신청 및 리마인드 메일 안내가 명확했으나 수료 기준 확인이 조금 번거로웠습니다.", 3),
    ],
}


def build_employees(rng: random.Random) -> list[dict]:
    employees = []
    idx = 1001
    for dept, count, roles in DEPARTMENTS:
        for i in range(count):
            name = rng.choice(LAST_NAMES) + rng.choice(FIRST_SYL_1) + rng.choice(FIRST_SYL_2)
            # First 4-5 in each dept include recent new hires
            if i < 4 and dept in ("연구개발", "IT", "영업", "인사", "생산", "마케팅"):
                join_offset = rng.randint(10, 58)
                rank = "사원"
                is_new = True
            else:
                join_offset = rng.randint(90, 2900)
                rank = rng.choices(RANKS, weights=RANK_WEIGHTS, k=1)[0]
                is_new = False
            join_date = (REF_DATE - dt.timedelta(days=join_offset)).isoformat()
            pool = SKILL_POOL[dept]
            skills = rng.sample(pool, k=rng.randint(2, min(4, len(pool))))
            interests = rng.sample(CATEGORIES, k=rng.randint(2, 3))
            emp_id = f"EMP-{idx}"
            idx += 1
            employees.append({
                "id": emp_id,
                "name": name,
                "email": f"{emp_id.lower()}@demo-learnops.local",
                "department": dept,
                "rank": rank,
                "jobRole": rng.choice(roles),
                "joinDate": join_date,
                "isNewHire": is_new,
                "skills": skills,
                "interests": interests,
                "learningGoal": rng.choice(GOAL_TEMPLATES),
            })
    return employees


def build_courses() -> list[dict]:
    specs = [
        # (id, title, cat, mode, diff, mandatory, depts, ranks, start, end, sTime, eTime, deadline, hrs, cap, loc, skills, bAlloc, bAct, status, instr)
        ("CRS-001", "신입사원 온보딩 부트캠프 (7월 차수)", "신입사원 온보딩", "오프라인", "입문", True, [], ["사원"], "2026-07-06", "2026-07-08", "09:30", "17:30", "2026-07-15", 16, 40, "본사 대강당 A", ["신규직무적응", "보고서작성"], 18000000, 16800000, "종료", "정수현 수석"),
        ("CRS-002", "신입사원 온보딩 부트캠프 (10월 차수)", "신입사원 온보딩", "블렌디드", "입문", True, [], ["사원"], "2026-10-12", "2026-10-14", "09:30", "17:30", "2026-10-20", 16, 40, "본사 대강당 B", ["신규직무적응", "보고서작성"], 17500000, 16200000, "종료", "정수현 수석"),
        ("CRS-003", "신입사원 온보딩 부트캠프 (12월 차수)", "신입사원 온보딩", "블렌디드", "입문", True, [], ["사원"], "2026-12-21", "2026-12-23", "09:30", "16:30", "2026-12-31", 12, 35, "본사 교육장 301호", ["신규직무적응", "정보보안"], 15000000, 11800000, "진행중", "정수현 수석"),
        ("CRS-004", "생성형 AI 업무 활용 입문 (7월)", "생성형 AI 활용", "온라인 실시간", "입문", False, [], [], "2026-07-20", "2026-07-20", "14:00", "17:00", "2026-07-31", 3, 120, "Zoom 웨비나", ["생성형AI기초"], 6000000, 5500000, "종료", "김태윤 강사"),
        ("CRS-005", "생성형 AI 문서·기획 자동화 (9월)", "생성형 AI 활용", "블렌디드", "초급", False, ["경영지원", "인사", "마케팅", "영업"], [], "2026-09-14", "2026-09-15", "13:30", "17:30", "2026-09-25", 8, 60, "스마트랩 202호", ["생성형AI기초", "문서작성"], 9500000, 8900000, "종료", "박지민 강사"),
        # Anomaly: Over-capacity course
        ("CRS-006", "생성형 AI 실무 프롬프트 집중과정", "생성형 AI 활용", "오프라인", "초급", False, [], [], "2026-12-29", "2026-12-29", "13:00", "17:00", "2026-12-31", 4, 30, "AI 트레이닝룸 401호", ["생성형AI기초", "보고서작성"], 8000000, 7400000, "모집중", "박지민 강사"),
        ("CRS-007", "생성형 AI 리서치·보고서 심화", "생성형 AI 활용", "온라인 실시간", "중급", False, [], [], "2026-11-11", "2026-11-12", "10:00", "12:00", "2026-11-20", 4, 80, "MS Teams", ["생성형AI기초", "보고서작성"], 7000000, 6200000, "종료", "이서연 강사"),
        ("CRS-008", "AI 에이전트 개념과 업무 적용 (8월)", "AI 에이전트 실습", "블렌디드", "초급", False, ["IT", "연구개발", "인사"], [], "2026-08-18", "2026-08-19", "14:00", "17:00", "2026-08-31", 6, 50, "AI 트레이닝룸 401호", ["AI에이전트", "자동화설계"], 12000000, 11400000, "종료", "한도훈 박사"),
        # Anomaly: Budget overrun (actual > allocated)
        ("CRS-009", "AI 에이전트 활용 해커톤 실습", "AI 에이전트 실습", "오프라인", "중급", False, ["IT", "연구개발", "인사", "재무"], [], "2026-11-24", "2026-11-25", "09:30", "18:00", "2026-12-05", 16, 40, "외부 컨벤션홀", ["AI에이전트", "자동화설계", "Python분석"], 18000000, 23400000, "종료", "한도훈 박사"),
        ("CRS-010", "노코드 자동화(n8n) 실무 워크숍", "AI 에이전트 실습", "온라인 실시간", "초급", False, [], [], "2026-10-22", "2026-10-23", "14:00", "16:30", "2026-11-02", 5, 70, "Zoom 웨비나", ["AI에이전트", "자동화설계"], 8500000, 7900000, "종료", "윤채원 강사"),
        ("CRS-011", "RAG 기반 사내 지식봇 구축 입문", "AI 에이전트 실습", "블렌디드", "고급", False, ["IT", "연구개발"], ["선임", "책임", "수석"], "2026-12-07", "2026-12-09", "13:00", "17:00", "2026-12-18", 12, 35, "AI 트레이닝룸 402호", ["AI에이전트", "Python분석"], 14000000, 13200000, "종료", "한도훈 박사"),
        ("CRS-012", "데이터 분석 및 Excel 실무 자동화 (7월)", "데이터 분석/Excel", "오프라인", "초급", False, [], [], "2026-07-14", "2026-07-15", "09:30", "16:30", "2026-07-24", 12, 45, "디지털 교육장 201호", ["Excel자동화", "데이터시각화"], 9000000, 8100000, "종료", "최성민 강사"),
        ("CRS-013", "비즈니스 데이터 시각화 & 대시보드", "데이터 분석/Excel", "온라인 실시간", "중급", False, [], [], "2026-08-26", "2026-08-27", "10:00", "12:30", "2026-09-04", 5, 90, "MS Teams", ["데이터시각화", "HR애널리틱스"], 7500000, 6900000, "종료", "최성민 강사"),
        # Anomaly: Satisfaction drop (low rating + clear recurring negative comments)
        ("CRS-014", "AI 에이전트 워크플로우 심화", "AI 에이전트 실습", "온라인 실시간", "중급", False, [], [], "2026-12-03", "2026-12-04", "13:00", "15:00", "2026-12-12", 4, 80, "Zoom 웨비나", ["AI에이전트", "자동화설계"], 10000000, 9600000, "종료", "조현우 외부강사"),
        ("CRS-015", "SQL 기반 데이터 추출·분석 입문", "데이터 분석/Excel", "블렌디드", "초급", False, ["IT", "재무", "인사", "마케팅"], [], "2026-09-21", "2026-09-22", "13:30", "17:30", "2026-10-05", 8, 55, "디지털 교육장 201호", ["SQL기초", "데이터시각화"], 11000000, 10200000, "종료", "장민서 강사"),
        ("CRS-016", "Python 판다스 데이터 정제 실습", "데이터 분석/Excel", "오프라인", "중급", False, ["연구개발", "IT", "재무"], [], "2026-10-27", "2026-10-28", "09:30", "17:00", "2026-11-06", 13, 35, "AI 트레이닝룸 402호", ["Python분석", "Excel자동화"], 13000000, 12100000, "종료", "장민서 강사"),
        ("CRS-017", "신임 팀장 리더십 전환 과정", "리더십", "오프라인", "중급", True, [], ["팀장"], "2026-08-05", "2026-08-06", "09:00", "17:30", "2026-08-20", 14, 30, "인재개발원 1관", ["리더십코칭", "퍼실리테이션"], 16000000, 15100000, "종료", "오지영 교수"),
        ("CRS-018", "1on1 피드백 및 성과 코칭 워크숍", "리더십", "오프라인", "중급", False, [], ["책임", "수석", "팀장"], "2026-09-09", "2026-09-09", "13:00", "18:00", "2026-09-18", 5, 50, "본사 세미나룸 C", ["리더십코칭", "협상전략"], 9500000, 8800000, "종료", "오지영 교수"),
        # Anomaly: Budget overrun 2
        ("CRS-019", "임원·팀장 전략 리더십 포럼", "리더십", "오프라인", "고급", False, [], ["수석", "팀장"], "2026-11-18", "2026-11-19", "09:30", "18:00", "2026-11-28", 14, 45, "외부 연수원 그랜드홀", ["리더십코칭", "리스크관리"], 22000000, 27800000, "종료", "서동혁 교수"),
        ("CRS-020", "수평적 협업과 갈등 관리", "리더십", "이러닝", "초급", False, [], [], "2026-10-01", "2026-10-31", "00:00", "23:59", "2026-11-15", 3, 200, "LMS 온라인", ["퍼실리테이션"], 4500000, 4100000, "종료", "강예린 강사"),
        # Anomaly: Schedule conflict pair (CRS-021 & CRS-022 overlap on 2026-12-30 10:00~12:00)
        ("CRS-021", "B2B 기술 영업 제안 전략 워크숍", "직무 역량 강화", "오프라인", "중급", False, ["영업", "마케팅"], [], "2026-12-30", "2026-12-30", "10:00", "12:00", "2026-12-31", 2, 40, "본사 세미나룸 A", ["제안서작성", "협상전략"], 5000000, 4200000, "모집중", "임준호 강사"),
        ("CRS-022", "디지털 마케팅 성과 분석 실무", "직무 역량 강화", "온라인 실시간", "중급", False, ["마케팅", "영업"], [], "2026-12-30", "2026-12-30", "10:00", "12:00", "2026-12-31", 2, 50, "Zoom 웨비나", ["퍼포먼스분석", "데이터시각화"], 5000000, 4400000, "모집중", "신유진 강사"),
        ("CRS-023", "ESG 공시 대응 및 탄소회계 기초", "직무 역량 강화", "이러닝", "초급", False, ["안전환경", "재무", "경영지원"], [], "2026-08-01", "2026-08-31", "00:00", "23:59", "2026-09-10", 4, 150, "LMS 온라인", ["ESG리포팅", "법규컴플라이언스"], 5500000, 5000000, "종료", "전하린 강사"),
        ("CRS-024", "스마트 공정 품질 통계(SPC) 실무", "직무 역량 강화", "오프라인", "중급", False, ["생산", "연구개발"], [], "2026-09-28", "2026-09-29", "09:30", "17:00", "2026-10-10", 12, 45, "생산기술 교육장", ["품질통계", "설비진단"], 12500000, 11800000, "종료", "권태호 수석"),
        # Anomaly: Low survey response rate
        ("CRS-025", "글로벌 계약 및 협상 실무", "직무 역량 강화", "온라인 실시간", "중급", False, ["영업", "경영지원", "재무"], [], "2026-12-10", "2026-12-11", "14:00", "16:30", "2026-12-18", 5, 65, "MS Teams", ["협상전략", "리스크관리"], 6500000, 6100000, "종료", "황민재 변호사"),
        ("CRS-026", "전사 정보보안 기본 교육 (상반기 보수)", "정보보안", "이러닝", "입문", True, [], [], "2026-07-01", "2026-07-31", "00:00", "23:59", "2026-08-10", 2, 550, "LMS 온라인", ["정보보안"], 4000000, 3800000, "종료", "안승우 보안팀장"),
        ("CRS-027", "클라우드·AI 보안 거버넌스", "정보보안", "온라인 실시간", "중급", False, ["IT", "연구개발"], [], "2026-10-15", "2026-10-15", "13:30", "16:30", "2026-10-25", 3, 100, "MS Teams", ["클라우드보안", "정보보안"], 6000000, 5600000, "종료", "안승우 보안팀장"),
        # Anomaly: Deadline within 3 days + production dept drop
        ("CRS-028", "2026 하반기 필수 정보보안 및 개인정보 보호", "정보보안", "이러닝", "입문", True, [], [], "2026-11-01", "2026-12-31", "00:00", "23:59", "2026-12-31", 2, 550, "LMS 온라인", ["정보보안"], 5000000, 4700000, "진행중", "안승우 보안팀장"),
        # Anomaly: Production dept mandatory drop + deadline in 3 days
        ("CRS-029", "현장 공정안전관리(PSM) 법정필수 교육", "안전 및 윤리", "블렌디드", "초급", True, ["생산", "안전환경", "연구개발"], [], "2026-11-10", "2026-12-31", "09:00", "12:00", "2026-12-31", 3, 240, "안전교육센터/LMS", ["공정안전", "위험성평가"], 12000000, 11000000, "진행중", "송재현 센터장"),
        ("CRS-030", "윤리경영 및 직장 내 괴롭힘 예방", "안전 및 윤리", "이러닝", "입문", True, [], [], "2026-09-01", "2026-09-30", "00:00", "23:59", "2026-10-15", 2, 550, "LMS 온라인", ["법규컴플라이언스"], 3800000, 3500000, "종료", "홍주연 팀장"),
        ("CRS-031", "연구개발 데이터 보안 및 특허 실무", "정보보안", "온라인 실시간", "초급", False, ["연구개발", "IT"], [], "2026-08-20", "2026-08-20", "14:00", "16:30", "2026-08-31", 2.5, 90, "Zoom 웨비나", ["특허/보안", "정보보안"], 5500000, 5100000, "종료", "김도윤 변리사"),
        ("CRS-032", "2027 신입/주니어 AI 리터러시 사전 모집", "생성형 AI 활용", "블렌디드", "입문", False, [], ["사원", "선임"], "2027-01-08", "2027-01-09", "13:30", "16:30", "2027-01-15", 6, 60, "AI 트레이닝룸 401호", ["생성형AI기초", "AI에이전트"], 9000000, 1200000, "모집중", "박지민 강사"),
    ]
    courses = []
    for s in specs:
        (cid, title, cat, mode, diff, mand, depts, ranks, sDate, eDate, sTime, eTime, ddl, hrs, cap, loc, skills, bAlloc, bAct, status, instr) = s
        courses.append({
            "id": cid,
            "title": title,
            "category": cat,
            "description": f"{title} 과정은 {'필수 이수 기준에 맞춘 컴플라이언스·기초 역량' if mand else '현업 문제 해결에 바로 적용하는 실습 중심 역량'} 향상을 목표로 운영됩니다.",
            "instructor": instr,
            "deliveryMode": mode,
            "difficulty": diff,
            "isMandatory": mand,
            "targetDepartments": depts,
            "targetRanks": ranks,
            "startDate": sDate,
            "endDate": eDate,
            "startTime": sTime,
            "endTime": eTime,
            "deadlineDate": ddl,
            "durationHours": hrs,
            "capacity": cap,
            "location": loc,
            "completionCriteria": {
                "minAttendancePct": 80,
                "minScore": 70 if diff in ("중급", "고급") else 60,
                "requiresSurvey": status == "종료" and cid != "CRS-025",
            },
            "targetSkills": skills,
            "materials": [f"{title} 강의안.pdf", f"{cid}_실습워크북.xlsx" if "Excel" in cat or "AI" in cat else f"{cid}_참고가이드.pdf"],
            "budgetAllocated": bAlloc,
            "budgetActual": bAct,
            "status": status,
        })
    return courses


def generate_enrollments_and_surveys(rng: random.Random, employees: list[dict], courses: list[dict]):
    enrollments = []
    surveys = []
    eid = 1
    sid = 1
    # Designate 12 repeat no-show employees
    repeat_noshow_emps = {e["id"] for e in rng.sample(employees, k=12)}
    shared_conflict_emps = [e for e in employees if e["department"] in ("영업", "마케팅")][:12]
    conflict_ids = {e["id"] for e in shared_conflict_emps}

    for c in courses:
        cid = c["id"]
        eligible = [
            e for e in employees
            if (not c["targetDepartments"] or e["department"] in c["targetDepartments"])
            and (not c["targetRanks"] or e["rank"] in c["targetRanks"])
        ]

        # Pick enrollees
        if cid in ("CRS-026", "CRS-028", "CRS-030"):
            selected = rng.sample(eligible, k=min(len(eligible), 445 if cid == "CRS-028" else 485))
        elif cid == "CRS-006":
            # Over-capacity anomaly: cap 30, 38 enrolled + 6 waitlist
            selected = rng.sample(eligible, k=44)
        elif cid == "CRS-021":
            extra = [e for e in eligible if e["id"] not in conflict_ids]
            selected = shared_conflict_emps + rng.sample(extra, k=16)
        elif cid == "CRS-022":
            extra = [e for e in eligible if e["id"] not in conflict_ids]
            selected = shared_conflict_emps + rng.sample(extra, k=20)
        elif cid == "CRS-025":
            selected = rng.sample(eligible, k=min(len(eligible), 48))
        elif cid == "CRS-029":
            selected = eligible  # all production, safety, R&D
        elif cid == "CRS-032":
            selected = rng.sample(eligible, k=11)  # low enrollment warning
        else:
            target_n = min(len(eligible), max(18, int(c["capacity"] * rng.uniform(0.72, 0.96))))
            selected = rng.sample(eligible, k=target_n)

        start_d = dt.date.fromisoformat(c["startDate"])
        end_d = dt.date.fromisoformat(c["endDate"])

        for idx, emp in enumerate(selected):
            # New hire mandatory gap anomaly for CRS-003 (leave half incomplete)
            enrolled_d = (start_d - dt.timedelta(days=rng.randint(3, 18))).isoformat()
            if start_d > REF_DATE:
                enrolled_d = (REF_DATE - dt.timedelta(days=rng.randint(1, 10))).isoformat()

            if c["status"] == "모집중":
                status = "대기" if (cid == "CRS-006" and idx >= c["capacity"]) else "신청"
                att = 0
                score = None
                comp = "진행중"
                comp_d = None
            elif c["status"] == "진행중":
                if cid == "CRS-028" and emp["department"] == "생산":
                    # Anomaly: production dept sharp mandatory drop (only ~36% completed)
                    done = rng.random() < 0.36
                elif cid == "CRS-029" and emp["department"] == "생산":
                    done = rng.random() < 0.42
                elif cid == "CRS-003" and emp["isNewHire"]:
                    done = rng.random() < 0.35
                else:
                    done = rng.random() < 0.78
                if done:
                    status = "참석"
                    att = rng.randint(85, 100)
                    score = rng.randint(72, 98)
                    comp = "이수"
                    comp_d = (REF_DATE - dt.timedelta(days=rng.randint(1, 12))).isoformat()
                else:
                    status = "신청"
                    att = rng.choice([0, 20, 40])
                    score = None
                    comp = "미이수"
                    comp_d = None
            else:
                # Ended courses
                if emp["id"] in repeat_noshow_emps and rng.random() < 0.65:
                    status = "미참석(노쇼)"
                    att = 0
                    score = None
                    comp = "미이수"
                    comp_d = None
                else:
                    roll = rng.random()
                    if roll < 0.05:
                        status = "취소"
                        att = 0
                        score = None
                        comp = "취소"
                        comp_d = None
                    elif roll < 0.14:
                        status = "미참석(노쇼)"
                        att = 0
                        score = None
                        comp = "미이수"
                        comp_d = None
                    else:
                        status = "참석"
                        att = rng.randint(75, 100)
                        score = rng.randint(58, 99)
                        passed = att >= c["completionCriteria"]["minAttendancePct"] and score >= c["completionCriteria"]["minScore"]
                        comp = "이수" if passed else "미이수"
                        comp_d = (end_d + dt.timedelta(days=rng.randint(0, 3))).isoformat() if passed else None

            enrollments.append({
                "id": f"ENR-{eid:05d}",
                "employeeId": emp["id"],
                "courseId": cid,
                "enrolledDate": enrolled_d,
                "status": status,
                "attendanceRate": att,
                "score": score,
                "completionStatus": comp,
                "completedDate": comp_d,
            })
            eid += 1

            # Surveys for attended records
            if status == "참석":
                if cid == "CRS-025":
                    # Anomaly: low survey response rate (~12%)
                    survey_prob = 0.12
                else:
                    survey_prob = 0.56 if c["status"] == "종료" else 0.42
                if rng.random() < survey_prob:
                    if cid == "CRS-014":
                        # Satisfaction drop anomaly
                        cat = rng.choices(["difficulty", "practice", "duration", "instructor", "material"], weights=[0.3, 0.35, 0.2, 0.1, 0.05], k=1)[0]
                        comment, base_score = rng.choice(COMMENTS_BY_CAT[cat])
                        overall = max(1, min(3, base_score))
                        useful = max(1, min(3, overall + rng.choice([0, 0, -1])))
                        instr_s = max(1, min(3, overall + rng.choice([0, 1])))
                        rec = rng.randint(2, 5)
                    else:
                        cat = rng.choices(
                            ["positive", "difficulty", "practice", "duration", "instructor", "material", "ops"],
                            weights=[0.62, 0.07, 0.09, 0.06, 0.04, 0.06, 0.06],
                            k=1,
                        )[0]
                        comment, base_score = rng.choice(COMMENTS_BY_CAT[cat])
                        overall = max(1, min(5, base_score + rng.choice([0, 0, 1 if base_score < 5 else 0])))
                        useful = max(1, min(5, overall + rng.choice([-1, 0, 0, 0])))
                        instr_s = max(1, min(5, overall + rng.choice([0, 0, 1 if overall < 5 else 0])))
                        rec = max(1, min(10, overall * 2 - rng.choice([0, 1])))
                    sub_d = min(REF_DATE, end_d + dt.timedelta(days=rng.randint(0, 5))).isoformat()
                    surveys.append({
                        "id": f"SRV-{sid:05d}",
                        "courseId": cid,
                        "employeeId": emp["id"],
                        "department": emp["department"],
                        "submittedDate": sub_d,
                        "overallScore": overall,
                        "usefulnessScore": useful,
                        "instructorScore": instr_s,
                        "recommendScore": rec,
                        "comment": comment,
                    })
                    sid += 1

    return enrollments, surveys


def build_workflows_and_logs():
    workflows = [
        {
            "id": "WF-01",
            "name": "교육 안내 자동화",
            "description": "신규 교육과정 등록 시 대상자를 자동 선정하고 개인별 안내 메일 초안을 생성합니다.",
            "triggerLabel": "교육 등록 이벤트",
            "scheduleRule": "과정 등록 즉시(수동 테스트 가능)",
            "enabled": True,
            "requiresApproval": True,
            "steps": ["교육 등록 확인", "대상자 자동 선정", "개인별 안내문 생성", "담당자 승인", "발송 시뮬레이션"],
            "lastRunAt": "2026-12-26 09:15",
            "lastStatus": "정상",
        },
        {
            "id": "WF-02",
            "name": "필수교육 미이수자 리마인드",
            "description": "마감 임박 필수교육 미이수자를 조회·필터링해 중복 없이 리마인드 메일 초안을 작성합니다.",
            "triggerLabel": "매일 오전 9시 (로컬 시뮬레이션)",
            "scheduleRule": "09:00 KST (브라우저 종료 시 자동 미실행)",
            "enabled": True,
            "requiresApproval": True,
            "reminderWindowDays": 7,
            "steps": ["미이수자 조회", "마감일(D-N 이내) 확인", "중복 발송 필터링", "안내문 초안 생성", "담당자 승인·발송 시뮬레이션"],
            "lastRunAt": None,
            "lastStatus": "미실행",
        },
        {
            "id": "WF-03",
            "name": "교육 시작 D-1 사전 안내",
            "description": "시작 하루 전 교육 신청자에게 시간·장소·준비물을 자동 안내합니다.",
            "triggerLabel": "교육 시작 D-1",
            "scheduleRule": "매일 14:00 KST (시뮬레이션)",
            "enabled": True,
            "requiresApproval": True,
            "steps": ["D-1 교육 탐색", "신청자 확인", "시간/장소 안내문 작성", "담당자 승인", "발송 시뮬레이션"],
            "lastRunAt": "2026-12-27 14:00",
            "lastStatus": "정상",
        },
        {
            "id": "WF-04",
            "name": "만족도 설문 배포 및 집계",
            "description": "종료된 과정 참석자에게 설문 링크 안내문을 작성하고 응답 현황을 집계합니다.",
            "triggerLabel": "교육 종료 후",
            "scheduleRule": "종료 +1일 10:00 KST (시뮬레이션)",
            "enabled": True,
            "requiresApproval": False,
            "steps": ["종료 과정 참석자 조회", "설문 안내문 작성", "중복 발송 방지", "응답 현황 집계"],
            "lastRunAt": "2026-12-12 10:05",
            "lastStatus": "실패",
        },
        {
            "id": "WF-05",
            "name": "주간 교육 운영 리포트 자동 생성",
            "description": "주간 데이터를 집계하고 이상 현황을 탐지해 보고서 초안을 자동 생성합니다.",
            "triggerLabel": "매주 월요일 오전 8시",
            "scheduleRule": "매주 월 08:00 KST (시뮬레이션)",
            "enabled": True,
            "requiresApproval": True,
            "steps": ["교육 데이터 집계", "이상 현황 탐지", "리포트 초안 작성", "담당자 검토"],
            "lastRunAt": "2026-12-28 08:00",
            "lastStatus": "정상",
        },
        {
            "id": "WF-06",
            "name": "신규 입사자 온보딩 배정",
            "description": "최근 입사한 신입사원에게 필수 온보딩·정보보안 과정을 자동 배정하고 안내문을 생성합니다.",
            "triggerLabel": "신입사원 데이터 등록",
            "scheduleRule": "등록 즉시(수동 테스트 가능)",
            "enabled": True,
            "requiresApproval": True,
            "steps": ["신입사원 감지", "필수교육 자동 배정", "온보딩 일정 생성", "안내 메일 초안 작성"],
            "lastRunAt": "2026-12-20 11:20",
            "lastStatus": "정상",
        },
    ]

    logs = [
        {
            "id": "LOG-001",
            "workflowId": "WF-04",
            "workflowName": "만족도 설문 배포 및 집계",
            "executedAt": "2026-12-12 10:05",
            "status": "실패",
            "failedStep": "응답 현황 집계",
            "targetCourseId": "CRS-025",
            "targetCount": 39,
            "uniqueEmployeeCount": 39,
            "skippedDuplicateCount": 0,
            "sentEmployeeCourseKeys": [],
            "messagePreview": "[설문 안내] 글로벌 계약 및 협상 실무(CRS-025) 만족도 조사 응답률 집계 오류",
            "note": "테스트용 시뮬레이션 실패 기록 — '응답 현황 집계' 단계 실제 재실행 가능",
            "stepResults": [
                {"step": "종료 과정 참석자 조회", "status": "완료", "detail": "CRS-025 참석자 조회 완료", "executedAt": "2026-12-12 10:05"},
                {"step": "설문 안내문 작성", "status": "완료", "detail": "미응답 참석자 안내 초안 작성", "executedAt": "2026-12-12 10:05"},
                {"step": "중복 발송 방지", "status": "완료", "detail": "중복 키 필터 적용", "executedAt": "2026-12-12 10:05"},
                {"step": "응답 현황 집계", "status": "실패", "detail": "집계 단계 일시 오류(재시도 필요)", "executedAt": "2026-12-12 10:05"},
            ],
        },
        {
            "id": "LOG-002",
            "workflowId": "WF-05",
            "workflowName": "주간 교육 운영 리포트 자동 생성",
            "executedAt": "2026-12-28 08:00",
            "status": "완료(시뮬레이션)",
            "targetCount": 32,
            "skippedDuplicateCount": 0,
            "sentEmployeeCourseKeys": [],
            "messagePreview": "[주간 리포트] 2026-12-28 기준 전체 이수율·이상 징후·예산 집행 현황 요약 완료",
            "note": "Reports 탭에서 수정 및 내보내기 가능",
        },
    ]
    return workflows, logs


def export_csv(path: Path, rows: list[dict]):
    if not rows:
        return
    fieldnames = list(rows[0].keys())
    with path.open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=fieldnames)
        w.writeheader()
        for r in rows:
            flat = {}
            for k, v in r.items():
                flat[k] = json.dumps(v, ensure_ascii=False) if isinstance(v, (list, dict)) else v
            w.writerow(flat)


def main():
    rng = random.Random(SEED)
    employees = build_employees(rng)
    courses = build_courses()
    enrollments, surveys = generate_enrollments_and_surveys(rng, employees, courses)
    workflows, automation_logs = build_workflows_and_logs()

    dataset = {
        "generatedAt": "2026-12-28 16:15:00",
        "referenceDate": REF_DATE.isoformat(),
        "isSynthetic": True,
        "employees": employees,
        "courses": courses,
        "enrollments": enrollments,
        "surveys": surveys,
        "workflows": workflows,
        "automationLogs": automation_logs,
        "savedReports": [],
        "sentNotificationKeys": [],
    }

    from generate_v2_extension import extend_dataset_v2
    dataset = extend_dataset_v2(dataset, REF_DATE)

    with (DATA_OUT / "seed-dataset.json").open("w", encoding="utf-8") as f:
        json.dump(dataset, f, ensure_ascii=False)

    # Export 7 clean sample CSV files
    export_csv(SAMPLE_OUT / "01_employees.csv", employees)
    export_csv(SAMPLE_OUT / "02_courses.csv", courses)
    export_csv(SAMPLE_OUT / "03_enrollments.csv", enrollments)
    export_csv(SAMPLE_OUT / "04_attendance.csv", [
        {"enrollmentId": e["id"], "employeeId": e["employeeId"], "courseId": e["courseId"], "status": e["status"], "attendanceRate": e["attendanceRate"], "score": e["score"]}
        for e in enrollments
    ])
    export_csv(SAMPLE_OUT / "05_completions.csv", [
        {"enrollmentId": e["id"], "employeeId": e["employeeId"], "courseId": e["courseId"], "completionStatus": e["completionStatus"], "completedDate": e["completedDate"]}
        for e in enrollments if e["completionStatus"] in ("이수", "미이수")
    ])
    export_csv(SAMPLE_OUT / "06_surveys.csv", surveys)
    export_csv(SAMPLE_OUT / "07_budgets.csv", [
        {"courseId": c["id"], "title": c["title"], "category": c["category"], "budgetAllocated": c["budgetAllocated"], "budgetActual": c["budgetActual"]}
        for c in courses
    ])

    # Export 1 dirty enrollment CSV for error-validation demo
    dirty_rows = [
        {"employeeId": "EMP-1001", "courseId": "CRS-006", "enrolledDate": "2026-12-20", "status": "신청", "attendanceRate": 0, "score": "", "completionStatus": "진행중"},
        {"employeeId": "", "courseId": "CRS-006", "enrolledDate": "2026-12-20", "status": "신청", "attendanceRate": 0, "score": "", "completionStatus": "진행중"},
        {"employeeId": "EMP-1002", "courseId": "CRS-999", "enrolledDate": "2026-12-20", "status": "신청", "attendanceRate": 0, "score": "", "completionStatus": "진행중"},
        {"employeeId": "EMP-1003", "courseId": "CRS-006", "enrolledDate": "2026-13-45", "status": "신청", "attendanceRate": 150, "score": 120, "completionStatus": "이상상태"},
        {"employeeId": "EMP-1001", "courseId": "CRS-006", "enrolledDate": "2026-12-20", "status": "신청", "attendanceRate": 0, "score": "", "completionStatus": "진행중"},
    ]
    export_csv(SAMPLE_OUT / "08_dirty_upload_test.csv", dirty_rows)

    # Export v2.0 clean CSV files + dirty v2.0 validation CSV
    export_csv(SAMPLE_OUT / "09_competency_targets.csv", dataset["competencyTargets"])
    export_csv(SAMPLE_OUT / "10_competency_assessments.csv", [
        {
            "id": a["id"],
            "employeeId": a["employeeId"],
            "period": a["period"],
            "assessedDate": a["assessedDate"],
            "source": a["source"],
            **{f"score_{k}": a["scores"].get(k, "") for k in [
                "생성형 AI 활용 능력", "프롬프트 설계", "AI 에이전트 활용", "업무 자동화",
                "데이터 분석", "Excel 활용", "데이터 시각화", "보고서 작성",
                "커뮤니케이션", "리더십", "문제 해결", "디지털 도구 활용"
            ]}
        }
        for a in dataset["competencyAssessments"][:300]
    ])
    export_csv(SAMPLE_OUT / "11_practice_submissions.csv", [
        {
            "id": s["id"],
            "taskId": s["taskId"],
            "employeeId": s["employeeId"],
            "courseId": s["courseId"],
            "attemptNumber": s["attemptNumber"],
            "submittedAt": s["submittedAt"],
            "totalScore": s["totalScore"],
            "submissionText": s["submissionText"].replace("\n", " "),
        }
        for s in dataset["practiceSubmissions"][:300]
    ])
    export_csv(SAMPLE_OUT / "12_learning_impact_followups.csv", [
        {
            "id": f["id"],
            "courseId": f["courseId"],
            "employeeId": f["employeeId"],
            "checkpointDays": f["checkpointDays"],
            "submittedDate": f["submittedDate"],
            "appliedToWork": f["appliedToWork"],
            "applicationScore": f["applicationScore"],
            "weeklySavedMinutes": f["weeklySavedMinutes"],
            "continuedLearning": f["continuedLearning"],
            "unappliedReasons": ",".join(f["unappliedReasons"]),
            "applicationCase": f["applicationCase"],
        }
        for f in dataset["followupSurveys"][:300]
    ])
    dirty_v2_rows = [
        {"courseId": "CRS-004", "employeeId": "EMP-1001", "checkpointDays": 30, "submittedDate": "2026-09-01", "appliedToWork": "true", "applicationScore": 4, "weeklySavedMinutes": 60, "continuedLearning": "true", "unappliedReasons": ""},
        {"courseId": "CRS-004", "employeeId": "EMP-9999", "checkpointDays": 30, "submittedDate": "2026-09-01", "appliedToWork": "true", "applicationScore": 4, "weeklySavedMinutes": 60, "continuedLearning": "true", "unappliedReasons": ""},
        {"courseId": "CRS-004", "employeeId": "EMP-1002", "checkpointDays": 30, "submittedDate": "2026-07-10", "appliedToWork": "true", "applicationScore": 4, "weeklySavedMinutes": 60, "continuedLearning": "true", "unappliedReasons": ""},
        {"courseId": "CRS-004", "employeeId": "EMP-1003", "checkpointDays": 15, "submittedDate": "2026-09-01", "appliedToWork": "true", "applicationScore": 9, "weeklySavedMinutes": -20, "continuedLearning": "true", "unappliedReasons": ""},
    ]
    export_csv(SAMPLE_OUT / "13_dirty_v2_impact_test.csv", dirty_v2_rows)

    print(
        f"GENERATED: employees={len(employees)}, courses={len(courses)}, "
        f"enrollments={len(enrollments)}, surveys={len(surveys)}, "
        f"targets={len(dataset['competencyTargets'])}, assessments={len(dataset['competencyAssessments'])}, "
        f"practiceTasks={len(dataset['practiceTasks'])}, practiceSubs={len(dataset['practiceSubmissions'])}, "
        f"prePost={len(dataset['prePostAssessments'])}, followups={len(dataset['followupSurveys'])}"
    )


if __name__ == "__main__":
    main()
