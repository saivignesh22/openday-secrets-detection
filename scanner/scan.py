import json

# TEMPORARY STUB — replace with Person 1's real script when ready
with open("scanner/sample_findings.json") as f:
    findings = json.load(f)

print(json.dumps(findings))
