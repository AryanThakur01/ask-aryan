#!/usr/bin/env bash
# ─────────────────────────────────────────────
# deploy.sh — Manual deployment helper
# Usage: bash scripts/deploy.sh [environment]
# Example: bash scripts/deploy.sh production
# ─────────────────────────────────────────────

set -euo pipefail

ENV=${1:-staging}
GREEN='\033[0;32m'
RED='\033[0;31m'
NC='\033[0m'

log()   { echo -e "${GREEN}[deploy]${NC} $1"; }
error() { echo -e "${RED}[error]${NC} $1"; exit 1; }

log "Deploying to: $ENV"

# ── Guard: production requires explicit confirmation ──
if [ "$ENV" = "production" ]; then
  read -p "⚠️  Deploying to PRODUCTION. Are you sure? (yes/no): " confirm
  [ "$confirm" = "yes" ] || error "Deployment cancelled."
fi

# ── Pre-flight checks ────────────────────────
log "Running tests..."
# npm test

log "Building..."
# npm run build

# ── Deploy (customize for your infra) ───────
log "Pushing to $ENV..."

case "$ENV" in
  staging)
    # Example: railway up --environment staging
    ;;
  production)
    # Example: railway up --environment production
    ;;
  *)
    error "Unknown environment: $ENV. Use 'staging' or 'production'."
    ;;
esac

log "✅ Deployment to $ENV complete!"
