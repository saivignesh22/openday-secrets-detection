#!/bin/bash
set -e

KEY=$(python3 -c "
import boto3
iam = boto3.client('iam')
keys = iam.list_access_keys(UserName='demo-secret-1')['AccessKeyMetadata']
print(keys[0]['AccessKeyId'])
")

echo "AWS_KEY = '$KEY'" > leaked_config.py
git add leaked_config.py
git commit -m "Oops, accidentally committed a credential"
git push

echo "Leak simulated and pushed. Key was: $KEY"
