import json
import sys
import uuid
import os
from datetime import datetime, timezone
import boto3

def load_json(path):
    with open(path) as f:
        return json.load(f)

def find_username_for_key(iam, key_id):
    for username in ["demo-secret-1", "demo-secret-2"]:
        keys = iam.list_access_keys(UserName=username)["AccessKeyMetadata"]
        for k in keys:
            if k["AccessKeyId"] == key_id:
                return username
    return None

def main():
    findings_path = sys.argv[1]
    findings = load_json(findings_path)
    allowlist = load_json("rotation/allowlist.json")["allowed_usernames"]

    iam = boto3.client("iam")
    events = []

    for finding in findings:
        event = dict(finding)
        event["id"] = "evt_" + uuid.uuid4().hex[:8]
        event["detected_at"] = datetime.now(timezone.utc).isoformat()
        event["status"] = "detected"
        event["key_id"] = None
        event["rotated_at"] = None

        candidate_key = finding["matched_string"].strip()
        username = find_username_for_key(iam, candidate_key)

        if username is None:
            event["status"] = "failed"
            print(f"FAILED: key {candidate_key} not found on any known user")
        elif username not in allowlist:
            event["status"] = "rejected"
            print(f"REJECTED: {username} not in allowlist")
        else:
            try:
                iam.delete_access_key(UserName=username, AccessKeyId=candidate_key)
                new_key = iam.create_access_key(UserName=username)["AccessKey"]
                os.makedirs("secrets", exist_ok=True)
                with open(f"secrets/{username}.env", "w") as sf:
                    sf.write(f"AWS_ACCESS_KEY_ID={new_key['AccessKeyId']}\n")
                    sf.write(f"AWS_SECRET_ACCESS_KEY={new_key['SecretAccessKey']}\n")
                event["key_id"] = new_key["AccessKeyId"]
                event["status"] = "rotated"
                event["rotated_at"] = datetime.now(timezone.utc).isoformat()
                print(f"ROTATED: {candidate_key} -> {new_key['AccessKeyId']} (user: {username})")
            except Exception as e:
                event["status"] = "failed"
                print(f"FAILED to rotate {candidate_key}: {e}", file=sys.stderr)

        events.append(event)

    os.makedirs("data", exist_ok=True)
    with open("data/events.jsonl", "a") as f:
        for e in events:
            f.write(json.dumps(e) + "\n")

if __name__ == "__main__":
    main()
