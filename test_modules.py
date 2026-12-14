import io
import json

import pytest

from backend.app import create_app
from backend.extensions import db
from backend.models import AssessmentQuestion, KnowledgeRetention, SkillEvidence


@pytest.fixture()
def app():
    return create_app({"SQLALCHEMY_DATABASE_URI": "sqlite://", "TESTING": True, "SQLALCHEMY_ENGINE_OPTIONS": {}})


@pytest.fixture()
def c(app):
    cl = app.test_client()
    cl.post("/api/auth/login", json={"email": "alex@demo.intellitwin.app", "password": "Demo@1234"})
    return cl


def sid(c, name):
    return next(s["id"] for s in c.get("/api/catalog").get_json()["skills"] if s["name"] == name)


def cid(c, name):
    return next(x["id"] for x in c.get("/api/careers").get_json()["items"] if x["name"] == name)


def take(c, app, skill, correct=True):
    """Run a full adaptive test; answer every question right (or wrong). Returns (result, difficulties seen)."""
    s = c.post("/api/assessments/start", json={"skill_id": sid(c, skill)}).get_json()
    seen, q = [], s["question"]
    while True:
        seen.append(q["difficulty"])
        with app.app_context():
            row = db.session.get(AssessmentQuestion, q["id"])
            opts = json.loads(row.options_json)
            right = row.correct_index if row.qtype == "mcq" else opts[0]
            wrong = (row.correct_index + 1) % 4 if row.qtype == "mcq" else "zzz"
        r = c.post("/api/assessments/answer", json={"session_id": s["session_id"], "answer": right if correct else wrong}).get_json()
        if "result" in r:
            return r["result"], seen
        q = r["question"]


def test_adaptive_difficulty_rises_and_falls(c, app):
    _, up = take(c, app, "Python", True)
    _, down = take(c, app, "Python", False)
    assert up[:3] == ["Medium", "Hard", "Hard"] and down[:3] == ["Medium", "Easy", "Easy"]


def test_assessment_updates_twin_retention_and_readiness(c, app):
    before = c.get("/api/dashboard").get_json()["primary"]["readiness"]
    res, _ = take(c, app, "Data Structures", True)
    assert res["score"] >= 90 and res["level"] == "Advanced"
    assert {t["topic"] for t in res["topics"]}
    skill = next(s for s in c.get("/api/twin").get_json()["skills"] if s["name"] == "Data Structures")
    assert skill["demonstrated"] == "Advanced" and skill["status"] == "Evidence-supported" or skill["status"] == "Partially supported"
    assert c.get("/api/dashboard").get_json()["primary"]["readiness"] > before
    with app.app_context():
        assert KnowledgeRetention.query.filter_by(skill_id=sid(c, "Data Structures")).count() >= 1


def test_wrong_answers_score_low_and_text_question_normalised(c, app):
    res, _ = take(c, app, "SQL", False)
    assert res["score"] == 0 and all(not r["correct"] for r in res["review"])


def test_cannot_answer_other_users_session(c, app):
    s = c.post("/api/assessments/start", json={"skill_id": sid(c, "Java")}).get_json()
    other = app.test_client()
    other.post("/api/auth/register", json={"name": "Other", "email": "o@example.com", "password": "Passw0rd1"})
    assert other.post("/api/assessments/answer", json={"session_id": s["session_id"], "answer": 0}).status_code == 400
    assert c.post("/api/assessments/answer", json={"session_id": s["session_id"]}).status_code == 400  # no answer


def test_no_assessment_for_unbanked_skill(c):
    assert c.post("/api/assessments/start", json={"skill_id": sid(c, "Git")}).status_code == 400


def test_retention_weak_topics_and_revision(c, app):
    r = c.get("/api/retention").get_json()
    weak = {t["topic"] for t in r["topics"] if t["status"] == "Weak"}
    assert {"JDBC", "Collections"} <= weak and sid(c, "Java") in r["revise"]
    s = c.post("/api/assessments/start", json={"skill_id": sid(c, "Java"), "mode": "revision"}).get_json()
    assert s["question"]["total"] == 4


def test_freshness_flags_stale_certificate_skill(c):
    items = {i["skill"]: i for i in c.get("/api/freshness").get_json()["items"]}
    assert items["CSS"]["freshness"] == "Needs reassessment" and items["Java"]["freshness"] == "Fresh"
    n = items["CSS"]["last_practice_days"]
    assert c.post("/api/practice", json={"skill_id": sid(c, "CSS"), "minutes": 40}).status_code == 200
    assert {i["skill"]: i for i in c.get("/api/freshness").get_json()["items"]}["CSS"]["freshness"] == "Fresh"
    assert c.post("/api/practice", json={"skill_id": sid(c, "CSS"), "minutes": 1}).status_code == 400


def test_project_analysis_confirm_scoring_and_delete(c):
    r = c.post("/api/projects", data={"title": "Hospital System", "description": "Java desktop app with OOP classes, a MySQL database and SQL queries with joins.",
                                      "technologies": "Java, MySQL", "github_url": "https://github.com/alex/hospital"})
    p = r.get_json()["project"]
    names = {s["name"] for s in p["skills"]}
    assert {"Java", "SQL", "OOP"} <= names and r.status_code == 201
    before = len(c.get("/api/twin").get_json()["skills"])
    ids = [s["skill_id"] for s in p["skills"]]
    assert c.post(f"/api/projects/{p['id']}/skills", json={"skill_ids": ids}).status_code == 200
    java = next(s for s in c.get("/api/twin").get_json()["skills"] if s["name"] == "Java")
    assert any(e["type"] == "project" and e["score"] <= 80 for e in java["evidence"])
    c.post(f"/api/projects/{p['id']}/skills", json={"skill_ids": ids})  # re-confirm must not duplicate
    assert sum(1 for e in next(s for s in c.get("/api/twin").get_json()["skills"] if s["name"] == "Java")["evidence"] if "Hospital" in (e["description"] or "")) == 1
    assert c.delete(f"/api/projects/{p['id']}").status_code == 200


def test_project_validation(c):
    bad = {"title": "Proj", "description": "A long enough project description here."}
    assert c.post("/api/projects", data={**bad, "github_url": "http://evil.com/x"}).status_code == 400
    assert c.post("/api/projects", data={"title": "x", "description": "short"}).status_code == 400
    r = c.post("/api/projects", data={**bad, "doc": (io.BytesIO(b"MZ"), "run.exe")}, content_type="multipart/form-data")
    assert r.status_code == 400
    ok = c.post("/api/projects", data={**bad, "doc": (io.BytesIO(b"Uses Python and Flask REST API endpoints."), "notes.md")}, content_type="multipart/form-data")
    assert ok.status_code == 201 and "REST APIs" in {s["name"] for s in ok.get_json()["project"]["skills"]}


def test_certificate_stays_unverified_and_proof_verdicts(c):
    assert c.post("/api/certificates", json={"title": "Python Pro", "skill_id": sid(c, "Python"), "issuer": "X"}).status_code == 201
    assert c.get("/api/certificates").get_json()["items"][-1]["status"] == "unverified"
    proof = {s["name"]: s for s in c.get("/api/proof").get_json()["skills"]}
    assert proof["Java"]["verdict"] == "Over-claimed" and proof["Database Design"]["verdict"] == "Not claimed"


def test_gap_compare_impact(c):
    g = c.get("/api/gap?career_id=%d" % cid(c, "Software Developer")).get_json()
    assert g["readiness"] < 100 and g["recommendations"] and g["hours"] > 0
    ids = ",".join(str(cid(c, n)) for n in ("Software Developer", "Data Analyst", "AI/ML Engineer"))
    cmp_ = c.get(f"/api/careers/compare?ids={ids}").get_json()
    assert len(cmp_["careers"]) == 3 and "estimates" in cmp_["assumptions"] and cmp_["alternatives"] is not None
    imp = c.post("/api/careers/impact", json={"from_id": cid(c, "Software Developer"), "to_id": cid(c, "Data Analyst")}).get_json()
    assert imp["explanation"] and "Data Analyst" in imp["explanation"]
    assert c.post("/api/careers/impact", json={"from_id": 1, "to_id": 1}).status_code == 400
    assert c.get("/api/careers/compare?ids=1").status_code == 400


def test_roadmap_generate_complete_and_assessment_autocomplete(c, app):
    rm = c.post("/api/roadmap/generate", json={"career_id": cid(c, "Software Developer"), "hours_per_week": 6}).get_json()["roadmap"]
    assert rm["total"] > 3 and rm["progress"] == 0 and 1 <= len(rm["weeks"]) <= 4
    t = rm["weeks"][0]["tasks"][0]
    after = c.post(f"/api/roadmap/tasks/{t['id']}/complete").get_json()["roadmap"]
    assert after["completed"] == 1
    assess = next((t for w in rm["weeks"] for t in w["tasks"] if t["type"] == "assess"), None)
    if assess:
        sk = next(s for s in c.get("/api/catalog").get_json()["skills"] if s["id"] == assess["skill_id"])["name"]
        take(c, app, sk, True)
        done = {t["id"]: t["completed"] for w in c.get("/api/roadmap").get_json()["roadmap"]["weeks"] for t in w["tasks"]}
        assert done[assess["id"]]
    assert c.post("/api/roadmap/generate", json={"career_id": 1, "hours_per_week": 0}).status_code == 400


def test_mentor_demo_answers_and_history(c):
    for q in ("Which career suits my current skills?", "Which skill should I learn next?", "Why is my skill confidence low?",
              "What projects should I build?", "How can I improve my career readiness?"):
        r = c.post("/api/mentor", json={"message": q}).get_json()
        assert r["mode"] == "demo" and len(r["reply"]) > 30
    assert len(c.get("/api/mentor").get_json()["items"]) == 10
    assert c.post("/api/mentor", json={"message": " "}).status_code == 400


def test_analytics_and_predictor(c):
    a = c.get("/api/analytics").get_json()
    assert a["tiles"]["projects"] == 2 and len(a["activity"]) == 8 and a["readiness"]
    p = c.get("/api/analytics/predict?career_id=%d" % cid(c, "Data Analyst")).get_json()
    weeks = [s["weeks"] for s in p["schedules"]]
    assert weeks == sorted(weeks, reverse=True) and p["assumptions"]


def test_passport_pdf_share_and_separation(c, app):
    d = c.get("/api/passport").get_json()
    assert {s["name"] for s in d["passport"]["supported"]} >= {"Java", "SQL"}
    assert "CSS" in {s["name"] for s in d["passport"]["supported"]} or "CSS" in {s["name"] for s in d["passport"]["self_reported"]}
    pdf = c.get("/api/passport/pdf")
    assert pdf.data[:4] == b"%PDF" and pdf.mimetype == "application/pdf"
    tok = c.post("/api/passport/share", json={"enabled": True}).get_json()["token"]
    anon = app.test_client()
    assert anon.get(f"/api/public/passport/{tok}").status_code == 200
    c.post("/api/passport/share", json={"enabled": False})
    assert anon.get(f"/api/public/passport/{tok}").status_code == 404


def test_deps_graph_and_next(c):
    g = c.get("/api/deps?chain=Java path").get_json()
    nodes = {n["name"]: n for n in g["nodes"]}
    assert nodes["Java Basics"]["status"] == "Completed" and nodes["Spring Boot"]["status"] == "Not assessed"
    assert g["next"] in nodes and nodes[g["next"]]["missing_prereqs"] == []
    assert c.get("/api/deps?chain=nope").status_code == 400


def test_teams_and_estimator_and_settings(c):
    t = c.get("/api/teams").get_json()
    assert t["matches"] and all("email" not in m for m in t["matches"])
    e = c.post("/api/projects/estimate", json={"description": "Machine learning classifier with Python and a dashboard", "technologies": "Python"}).get_json()
    assert e["hours"] > 0 and "Machine Learning" in e["missing"]
    s = c.get("/api/settings").get_json()
    s.update(name="Alex Z", discoverable=False)
    assert c.put("/api/settings", json=s).status_code == 200
    assert c.post("/api/settings/password", json={"current": "wrong", "new": "Newpass123"}).status_code == 400
    assert c.post("/api/settings/password", json={"current": "Demo@1234", "new": "Newpass123"}).status_code == 200
