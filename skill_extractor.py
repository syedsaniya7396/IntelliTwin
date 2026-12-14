"""Project-to-skill extraction: keyword/NLP matching over a skill lexicon, optionally merged with an LLM suggestion."""
import json
import re

from . import llm

LEXICON = {
    "Java": [r"\bjava\b", r"\bjdbc\b", r"\bswing\b", r"\bspring\b", r"\bservlet"],
    "Python": [r"\bpython\b", r"\bdjango\b", r"\bflask\b", r"\bpandas\b", r"\bnumpy\b"],
    "C++": [r"c\+\+"],
    "JavaScript": [r"\bjavascript\b", r"\bjs\b", r"\bnode\.?js\b", r"\bjquery\b", r"\btypescript\b"],
    "Data Structures": [r"data structures?", r"linked list", r"\bstacks?\b", r"\bqueues?\b", r"binary tree", r"hash ?(map|table)"],
    "OOP": [r"\boop\b", r"object[- ]oriented", r"inheritance", r"polymorphism", r"encapsulation", r"\bclass(es)?\b"],
    "SQL": [r"\bsql\b", r"\bmysql\b", r"postgres", r"\bsqlite\b", r"\bqueries\b", r"\bquery\b", r"\bjoins?\b"],
    "Database Design": [r"\bdatabase\b", r"\bschema\b", r"er diagram", r"normali[sz]ation", r"\btables?\b", r"\bcrud\b"],
    "HTML": [r"\bhtml5?\b", r"web page", r"\bwebsite\b"],
    "CSS": [r"\bcss3?\b", r"bootstrap", r"tailwind", r"responsive", r"stylesheet"],
    "React": [r"\breact\b", r"\bjsx\b"],
    "REST APIs": [r"rest(ful)? api", r"\bendpoints?\b", r"\bapi\b", r"\bjson\b"],
    "Statistics": [r"statistic", r"regression", r"hypothesis", r"probability", r"forecast"],
    "Machine Learning": [r"machine learning", r"scikit", r"tensorflow", r"pytorch", r"classifier", r"neural", r"\bmodel training\b"],
    "Data Visualization": [r"matplotlib", r"\bcharts?\b", r"dashboard", r"power ?bi", r"tableau", r"visuali[sz]"],
    "Networking": [r"\bnetwork", r"\btcp\b", r"ip address", r"\bsockets?\b", r"\brouter"],
    "Cybersecurity Basics": [r"security", r"encrypt", r"authenticat", r"vulnerab", r"penetration", r"firewall"],
    "Problem Solving": [r"algorithm", r"optimi[sz]", r"problem[- ]solving", r"\blogic\b"],
    "Communication": [r"presentation", r"documentation", r"\breport\b", r"stakeholder"],
    "Git": [r"\bgit\b", r"github", r"version control", r"\bcommits?\b"],
}


def extract(text, technologies="", catalog_names=None):
    """Return [{'skill', 'confidence', 'matches'}] sorted by confidence. Confidence is a transparent heuristic, not a probability."""
    text_l, tech_l = (text or "").lower(), (technologies or "").lower()
    found = {}
    for skill, patterns in LEXICON.items():
        count = sum(len(re.findall(p, text_l)) for p in patterns)
        in_tech = any(re.search(p, tech_l) for p in patterns)
        if count or in_tech:
            found[skill] = {"skill": skill, "matches": count, "confidence": round(min(0.95, 0.45 + 0.1 * min(count, 4) + (0.2 if in_tech else 0)), 2)}
    names = catalog_names or list(LEXICON)
    sys = ("Return ONLY a JSON array of skill names demonstrated by the project. Choose only from: " + ", ".join(names))
    reply = llm.complete(sys, [{"role": "user", "content": f"Project: {text[:3000]}\nTechnologies: {technologies}"}], 300)
    if reply:
        try:
            for n in json.loads(reply[reply.index("["): reply.rindex("]") + 1]):
                if n in names and n not in found:
                    found[n] = {"skill": n, "matches": 0, "confidence": 0.6}
        except (ValueError, TypeError):
            pass
    return sorted(found.values(), key=lambda f: -f["confidence"])
