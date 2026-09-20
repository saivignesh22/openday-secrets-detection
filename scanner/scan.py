import sys
import re
import json
import datetime
import os
import subprocess
from scanner.entropy import is_high_entropy

def get_commit_hash():
    """
    Gets the commit hash for the scan.
    1. First check GITHUB_SHA environment variable.
    2. Otherwise try `git rev-parse HEAD`.
    3. If neither is available, use "unknown".
    """
    if 'GITHUB_SHA' in os.environ:
        return os.environ['GITHUB_SHA']

    try:
        result = subprocess.run(['git', 'rev-parse', 'HEAD'], capture_output=True, text=True, check=True)
        return result.stdout.strip()
    except Exception:
        return "unknown"

# NOTE: masking removed on purpose.
# This scanner only ever runs against disposable demo credentials
# (see rotation/allowlist.json), and Phase 2/3 (rotation) needs the
# full, real matched string to look up and rotate the correct AWS key.
# If this scanner is ever pointed at real/production code, re-enable
# masking before that happens.

# Define regex-based detectors
DETECTORS = [
    {
        "type": "aws_key",
        "regex": re.compile(r'AKIA[0-9A-Z]{16}'),
        "confidence": 0.95,
        "extract": lambda m: m.group(0)
    },
    {
        "type": "github_token",
        "regex": re.compile(r'ghp_[A-Za-z0-9]{36}'),
        "confidence": 0.95,
        "extract": lambda m: m.group(0)
    },
    {
        "type": "generic_api_key",
        "regex": re.compile(r'(?i)(?:api_key|apikey|api-key)\s*=\s*[\'"]([a-zA-Z0-9_\-]{16,64})[\'"]'),
        "confidence": 0.85,
        "extract": lambda m: m.group(1)
    }
]

# Regex for finding string literals that might be high-entropy tokens
STRING_LITERAL_REGEX = re.compile(r'[\'"]([a-zA-Z0-9_\-]{16,64})[\'"]')

def scan_diff(diff_text: str, commit_hash: str, timestamp: str) -> list:
    findings = []

    current_file = None
    current_line_num = 0

    for line in diff_text.splitlines():
        if line.startswith('+++ b/'):
            current_file = line[6:]
            continue
        elif line.startswith('+++ '):
            current_file = line[4:]  # fallback
            continue

        if line.startswith('@@ '):
            # Parse hunk header: @@ -a,b +c,d @@
            # We care about the +c part, which is the starting line number in the new file
            m = re.search(r'\+([0-9]+)(?:,[0-9]+)?', line)
            if m:
                current_line_num = int(m.group(1)) - 1
            continue

        if line.startswith('+') and not line.startswith('+++'):
            current_line_num += 1
            added_content = line[1:]

            if not current_file:
                continue

            # Scan added_content
            line_findings = []

            for detector in DETECTORS:
                for match in detector["regex"].finditer(added_content):
                    secret_val = detector["extract"](match)
                    line_findings.append({
                        "commit_hash": commit_hash,
                        "file": current_file,
                        "line": current_line_num,
                        "secret_type": detector["type"],
                        "matched_string": secret_val,
                        "confidence": detector["confidence"],
                    })

            # If no regex findings, check for high entropy strings as a secondary heuristic
            if not line_findings:
                for match in STRING_LITERAL_REGEX.finditer(added_content):
                    candidate = match.group(1)
                    if is_high_entropy(candidate):
                        line_findings.append({
                            "commit_hash": commit_hash,
                            "file": current_file,
                            "line": current_line_num,
                            "secret_type": "high_entropy",
                            "matched_string": candidate,
                            "confidence": 0.70,
                        })

            findings.extend(line_findings)

        elif line.startswith(' ') or line == '':
            current_line_num += 1
        elif line.startswith('-') and not line.startswith('---'):
            pass  # Removed lines are ignored

    return findings

def main():
    diff_text = sys.stdin.read()
    commit_hash = get_commit_hash()
    timestamp = datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')

    findings = scan_diff(diff_text, commit_hash, timestamp)

    # Output findings to stdout as valid JSON
    print(json.dumps(findings, indent=2))

if __name__ == "__main__":
    main()
