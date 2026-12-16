"""Pre-commit secret check (runs after gitleaks in .githooks/pre-commit).

1. Any staged file must not contain an actual secret value from the local .env files
   (langgraph_agent/.env, langgraph_agent/.env.test, .env): catches real keys that
   don't match a known pattern, e.g. a Neon password.
2. Every .env.example must hold only placeholders: secret-looking keys must be empty or
   start with "your_" / "<" / use USER:PASSWORD@HOST.
3. .env files themselves must never be staged.

Exit 1 (commit blocked) with the file and key NAME only; values are never printed.
Bypass for a reviewed false positive only: git commit --no-verify.
"""
import os
import re
import subprocess
import sys
from urllib.parse import urlparse

ROOT = subprocess.run(["git", "rev-parse", "--show-toplevel"], capture_output=True, text=True).stdout.strip() or "."
ENV_FILES = ["langgraph_agent/.env", "langgraph_agent/.env.test", ".env"]
SECRET_KEY = re.compile(r"KEY|SECRET|TOKEN|PASSWORD|PASS|DSN|WEBHOOK|DATABASE_URL|_URL$|PRIVATE|CREDENTIAL|AUTH", re.I)
PLACEHOLDER = re.compile(r"^(|your[_-].*|<.*>|changeme|xxx+|.*USER:PASSWORD@HOST.*|https?://(localhost|127\.0\.0\.1).*)$", re.I)
HARMLESS_VALUES = re.compile(r"^(true|false|\d+|v\d+(\.\d+)?|utc|[\d,]+)$", re.I)


def parse_env(text):
    out = {}
    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        v = v.strip()
        if v[:1] in "\"'":
            q = v[0]
            v = v[1:v.find(q, 1)] if v.find(q, 1) > 0 else v[1:]
        else:
            v = v.split(" #", 1)[0].strip()
        out[k.strip().removeprefix("export ")] = v
    return out


def local_secrets():
    vals = {}
    for f in ENV_FILES:
        p = os.path.join(ROOT, f)
        if not os.path.exists(p):
            continue
        for k, v in parse_env(open(p, encoding="utf-8", errors="replace").read()).items():
            if not v or not SECRET_KEY.search(k) or PLACEHOLDER.match(v):
                continue
            if len(v) >= 12:
                vals[v] = f"{f}:{k}"
            if v.startswith(("postgres", "mysql", "mongodb", "redis")):
                pw = urlparse(v).password
                if pw and len(pw) >= 12:
                    vals[pw] = f"{f}:{k} (password)"
    return vals


def staged():
    r = subprocess.run(["git", "diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z"], capture_output=True, text=True)
    return [p for p in r.stdout.split("\0") if p]


def staged_text(path):
    r = subprocess.run(["git", "show", f":{path}"], capture_output=True)
    return r.stdout.decode("utf-8", errors="replace") if r.returncode == 0 else ""


def main():
    problems = []
    secrets = local_secrets()
    for path in staged():
        name = os.path.basename(path)
        if re.fullmatch(r"\.env(\.(test|local|prod|production|dev|development))?", name):
            problems.append(f"{path}: .env files must never be committed")
            continue
        text = staged_text(path)
        for value, where in secrets.items():
            if value in text:
                problems.append(f"{path}: contains the real value of {where}")
        if name.endswith(".env.example") or name == ".env.sample":
            for k, v in parse_env(text).items():
                if SECRET_KEY.search(k) and not PLACEHOLDER.match(v) and not HARMLESS_VALUES.match(v):
                    problems.append(f"{path}: {k} must be a placeholder (e.g. your_{k.lower()}) or empty")
    if problems:
        print("Commit blocked by scripts/check_secrets.py (values not shown):", file=sys.stderr)
        for p in problems:
            print("  - " + p, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
