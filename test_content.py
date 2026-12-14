"""Verifies the shipped exercise content against independent reference solutions, and that old databases upgrade without data loss."""
import json
import pathlib
import sqlite3

import pytest

from backend.app import create_app
from backend.sandbox import sql_runner
from backend.sandbox.docker_runner import DockerRunner
from backend.services.exercises_data import CHALLENGES, DATASETS, SQL_CHALLENGES

FAKE = str(pathlib.Path(__file__).parent / "fake_docker")


def _primes(n):
    return sum(all(k % d for d in range(2, int(k ** .5) + 1)) for k in range(2, n + 1))


def _two_sum(s):
    _, arr, t = s.split("\n")[:3]
    a, t = list(map(int, arr.split())), int(t)
    return next(f"{i} {j}" for i in range(len(a)) for j in range(i + 1, len(a)) if a[i] + a[j] == t)


def _bal(s):
    st, pair = [], {")": "(", "]": "[", "}": "{"}
    for ch in s.strip():
        if ch in "([{":
            st.append(ch)
        elif not st or st.pop() != pair[ch]:
            return "No"
    return "No" if st else "Yes"


def _fib(n):
    a, b = 0, 1
    for _ in range(n):
        a, b = b, a + b
    return a


def _lis(a):
    d = [1] * len(a)
    for i in range(len(a)):
        for j in range(i):
            if a[j] < a[i]:
                d[i] = max(d[i], d[j] + 1)
    return max(d)


def _coins(s):
    amt, _, coins = s.strip().split("\n")
    amt, coins = int(amt), list(map(int, coins.split()))
    dp = [0] + [10 ** 9] * amt
    for x in range(1, amt + 1):
        dp[x] = min([dp[x - c] + 1 for c in coins if c <= x] or [10 ** 9])
    return dp[amt] if dp[amt] < 10 ** 9 else -1


def _bs(s):
    _, arr, t = s.strip().split("\n")
    a = list(map(int, arr.split()))
    return a.index(int(t)) if int(t) in a else -1


def _uniq(s):
    seen, out = set(), []
    for x in s.strip().split("\n")[1].split():
        if x not in seen:
            seen.add(x), out.append(x)
    return " ".join(out)


def _fizz(n):
    return "\n".join("FizzBuzz" if i % 15 == 0 else "Fizz" if i % 3 == 0 else "Buzz" if i % 5 == 0 else str(i) for i in range(1, n + 1))


def _pal(s):
    t = "".join(s.strip().lower().split())
    return "Yes" if t == t[::-1] else "No"


REF = {
    "sum-two": lambda s: sum(map(int, s.split())), "even-or-odd": lambda s: "Even" if int(s) % 2 == 0 else "Odd",
    "reverse-string": lambda s: s.rstrip("\n")[::-1], "factorial": lambda s: __import__("math").factorial(int(s)),
    "fizzbuzz": lambda s: _fizz(int(s)), "palindrome-check": _pal,
    "count-vowels": lambda s: sum(c in "aeiouAEIOU" for c in s), "max-of-list": lambda s: max(map(int, s.split("\n")[1].split())),
    "count-primes": lambda s: _primes(int(s)), "two-sum": _two_sum, "balanced-brackets": _bal, "fibonacci": lambda s: _fib(int(s)),
    "reverse-array": lambda s: " ".join(s.strip().split("\n")[1].split()[::-1]),
    "count-occurrences": lambda s: s.strip().split("\n")[1].split().count(s.strip().split("\n")[2]),
    "binary-search": _bs, "unique-in-order": _uniq,
    "longest-increasing-subsequence": lambda s: _lis(list(map(int, s.strip().split("\n")[1].split()))), "coin-change": _coins,
}


def test_every_challenge_has_a_reference_and_expected_outputs_are_correct():
    assert {c["slug"] for c in CHALLENGES} == set(REF)
    for c in CHALLENGES:
        assert sum(1 for t in c["tests"] if t[2]) >= 2 and len(c["tests"]) >= 3, c["slug"]
        for stdin, expected, _ in c["tests"]:
            assert str(REF[c["slug"]](stdin)) == expected, (c["slug"], stdin)


def test_sql_expected_results_differ_between_visible_and_hidden_data():
    for c in SQL_CHALLENGES:
        a, b = (sql_runner.expected_for(ds, c["reference"]) for ds in DATASETS)
        assert a and b and a != b, c["slug"]


def test_hardcoded_sql_answer_fails_the_hidden_dataset():
    c = SQL_CHALLENGES[0]
    visible = sql_runner.expected_for(DATASETS[0], c["reference"])
    exp = [sql_runner.expected_for(ds, c["reference"]) for ds in DATASETS]
    cheat = "SELECT name FROM employees WHERE name IN (" + ",".join(f"'{r[0]}'" for r in visible) + ") ORDER BY name"
    res = sql_runner.judge(DATASETS, exp, True, cheat)
    assert res[0]["passed"] and not res[1]["passed"]
    assert all(r["passed"] for r in sql_runner.judge(DATASETS, exp, True, c["reference"]))


SOL = {  # the same three challenges solved in every language, run through the sandbox
    "sum-two": {
        "python": "a,b=map(int,input().split());print(a+b)",
        "java": "import java.util.*;public class Main{public static void main(String[] x){Scanner s=new Scanner(System.in);System.out.println(s.nextLong()+s.nextLong());}}",
        "cpp": "#include <iostream>\nint main(){long long a,b;std::cin>>a>>b;std::cout<<a+b<<std::endl;}",
        "c": '#include <stdio.h>\nint main(){long long a,b;scanf("%lld %lld",&a,&b);printf("%lld\\n",a+b);}'},
    "factorial": {
        "python": "import math;print(math.factorial(int(input())))",
        "java": "import java.util.*;public class Main{public static void main(String[] x){int n=new Scanner(System.in).nextInt();long f=1;for(int i=2;i<=n;i++)f*=i;System.out.println(f);}}",
        "cpp": "#include <iostream>\nint main(){int n;std::cin>>n;long long f=1;for(int i=2;i<=n;i++)f*=i;std::cout<<f;}",
        "c": '#include <stdio.h>\nint main(){int n;scanf("%d",&n);long long f=1;for(int i=2;i<=n;i++)f*=i;printf("%lld",f);}'},
}


@pytest.mark.parametrize("slug", SOL)
@pytest.mark.parametrize("lang", ["python", "java", "cpp", "c"])
def test_challenges_are_solvable_in_every_language(slug, lang):
    ch = next(c for c in CHALLENGES if c["slug"] == slug)
    r = DockerRunner(FAKE, time_limit=4).execute(lang, SOL[slug][lang], [t[0] for t in ch["tests"]])
    assert not r.compile_error and not r.infra_error
    assert [x.stdout.strip() for x in r.runs] == [t[1] for t in ch["tests"]]


def test_old_database_is_upgraded_without_losing_rows(tmp_path):
    db_file = tmp_path / "old.db"
    con = sqlite3.connect(db_file)
    con.executescript("""
      CREATE TABLE skills(id INTEGER PRIMARY KEY, name VARCHAR(80) NOT NULL UNIQUE, category VARCHAR(60) NOT NULL);
      CREATE TABLE skill_evidence(id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, skill_id INTEGER NOT NULL, source_type VARCHAR(20) NOT NULL,
        score FLOAT NOT NULL, description VARCHAR(255), verified BOOLEAN NOT NULL, created_at DATETIME NOT NULL);
      CREATE TABLE learning_tasks(id INTEGER PRIMARY KEY, roadmap_id INTEGER NOT NULL, skill_id INTEGER, title VARCHAR(200) NOT NULL,
        task_type VARCHAR(30) NOT NULL, due_date DATE, completed BOOLEAN NOT NULL, completed_at DATETIME);
      CREATE TABLE assessments(id INTEGER PRIMARY KEY, title VARCHAR(160) NOT NULL, skill_id INTEGER NOT NULL);
      CREATE TABLE assessment_questions(id INTEGER PRIMARY KEY, assessment_id INTEGER NOT NULL, prompt TEXT NOT NULL, options_json TEXT NOT NULL,
        correct_index INTEGER NOT NULL, difficulty INTEGER NOT NULL);
      INSERT INTO skills VALUES (1,'Java','Programming');
      INSERT INTO assessments VALUES (1,'Java old',1);
      INSERT INTO skill_evidence VALUES (1,7,1,'assessment',66.5,'Old evidence',0,'2026-01-01 10:00:00');
      INSERT INTO learning_tasks VALUES (1,1,1,'Old task','learn',NULL,1,NULL);
      INSERT INTO assessment_questions VALUES (1,1,'Old question?','["a","b"]',1,2);
    """)
    con.commit(); con.close()
    app = create_app({"SQLALCHEMY_DATABASE_URI": f"sqlite:///{db_file}", "SQLALCHEMY_ENGINE_OPTIONS": {}})
    con = sqlite3.connect(db_file)
    assert con.execute("SELECT score, description, manual, ref_type FROM skill_evidence WHERE id=1").fetchone() == (66.5, "Old evidence", 0, None)
    assert con.execute("SELECT title, est_minutes, week, completed FROM learning_tasks WHERE id=1").fetchone() == ("Old task", 30, 1, 1)
    assert con.execute("SELECT prompt, kind, qtype, topic FROM assessment_questions WHERE id=1").fetchone() == ("Old question?", "concept", "mcq", "General")
    assert con.execute("SELECT COUNT(*) FROM assessment_questions").fetchone()[0] > 100  # new content added alongside
    con.close()
    create_app({"SQLALCHEMY_DATABASE_URI": f"sqlite:///{db_file}", "SQLALCHEMY_ENGINE_OPTIONS": {}})  # second start is a no-op
    con = sqlite3.connect(db_file)
    assert con.execute("SELECT COUNT(*) FROM skill_evidence WHERE id=1").fetchone()[0] == 1
