"""Lightweight, idempotent, additive migrations (SQLite and MySQL).

`db.create_all()` creates missing *tables*; this module adds missing *columns* and indexes to tables that already exist,
so databases created by earlier IntelliTwin versions keep every row. Nothing is ever dropped or rewritten.
"""
from sqlalchemy import inspect, text

# (table, column, DDL type). NOT NULL columns carry a DEFAULT so existing rows stay valid.
COLUMNS = [
    ("student_profiles", "discoverable", "BOOLEAN NOT NULL DEFAULT 0"),
    ("student_profiles", "share_token", "VARCHAR(64)"),
    ("assessment_questions", "qtype", "VARCHAR(10) NOT NULL DEFAULT 'mcq'"),
    ("assessment_questions", "topic", "VARCHAR(80) NOT NULL DEFAULT 'General'"),
    ("assessment_questions", "explanation", "VARCHAR(400)"),
    ("assessment_questions", "kind", "VARCHAR(12) NOT NULL DEFAULT 'concept'"),
    ("projects", "doc_text", "TEXT"),
    ("learning_tasks", "est_minutes", "INTEGER NOT NULL DEFAULT 30"),
    ("learning_tasks", "week", "INTEGER NOT NULL DEFAULT 1"),
    ("skill_evidence", "ref_type", "VARCHAR(20)"),
    ("skill_evidence", "ref_id", "INTEGER"),
    ("skill_evidence", "difficulty", "VARCHAR(12)"),
    ("skill_evidence", "raw_percent", "FLOAT"),
    ("skill_evidence", "manual", "BOOLEAN NOT NULL DEFAULT 0"),
]
INDEXES = [("skill_evidence", "uq_evidence_ref", ["user_id", "skill_id", "ref_type", "ref_id"], True)]


def run_migrations(engine):
    """Returns the list of changes applied (empty when the schema is already current)."""
    applied = []
    insp = inspect(engine)
    tables = set(insp.get_table_names())
    with engine.begin() as conn:
        for table, col, ddl in COLUMNS:
            if table in tables and col not in {c["name"] for c in insp.get_columns(table)}:
                conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {col} {ddl}"))
                applied.append(f"{table}.{col}")
        for table, name, cols, unique in INDEXES:
            if table not in tables:
                continue
            existing = {i["name"] for i in insp.get_indexes(table)} | {u["name"] for u in insp.get_unique_constraints(table)}
            if name not in existing:
                conn.execute(text(f"CREATE {'UNIQUE ' if unique else ''}INDEX {name} ON {table} ({', '.join(cols)})"))
                applied.append(f"index {name}")
    return applied
