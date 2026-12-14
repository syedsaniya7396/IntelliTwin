# IntelliTwin: AI-Powered Personal Digital Twin for Skill and Career Intelligence

[![CI](https://github.com/YOUR-USERNAME/IntelliTwin/actions/workflows/ci.yml/badge.svg)](https://github.com/YOUR-USERNAME/IntelliTwin/actions)

IntelliTwin builds an **evidence-based digital twin** of a student's skills and connects four things end to end:

**Real practice → automatic assessment → recorded evidence → skill development → career readiness.**

![Dashboard](docs/screenshots/dashboard-stats.png)

## What students can do

| Section | What it does |
|---|---|
| **Practice Lab** | 15 categories (Python, Java, C, C++, SQL, DBMS, DSA, HTML, CSS, JavaScript, React, Machine Learning, Statistics, Networking, Cybersecurity). Coding exercises with a code editor: **Run** on your own input, **Run samples**, **Submit** against hidden tests. Quiz exercises (concept, output prediction, debugging) with explanations. Beginner / Intermediate / Advanced |
| **Assessment Center** | Timed, randomised assessments per skill and level. Quiz questions plus coding or SQL questions. Server-side timer, autosave, automatic grading, score, correct/incorrect summary, explanations, full report |
| **Evidence** | Every piece of evidence behind the twin. Assessments and solved exercises are recorded **automatically and only once**; students can add project, practice, achievement and certificate evidence manually (self-reported, capped, clearly marked) |
| **My Digital Twin / My Skills** | Claimed vs demonstrated level, confidence, freshness and next step for each skill |
| **Learning Roadmap** | Recommendations from real results (skill to practise next, weak topics, suitable exercises, projects, activities) plus a four-week plan |
| **Progress Reports** | Assessment history and trends, practice statistics, readiness by career |
| **Dashboard** | Skills claimed / with evidence, assessments completed, average score, average confidence, career readiness, learning progress, strongest skills, skills needing improvement, recent results. All computed from stored data |
| **More tools** | Adaptive quick test, Skill Proof Engine, Project Intelligence, Gap Analyzer, Freshness, Retention, Dependency Map, Multi-Career Twin, Impact Analyzer, AI Mentor, Analytics, Skill Passport (PDF) |

| | |
|---|---|
| ![Workspace](docs/screenshots/practice-workspace.png) | ![Report](docs/screenshots/assessment-report.png) |
| ![Practice Lab](docs/screenshots/practice-lab.png) | ![Roadmap](docs/screenshots/roadmap-recommendations.png) |

## Run it on Windows with VS Code (PowerShell)

Requirements: **Python 3.10+** (tick "Add Python to PATH" when installing) and, for running Python/Java/C/C++ code, **Docker Desktop**.

```powershell
# 1. In VS Code: File > Open Folder > the IntelliTwin folder, then Terminal > New Terminal
.\scripts\setup.ps1              # creates .venv, installs packages, creates .env
.\.venv\Scripts\Activate.ps1     # if PowerShell blocks scripts: Set-ExecutionPolicy -Scope Process Bypass
python run.py                    # open http://127.0.0.1:5000
```
Choose **Try the demo student** on the login page, or register your own account. Stop the server with `Ctrl+C`.
In VS Code, select the interpreter `.venv\Scripts\python.exe` (Ctrl+Shift+P, "Python: Select Interpreter") for editor support.

### Code execution (Practice Lab and coding questions)
Code never runs inside the Flask server. It runs in throw-away Docker containers.
1. Install **Docker Desktop** (WSL 2 backend is the default) and start it.
2. Once, with Docker running: `.\scripts\pull_images.ps1` (downloads Python, Java and GCC images, a few hundred MB).
3. Restart `python run.py`. The Practice Lab banner disappears when execution is available.

Without Docker everything else works: SQL exercises (own sandbox), all quizzes, assessments (programming assessments contain quiz questions only, and say so).

### Upgrading an existing installation
Just start the new version. Additive migrations run automatically on startup: missing tables and columns are added, **existing rows are never changed or deleted**, and new questions and exercises are added without touching old ones. (Back up `intellitwin.db` first if you like.) On MySQL the same migrations run through SQLAlchemy.

## How the connection works
1. **Practice:** a submission is judged against all tests in the sandbox. The first accepted solve of an exercise records *practice evidence* (Beginner 35, Intermediate 55, Advanced 70).
2. **Assessment:** answers are graded from what the student actually submitted (quiz answers against the stored key, code against hidden tests, SQL against two datasets). Score = points earned / points available. The attempt is stored with its report.
3. **Evidence:** the result is saved once, keyed to the attempt id, so refreshing, double-clicking or re-submitting never duplicates it. The evidence score is the percentage scaled to the exam level: a perfect Beginner exam shows up to **44**, Intermediate **71**, Advanced **100**; 0% always scores 0.
4. **Twin:** demonstrated level and confidence are recalculated from all evidence (assessment weight 1.0, project 0.7, achievement 0.5, practice 0.4, certificate 0.3, with a recency factor).
5. **Readiness:** career readiness is recomputed from the new demonstrated scores. The report shows before and after.
6. **Dashboard, roadmap and reports** read the same stored data. Nothing is hard-coded or random.

Certificates are never marked verified (no verification source exists). Manual evidence is capped and labelled self-reported. Assessment evidence cannot be added by hand.

## Security model for code execution
- User code runs only via `backend/sandbox/docker_runner.py`, in a fresh container per submission with: **no network**, **read-only filesystem**, a small non-persistent tmpfs, **all Linux capabilities dropped**, `no-new-privileges`, a **non-root user**, memory, CPU and process-count limits, a per-test time limit (hard kill), output and file-size caps, and **no host folders mounted**. Code and inputs are passed over stdin.
- Server-side limits: code size, concurrent container cap (`MAX_CONCURRENT_RUNS`), per-student rate limit (`RUNS_PER_MINUTE`).
- SQL runs in a locked-down in-memory SQLite connection: `SELECT` only (no `PRAGMA`, `ATTACH`, DDL or DML), step/time limit, row cap, on throw-away data. A hidden second dataset stops hard-coded answers.
- Hidden test inputs and expected outputs are never sent to the browser.
- Adding a language: one entry in `backend/sandbox/languages.py`. Adding another backend (for example Judge0 or Piston): implement `execute(language, code, inputs)` and `status()` like `DockerRunner` and select it in `backend/sandbox/__init__.py`.
- Docker adds strong, but not absolute, isolation. For a public deployment also run on a dedicated host or VM, keep Docker updated, and consider gVisor/Firecracker.

## Configuration
Copy `.env.example` to `.env`. Key settings: `SECRET_KEY`, `DATABASE_URL` (MySQL), `RUNNER` (`docker` or `disabled`), `RUN_TIME_LIMIT_S`, `AI_API_KEY` (mentor and project analysis; demo mode without it).
**MySQL:** `mysql -u root -p < database/schema.sql`, then `DATABASE_URL=mysql+pymysql://user:password@localhost:3306/intellitwin`. `schema.sql` is generated from the models (`python -m database.generate_schema`; CI fails if it drifts).

## Tests
```powershell
pytest -q
```
**70 tests** cover auth, twin rules, adaptive tests, the sandbox protocol (real Python, Java, C++ and C compilation and execution, time limits, compile and runtime errors), SQL lockdown, content correctness (every challenge's expected outputs are verified against independent reference solutions; every programming challenge is solvable in all four languages), database upgrade without data loss, and the complete workflow: practice → run → submit → assessment → score → evidence → twin → confidence → readiness → persistence after reload. A real-browser run of the same workflow through the UI also passed.

### What was and was not verified (please read)
- **Verified:** all application logic, grading, scoring, evidence, migrations, the container script and result parsing (run with real compilers through a test double, `tests/fake_docker`), and the UI in a real browser.
- **Not verified here:** execution inside **real Docker**. Docker was not available in the build environment, so the isolation flags are checked by tests of the generated command, but the container run itself has not been exercised. Please try one run on your machine after `pull_images.ps1`. The PowerShell scripts were also not run on Windows.
- AI mentor live mode needs an API key and is not covered by automated tests.

## Content and known limitations
- Question bank: 198 quiz questions (concept, output prediction, debugging) and 24 coding/SQL challenges. Each skill has 4 questions per level; assessments draw quiz questions and coding challenges at random and shuffle option order, but pools are small, so repeat takers will see repeats. Extend `backend/services/question_bank_v2.py` and `exercises_data.py` (seeding is idempotent).
- Assessments use one level at a time (Beginner, Intermediate or Advanced). Programming challenges are language-neutral (stdin/stdout); HTML, CSS, JavaScript and React are assessed through questions, not live execution.
- Java solutions must use `public class Main`.
- Skill extraction from projects is keyword-based unless an AI key is set. GitHub repositories are linked, not fetched. Forgot-password shows guidance only (no email service).
- Before a public deployment: strong `SECRET_KEY`, HTTPS, a production WSGI server (for example gunicorn behind a reverse proxy), and rate limiting at the proxy.

## Structure
```
backend/   app.py migrations.py models/ (27 tables) routes/ services/ sandbox/ (docker + sql runners) ai/
frontend/  HTML pages, css/app.css, js/ (dashboard shell, views_*.js, vendored Chart.js and CodeMirror)
database/  schema.sql (generated) generate_schema.py      scripts/  setup.ps1 pull_images.ps1
tests/     70 tests + fake_docker (test double)           docs/screenshots/
```
MIT licence. Chart.js and CodeMirror (both MIT) are vendored.
