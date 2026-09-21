#!/bin/bash
echo "Auto-sync started. Pulling every 5 seconds. Press Ctrl+C to stop."
while true; do
  git pull --rebase --autostash -q
  sleep 5
done
