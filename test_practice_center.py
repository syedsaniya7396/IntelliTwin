"""End-to-end workflow: Practice Lab -> Assessment Center -> evidence -> twin -> readiness, using the real sandbox protocol via the Docker test double."""
import json
import pathlib
from datetime import timedelta

import pytest

from backend import sandbox
from backend.app import create_app
from backend.extensions import db
from backend.models import AssessmentAttempt, AssessmentQuestion, SkillEvidence

FAKE = str(pathlib.Path(__file__).parent / "fake_docker")
PY = {"sum-two": "a,b=map(int,input().split());print(a+b)", "even-or-odd": "print('Even' if int(input())%2==0 else 'Odd')",
      "reverse-string": "print(input()[::-1])", "factorial": "import math;print(math.factorial(int(input())))"}


@pytest.fixture()
def app(monkeypatch):
    monkeypatch.setenv("DOCKER_BIN", FAKE)
    monkeypatch.setenv("RUN_TIME_LIMIT_S", "2")
    sandbox.reset_runner()
    yield create_app({"SQLALCHEMY_DATABASE_URI": "sqlite://", "TESTING": True, "SQLALCHEMY_ENGINE_OPTIONS": {}})
    sandbox.reset_runner()


@pytest.fixture()
def s(app):
    c = app.test_client()
    assert c.post("/api/auth/register", json={"name": "Test Student", "email": "s@example.com", "password": "Passw0rd1"}).status_code == 201
    cat = c.get("/api/catalog").get_json()
    sid = {x["name"]: x["id"] for x in cat["skills"]}
    r = c.post("/api/profile/onboarding", json={"education": "B.Tech", "institution": "X", "hours_per_week": 6, "career_goals": ["Data Analyst"],
                                               "skills": [{"skill_id": sid["Python"], "level": "Advanced"}]})
    assert r.status_code == 200
    c.sid, c.app = sid, app
    return c


def cid(c, slug):
    for cat in c.get("/api/practice/categories").get_json()["items"]:
        for it in c.get(f"/api/practice/categories/{cat['slug']}").get_json()["items"]:
            if it["type"] == "challenge" and c.get(f"/api/practice/challenges/{it['id']}").get_json()["title"] and _slug(c.app, it["id"]) == slug:
                return it["id"]


def _slug(app, i):
    from backend.models import CodingChallenge
    with app.app_context():
        return db.session.get(CodingChallenge, i).slug


def challenge_id(c, slug):
    from backend.models import CodingChallenge
    with c.app.app_context():
        return CodingChallenge.query.filter_by(slug=slug).first().id


def python_skill(c):
    return next(x for x in c.get("/api/twin").get_json()["skills"] if x["name"] == "Python")


def test_runner_status_and_categories(s):
    st = s.get("/api/practice/status").get_json()
    assert st["available"] and set(st["languages"]) == {"python", "java", "cpp", "c"}
    cats = s.get("/api/practice/categories").get_json()["items"]
    assert [c["name"] for c in cats][:3] == ["Python Programming", "Java Programming", "C Programming"] and len(cats) == 15
    assert all(c["total"] >= 12 for c in cats)
    py = s.get("/api/practice/categories/python").get_json()
    assert {i["difficulty"] for i in py["items"]} == {"Beginner", "Intermediate", "Advanced"} and {i["type"] for i in py["items"]} == {"challenge", "quiz"}


def test_practice_run_samples_submit_and_evidence_once(s):
    i = challenge_id(s, "sum-two")
    d = s.get(f"/api/practice/challenges/{i}?category=python").get_json()
    assert [l["key"] for l in d["languages"]] == ["python"] and len(d["samples"]) == 2 and d["hidden_count"] == 3
    run = s.post(f"/api/practice/challenges/{i}/run", json={"language": "python", "code": PY["sum-two"], "stdin": "20 22\n"}).get_json()
    assert run["status"] == "ok" and run["stdout"].strip() == "42"
    smp = s.post(f"/api/practice/challenges/{i}/samples", json={"language": "python", "code": PY["sum-two"]}).get_json()
    assert smp["total"] == 2 and smp["passed"] == 2
    bad = s.post(f"/api/practice/challenges/{i}/submit", json={"language": "python", "code": "print(0)"}).get_json()
    assert bad["status"] == "wrong_answer" and bad["evidence"] is None and bad["total"] == 5
    hidden = [c for c in bad["cases"] if not c["sample"]]
    assert hidden and all("expected" not in c and "input" not in c for c in hidden)  # hidden tests never leak
    before = len(python_skill(s)["evidence"])
    ok = s.post(f"/api/practice/challenges/{i}/submit", json={"language": "python", "code": PY["sum-two"]}).get_json()
    assert ok["status"] == "accepted" and ok["passed"] == 5 and ok["evidence"]["added"]
    again = s.post(f"/api/practice/challenges/{i}/submit", json={"language": "python", "code": PY["sum-two"]}).get_json()
    assert again["evidence"]["added"] is False
    assert len(python_skill(s)["evidence"]) == before + 1  # no duplicate evidence
    assert s.get(f"/api/practice/challenges/{i}").get_json()["progress"]["solved"]
    assert len(s.get(f"/api/practice/challenges/{i}/submissions").get_json()["items"]) == 3


def test_practice_error_statuses(s):
    i = challenge_id(s, "sum-two")
    P = f"/api/practice/challenges/{i}/submit"
    assert s.post(P, json={"language": "java", "code": "class Main {"}).get_json()["status"] == "compile_error"
    assert s.post(P, json={"language": "python", "code": "raise RuntimeError('x')"}).get_json()["status"] == "runtime_error"
    assert s.post(P, json={"language": "python", "code": "while True: pass"}).get_json()["status"] == "time_limit"
    assert s.post(P, json={"language": "ruby", "code": "x"}).status_code == 400
    assert s.post(P, json={"language": "python", "code": "  "}).status_code == 400
    assert s.get("/api/practice/challenges/99999").status_code == 404


def test_practice_sql_and_quiz(s):
    sql = challenge_id(s, "sql-it-team")
    d = s.get(f"/api/practice/challenges/{sql}").get_json()
    assert d["kind"] == "sql" and d["tables"][0]["name"] == "employees" and d["hidden_count"] == 1
    P = f"/api/practice/challenges/{sql}/submit"
    ok = s.post(P, json={"code": "SELECT name FROM employees WHERE dept='IT' ORDER BY name"}).get_json()
    assert ok["status"] == "accepted" and ok["evidence"]["skill"] == "SQL"
    assert s.post(P, json={"code": "SELECT name FROM employees WHERE name IN ('Asha','Meena','Pooja','Ravi') ORDER BY name"}).get_json()["status"] == "wrong_answer"
    assert s.post(P, json={"code": "DROP TABLE employees"}).get_json()["status"] == "sql_error"
    q = next(i for i in s.get("/api/practice/categories/dbms").get_json()["items"] if i["type"] == "quiz")
    qd = s.get(f"/api/practice/questions/{q['id']}").get_json()
    with s.app.app_context():
        row = db.session.get(AssessmentQuestion, q["id"])
        right = row.correct_index
    wrong = s.post(f"/api/practice/questions/{q['id']}/check", json={"answer": (right + 1) % len(qd["options"])}).get_json()
    assert wrong["correct"] is False and wrong["explanation"]
    assert s.post(f"/api/practice/questions/{q['id']}/check", json={"answer": right}).get_json()["correct"] is True


def start(c, skill="Python", difficulty="Beginner"):
    return c.post("/api/ac/start", json={"skill_id": c.sid[skill], "difficulty": difficulty}).get_json()


def answer_all(c, att, correct=True, code=True):
    """Save an answer for every item. Correct answers are read from the database, never guessed."""
    with c.app.app_context():
        row = db.session.get(AssessmentAttempt, att["id"])
        order = {i: it.get("order") for i, it in enumerate(json.loads(row.items_json)["items"])}
        for item in att["items"]:
            if item["type"] == "quiz":
                q = db.session.get(AssessmentQuestion, json.loads(row.items_json)["items"][item["index"]]["id"])
                if q.qtype == "mcq":
                    pos = order[item["index"]].index(q.correct_index)
                    ans = pos if correct else (pos + 1) % len(item["options"])
                else:
                    ans = json.loads(q.options_json)[0] if correct else "nope"
                assert c.post(f"/api/ac/attempts/{att['id']}/save", json={"index": item["index"], "answer": ans}).status_code == 200
            elif code:
                from backend.models import CodingChallenge
                slug = db.session.get(CodingChallenge, json.loads(row.items_json)["items"][item["index"]]["id"]).slug
                src = PY[slug] if correct else "print('wrong')"
                assert c.post(f"/api/ac/attempts/{att['id']}/save", json={"index": item["index"], "answer": {"language": "python", "code": src}}).status_code == 200


def test_full_workflow_assessment_to_evidence_to_readiness(s):
    assert python_skill(s)["demonstrated"] == "Not demonstrated"
    base = s.get("/api/dashboard").get_json()
    assert base["stats"]["assessments"] == 0 and base["stats"]["avg_assessment"] is None
    att = start(s)
    kinds = [i["type"] for i in att["items"]]
    assert kinds.count("quiz") == 4 and kinds.count("code") == 2 and att["remaining_s"] > 600
    assert all("correct" not in json.dumps(i) for i in att["items"])  # answers never sent to the browser
    assert [i for i in att["items"] if i["type"] == "code"][0]["languages"][0]["key"] == "python"
    answer_all(s, att, correct=True)
    rep = s.post(f"/api/ac/attempts/{att['id']}/submit").get_json()
    assert rep["pct"] == 100 and rep["evidence_score"] == 44.0 and rep["level"] == "Beginner"  # a perfect Beginner exam shows solid Beginner skill
    assert rep["summary"] == {"questions": 6, "correct": 6, "partial": 0, "wrong": 0, "unanswered": 0}
    assert all(i["explanation"] for i in rep["items"] if i["type"] == "quiz") and rep["twin_skill"]["confidence"] > 0
    assert rep["readiness"]["career"] == "Data Analyst" and rep["readiness"]["after"] > rep["readiness"]["before"]
    # idempotent: submitting twice creates neither a second result nor second evidence
    assert s.post(f"/api/ac/attempts/{att['id']}/submit").get_json()["id"] == rep["id"]
    with s.app.app_context():
        assert SkillEvidence.query.filter_by(ref_type="attempt", ref_id=att["id"]).count() == 1
    # everything persists: a brand new client session (a "refresh") sees the same state
    fresh = s.application.test_client()
    fresh.post("/api/auth/login", json={"email": "s@example.com", "password": "Passw0rd1"})
    py = python_skill(fresh)
    assert py["demonstrated"] == "Beginner" and py["status"] != "Self-reported" and py["confidence"] > 0
    dash = fresh.get("/api/dashboard").get_json()
    assert dash["stats"]["assessments"] == 1 and dash["stats"]["avg_assessment"] == 100 and dash["stats"]["recent_assessments"][0]["skill"] == "Python"
    assert dash["primary"]["readiness"] == rep["readiness"]["after"]
    hist = fresh.get("/api/ac/attempts").get_json()["items"]
    assert hist[0]["status"] == "submitted" and hist[0]["pct"] == 100
    assert fresh.get(f"/api/ac/attempts/{att['id']}").get_json()["state"] == "report"


def test_score_reflects_actual_answers(s):
    att = start(s)
    answer_all(s, att, correct=False)
    rep = s.post(f"/api/ac/attempts/{att['id']}/submit").get_json()
    assert rep["pct"] == 0 and rep["evidence_score"] == 0 and rep["summary"]["wrong"] == 6
    assert any(i["type"] == "code" and i["status"] == "wrong_answer" for i in rep["items"])
    att2 = start(s)
    rep2 = s.post(f"/api/ac/attempts/{att2['id']}/submit").get_json()  # nothing answered
    assert rep2["pct"] == 0 and rep2["summary"]["unanswered"] == 6
    att3 = start(s)
    answer_all(s, att3, correct=True, code=False)  # quiz right, code skipped
    rep3 = s.post(f"/api/ac/attempts/{att3['id']}/submit").get_json()
    assert rep3["pct"] == round(100 * 4 / 10, 1)  # 4 quiz points of 10 available


def test_timer_is_enforced_by_the_server(s):
    att = start(s)
    answer_all(s, att, correct=True, code=False)
    with s.app.app_context():
        row = db.session.get(AssessmentAttempt, att["id"])
        row.deadline = row.deadline - timedelta(seconds=att["duration_s"] + 60)
        db.session.commit()
    late = s.post(f"/api/ac/attempts/{att['id']}/save", json={"index": 0, "answer": 0})
    assert late.status_code == 400 and "Time is up" in late.get_json()["error"]
    rep = s.get(f"/api/ac/attempts/{att['id']}").get_json()  # opening an expired attempt auto-submits the saved answers
    assert rep["state"] == "report" and rep["auto_submitted"] and rep["summary"]["correct"] == 4
    assert s.get("/api/ac/attempts").get_json()["items"][0]["status"] == "expired"


def test_one_active_attempt_and_resume(s):
    a = start(s)
    assert start(s)["id"] == a["id"]
    r = s.post("/api/ac/start", json={"skill_id": s.sid["Java"], "difficulty": "Beginner"})
    assert r.status_code == 400 and "in progress" in r.get_json()["error"]
    assert s.post("/api/ac/start", json={"skill_id": s.sid["Git"], "difficulty": "Beginner"}).status_code == 400
    assert s.post("/api/ac/start", json={"skill_id": s.sid["Python"], "difficulty": "Expert"}).status_code == 400


def test_quiz_only_skill_and_sql_assessment(s):
    sub = s.post(f"/api/ac/attempts/{start(s, 'HTML', 'Intermediate')['id']}/submit").get_json()
    assert sub["summary"]["questions"] == 4 and sub["evidence_score"] == 0 and sub["pct"] == 0
    sq = start(s, "SQL", "Beginner")
    assert [i["type"] for i in sq["items"]].count("code") == 2 and sq["items"][-1]["kind"] == "sql"
    run = s.post(f"/api/ac/attempts/{sq['id']}/run", json={"index": 4, "code": "SELECT name FROM employees WHERE dept='IT' ORDER BY name"}).get_json()
    assert run["status"] == "ok" and run["rows"]


def test_assessment_without_code_execution_degrades_gracefully(app, monkeypatch):
    monkeypatch.setenv("DOCKER_BIN", "no-such-docker"); sandbox.reset_runner()
    c = app.test_client()
    c.post("/api/auth/register", json={"name": "No Docker", "email": "n@example.com", "password": "Passw0rd1"})
    sid = {x["name"]: x["id"] for x in c.get("/api/catalog").get_json()["skills"]}
    st = c.get("/api/practice/status").get_json()
    assert st["available"] is False and "Docker" in st["message"]
    i = challenge_id(c if hasattr(c, "app") else type("X", (), {"app": app})(), "sum-two")
    r = c.post(f"/api/practice/challenges/{i}/run", json={"language": "python", "code": "print(1)", "stdin": ""})
    assert r.get_json()["status"] == "error" and "Docker" in r.get_json()["stderr"]
    assert c.post(f"/api/practice/challenges/{i}/submit", json={"language": "python", "code": "print(1)"}).status_code == 503
    att = c.post("/api/ac/start", json={"skill_id": sid["Python"], "difficulty": "Beginner"}).get_json()
    assert all(x["type"] == "quiz" for x in att["items"]) and "not available" in att["note"]


def test_manual_evidence_rules(s):
    P = "/api/evidence/manual"
    body = {"skill_id": s.sid["Java"], "type": "project", "level": "Intermediate", "description": "Built a bank app with Java and JDBC"}
    assert s.post(P, json={**body, "type": "assessment"}).status_code == 400
    assert s.post(P, json={**body, "description": "short"}).status_code == 400
    assert s.post(P, json=body).status_code == 201
    assert s.post(P, json=body).status_code == 400  # duplicate refused
    items = s.get("/api/evidence?type=project").get_json()["items"]
    assert items[0]["manual"] and not items[0]["verified"] and items[0]["score"] <= 70
    assert s.delete(f"/api/evidence/{items[0]['id']}").status_code == 200
    att = start(s); answer_all(s, att); s.post(f"/api/ac/attempts/{att['id']}/submit")
    sys_ev = next(e for e in s.get("/api/evidence?type=assessment").get_json()["items"])
    assert s.delete(f"/api/evidence/{sys_ev['id']}").status_code == 400  # system evidence is a permanent record


def test_recommendations_follow_performance(s):
    r = s.get("/api/recommendations").get_json()
    assert r["has_data"] is False and r["notice"] and r["exercises"]
    att = start(s); answer_all(s, att, correct=False); s.post(f"/api/ac/attempts/{att['id']}/submit")
    r = s.get("/api/recommendations").get_json()
    assert r["has_data"] and r["next_skill"]["name"] == "Python" and "0%" in r["next_skill"]["reason"] and r["exercise_level"] == "Beginner"
    assert r["topics"] and r["activities"] and all(e["difficulty"] == "Beginner" for e in r["exercises"])


def test_reports(s):
    att = start(s); answer_all(s, att); s.post(f"/api/ac/attempts/{att['id']}/submit")
    i = challenge_id(s, "sum-two")
    s.post(f"/api/practice/challenges/{i}/submit", json={"language": "python", "code": PY["sum-two"]})
    r = s.get("/api/reports").get_json()
    assert r["trend"][0]["pct"] == 100 and r["skills"][0]["skill"] == "Python" and r["practice"]["accepted"] == 1 and r["practice"]["challenges_solved"] == {"Beginner": 1}
