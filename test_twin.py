import pytest

from backend.app import create_app


@pytest.fixture()
def client():
    app = create_app({"SQLALCHEMY_DATABASE_URI": "sqlite://", "TESTING": True, "SQLALCHEMY_ENGINE_OPTIONS": {}})
    return app.test_client()


def reg(c, email="t@example.com"):
    return c.post("/api/auth/register", json={"name": "Test User", "email": email, "password": "Passw0rd1"})


def skill_id(c, name):
    return next(s["id"] for s in c.get("/api/catalog").get_json()["skills"] if s["name"] == name)


def test_register_validation_and_duplicate(client):
    assert client.post("/api/auth/register", json={"name": "A", "email": "bad", "password": "x"}).status_code == 400
    assert reg(client).status_code == 201
    assert reg(client).status_code == 409


def test_login_wrong_password(client):
    reg(client)
    client.post("/api/auth/logout")
    assert client.post("/api/auth/login", json={"email": "t@example.com", "password": "nope1234"}).status_code == 401


def test_api_requires_login(client):
    assert client.get("/api/dashboard").status_code == 401


def test_claim_without_evidence_is_self_reported(client):
    reg(client)
    client.post("/api/twin/skills", json={"skill_id": skill_id(client, "Java"), "level": "Advanced"})
    java = client.get("/api/twin").get_json()["skills"][0]
    assert java["status"] == "Self-reported" and java["demonstrated"] == "Not demonstrated"


def test_evidence_updates_twin_and_flags_claim_gap(client):
    reg(client)
    jid = skill_id(client, "Java")
    client.post("/api/twin/skills", json={"skill_id": jid, "level": "Advanced"})
    r = client.post("/api/twin/evidence", json={"skill_id": jid, "source_type": "project", "score": 60, "description": "test"})
    s = r.get_json()["skill"]
    assert r.status_code == 201 and s["demonstrated"] == "Intermediate"
    assert "stronger evidence of advanced" in s["message"]
    assert client.get("/api/notifications").get_json()["unread"] >= 1


def test_certificate_is_never_verified(client):
    reg(client)
    jid = skill_id(client, "Python")
    r = client.post("/api/twin/evidence", json={"skill_id": jid, "source_type": "certificate", "score": 90, "verified": True})
    s = r.get_json()["skill"]
    assert s["evidence"][0]["verified"] is False and "unverified" in s["status"]


def test_manual_assessment_evidence_is_rejected(client):
    reg(client)
    r = client.post("/api/twin/evidence", json={"skill_id": skill_id(client, "Java"), "source_type": "assessment", "score": 99})
    assert r.status_code == 400 and "automatically" in r.get_json()["error"]


def test_evidence_validation(client):
    reg(client)
    jid = skill_id(client, "Java")
    assert client.post("/api/twin/evidence", json={"skill_id": jid, "source_type": "assessment", "score": 140}).status_code == 400


def test_demo_dashboard_and_readiness_moves(client):
    client.post("/api/auth/login", json={"email": "alex@demo.intellitwin.app", "password": "Demo@1234"})
    d = client.get("/api/dashboard").get_json()
    assert d["user"]["is_demo"] and d["primary"]["career"] == "Software Developer"
    before = d["primary"]["readiness"]
    client.post("/api/twin/evidence", json={"skill_id": skill_id(client, "Data Structures"), "source_type": "project", "score": 80})
    assert client.get("/api/dashboard").get_json()["primary"]["readiness"] > before
