import os
import pathlib

import pytest

from backend import sandbox
from backend.sandbox.docker_runner import DockerRunner
from backend.sandbox import sql_runner

FAKE = str(pathlib.Path(__file__).parent / "fake_docker")


@pytest.fixture()
def runner():
    return DockerRunner(FAKE, time_limit=2)


def test_security_flags_present(runner):
    cmd = runner.build_command("java", "n")
    flat = " ".join(cmd)
    for flag in ("--network none", "--read-only", "--cap-drop ALL", "no-new-privileges", "--pids-limit", "--memory 512m", "-u 65534:65534", "--rm"):
        assert flag in flat, flag
    assert "-v" not in cmd and "--privileged" not in cmd  # no host mounts, no privileges


def test_python_run_and_wrong_exit(runner):
    r = runner.execute("python", "n=int(input())\nprint(n*2)", ["4\n", "10\n"])
    assert [x.stdout.strip() for x in r.runs] == ["8", "20"] and all(x.status == "ok" for x in r.runs) and not r.compile_error
    r = runner.execute("python", "raise ValueError('boom')", [""])
    assert r.runs[0].status == "runtime_error" and "ValueError" in r.runs[0].stderr


def test_python_time_limit(runner):
    r = runner.execute("python", "while True: pass", [""])
    assert r.runs[0].status == "time_limit" and r.runs[0].time_ms >= 1800


def test_java_compile_error_and_success(runner):
    bad = runner.execute("java", "public class Main { void x( }", [""])
    assert bad.compile_error and "error" in bad.compile_error.lower()
    ok = runner.execute("java", 'import java.util.*;public class Main{public static void main(String[] a){Scanner s=new Scanner(System.in);System.out.println(s.nextInt()+s.nextInt());}}', ["3 4\n", "-1 1\n"])
    assert [x.stdout.strip() for x in ok.runs] == ["7", "0"]


def test_cpp_and_c(runner):
    cpp = runner.execute("cpp", '#include <iostream>\nint main(){int a,b;std::cin>>a>>b;std::cout<<a*b;}', ["6 7\n"])
    assert cpp.runs[0].stdout == "42"
    c = runner.execute("c", '#include <stdio.h>\nint main(){int a;scanf("%d",&a);printf("%d",a+1);return 0;}', ["9\n"])
    assert c.runs[0].stdout == "10"
    assert runner.execute("cpp", "int main( {", [""]).compile_error


def test_empty_input_and_unicode(runner):
    r = runner.execute("python", "print('héllo')", [""])
    assert r.runs[0].stdout.strip() == "héllo"


def test_limits_and_unsupported(runner):
    assert runner.execute("ruby", "x", [""]).infra_error
    assert "under" in runner.execute("python", "x" * 40000, [""]).infra_error


def test_unavailable_docker_reports_clearly():
    r = DockerRunner("definitely-not-docker")
    st = r.status(force=True)
    assert st["available"] is False and "Docker" in st["message"]
    assert r.execute("python", "print(1)", [""]).infra_error


def test_rate_limit_and_disabled_runner(monkeypatch):
    monkeypatch.setattr(sandbox, "RATE", 3)
    assert [sandbox.rate_ok(999) for _ in range(4)] == [True, True, True, False]
    monkeypatch.setenv("RUNNER", "disabled"); sandbox.reset_runner()
    assert sandbox.get_runner().status()["available"] is False
    monkeypatch.delenv("RUNNER"); sandbox.reset_runner()


SETUP = "CREATE TABLE t(a INT, b TEXT); INSERT INTO t VALUES (1,'x'),(2,'y'),(3,'z');"


def test_sql_select_ok_and_ordering():
    cols, rows = sql_runner.query(SETUP, "SELECT a FROM t ORDER BY a DESC;")
    assert cols == ["a"] and rows == [[3], [2], [1]]
    assert sql_runner.same([[2], [1], [3]], [[1], [2], [3]], ordered=False) and not sql_runner.same([[2], [1], [3]], [[1], [2], [3]], ordered=True)


@pytest.mark.parametrize("bad", ["DROP TABLE t", "DELETE FROM t", "INSERT INTO t VALUES (9,'q')", "PRAGMA table_info(t)", "ATTACH DATABASE 'x.db' AS x",
                                 "SELECT 1; DROP TABLE t", "CREATE TABLE z(a)", "UPDATE t SET a = 5"])
def test_sql_blocks_everything_but_select(bad):
    with pytest.raises(sql_runner.SqlError):
        sql_runner.query(SETUP, bad)


def test_sql_infinite_recursion_is_stopped():
    with pytest.raises(sql_runner.SqlError, match="too long"):
        sql_runner.query(SETUP, "WITH RECURSIVE r(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM r) SELECT count(*) FROM r")
