import json
import sys
import uuid
import os
from datetime import datetime, timezone
import boto3

def load_json(path):
    with open(path) as f:
        return json.load(f)

def extract_key_id(matched_string):
    # MVP: assume matched_string IS the key id directly
    return matched_string.strip()

def main():
    findings_path = sys.argv[1]
    findings = load_json(findings_path)
    allowlist = load_json("rotation/allowlist.json")["allowed_key_ids"]

    iam = boto3.client("iam")
    events = []

    for finding in findings:
        event = dict(finding)
        event["id"] = "evt_" + uuid.uuid4().hex[:8]
        event["detected_at"] = datetime.now(timezone.utc).isoformat()
        event["status"] = "detected"
        event["key_id"] = None
        event["rotated_at"] = None

        candidate_key = extract_key_id(finding["matched_string"])

        if candidate_key not in allowlist:
            event["status"] = "rejected"
            print(f"REJECTED: {candidate_key} not in allowlist")
        else:
            try:
                # find which IAM user owns this key
                username = find_username_for_key(iam, candidate_key)
                iam.delete_access_key(UserName=username, AccessKeyId=candidate_key)
                new_key = iam.create_access_key(UserName=username)["AccessKey"]
                event["key_id"] = new_key["AccessKeyId"]
                event["status"] = "rotated"
                event["rotated_at"] = datetime.now(timezone.utc).isoformat()
                print(f"ROTATED: {candidate_key} -> {new_key['AccessKeyId']}")
            except Exception as e:
                event["status"] = "failed"
                print(f"FAILED to rotate {candidate_key}: {e}", file=sys.stderr)

        events.append(event)

    os.makedirs("data", exist_ok=True)
    with open("data/events.jsonl", "a") as f:
        for e in events:
            f.write(json.dumps(e) + "\n")

def find_username_for_key(iam, key_id):
    # Since we only have 2 demo users, check both directly
    for username in ["demo-secret-1", "demo-secret-2"]:
        keys = iam.list_access_keys(UserName=username)["AccessKeyMetadata"]
        for k in keys:
            if k["AccessKeyId"] == key_id:
                return username
    raise ValueError(f"No user found owning key {key_id}")

if __name__ == "__main__":
    main()
