"""Configurable generative-AI service layer.

Live mode needs AI_API_KEY (read from the environment, never hard-coded). Provider "anthropic" calls the Anthropic
Messages API; set AI_PROVIDER=openai to use any OpenAI-compatible chat endpoint (AI_BASE_URL, AI_MODEL).
Without a key every caller falls back to its own rule-based demo logic, and the UI labels responses accordingly.
"""
import json
import os
import urllib.request


def mode():
    return "live" if os.getenv("AI_API_KEY") else "demo"


def complete(system, messages, max_tokens=600):
    """Return model text, or None when unavailable/failed (callers then use demo logic)."""
    key = os.getenv("AI_API_KEY")
    if not key:
        return None
    provider = os.getenv("AI_PROVIDER", "anthropic").lower()
    model = os.getenv("AI_MODEL", "claude-sonnet-4-6" if provider == "anthropic" else "gpt-4o-mini")
    try:
        if provider == "anthropic":
            url, headers = "https://api.anthropic.com/v1/messages", {"x-api-key": key, "anthropic-version": "2023-06-01"}
            body = {"model": model, "max_tokens": max_tokens, "system": system, "messages": messages}
        else:
            base = os.getenv("AI_BASE_URL", "https://api.openai.com/v1").rstrip("/")
            url, headers = f"{base}/chat/completions", {"Authorization": f"Bearer {key}"}
            body = {"model": model, "max_tokens": max_tokens, "messages": [{"role": "system", "content": system}] + messages}
        req = urllib.request.Request(url, json.dumps(body).encode(), {"Content-Type": "application/json", **headers})
        with urllib.request.urlopen(req, timeout=30) as r:
            data = json.loads(r.read())
        if provider == "anthropic":
            return "".join(b.get("text", "") for b in data.get("content", [])).strip() or None
        return data["choices"][0]["message"]["content"].strip() or None
    except Exception:  # network/auth/format problems must never break the app
        return None
