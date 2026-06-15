#!/bin/bash
PIDS=$(ps aux | grep "postgres: taskflow" | grep "idle" | awk '{print $2}')
if [ -n "$PIDS" ]; then
  echo "Killing PIDs: $PIDS"
  kill -15 $PIDS
else
  echo "No idle connections found"
fi
