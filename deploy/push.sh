#!/usr/bin/env bash
# Deploys only the hosted MCP.  Usage:  bash deploy/push.sh <server-ip> [ssh-user]
set -euo pipefail
HOST=${1:?usage: push.sh <server-ip> [ssh-user]}
SSH_USER=${2:-root}
SSH_OPTS=${SSH_OPTS:--i ~/.ssh/wicked_hetzner -o StrictHostKeyChecking=accept-new}
cd "$(dirname "$0")/.."
[ -f deploy/.env ] || { echo "deploy/.env is missing (see deploy/.env.example)"; exit 1; }
sed -i 's/\r$//' deploy/push.sh deploy/docker-compose.yml deploy/.env
tar -czf - Dockerfile package.json package-lock.json tsconfig.json src deploy \
  | ssh $SSH_OPTS "$SSH_USER@$HOST" 'set -e; mkdir -p /opt/wicked-mcp; rm -rf /opt/wicked-mcp/src; tar xz -C /opt/wicked-mcp; chmod 600 /opt/wicked-mcp/deploy/.env'
ssh $SSH_OPTS "$SSH_USER@$HOST" 'cd /opt/wicked-mcp/deploy && docker compose up -d --build && sleep 15 && docker compose ps --format "{{.Name}} {{.Status}}"'
