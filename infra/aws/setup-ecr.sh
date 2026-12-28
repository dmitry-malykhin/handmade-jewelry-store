#!/usr/bin/env bash
# AWS ECR — repository for the NestJS API Docker image
#
# Issue #81. Runs end-to-end OR copy blocks by hand.
#
# Prerequisites:
#   - AWS CLI v2 installed
#   - aws configure (us-east-1)
#   - IAM permissions: ecr:CreateRepository, ecr:PutLifecyclePolicy
#
# Cost (us-east-1, May 2026):
#   - ECR storage: $0.10/GB/month — typical $1-3/mo for ~30 retained images
#   - Data transfer: $0 within same region (ECR → ECS in us-east-1)
#   - Total: ~$2/mo

set -euo pipefail

# ─── Config ──────────────────────────────────────────────────────────────────
PROJECT_NAME="handmade-jewelry-store"
AWS_REGION="${AWS_REGION:-us-east-1}"
ECR_REPO_NAME="handmade-jewelry-api"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ECR_DIR="$SCRIPT_DIR/ecr"

log() { printf '\n\033[1;36m▶ %s\033[0m\n' "$*"; }
done_msg() { printf '  \033[1;32m✓ %s\033[0m\n' "$*"; }

# ─── 1. ECR repository ───────────────────────────────────────────────────────
log "Creating ECR repository: $ECR_REPO_NAME..."
ECR_URI=$(aws ecr create-repository \
  --repository-name "$ECR_REPO_NAME" \
  --region "$AWS_REGION" \
  --image-scanning-configuration "scanOnPush=true" \
  --image-tag-mutability "IMMUTABLE" \
  --encryption-configuration "encryptionType=AES256" \
  --query 'repository.repositoryUri' --output text)
done_msg "Repository: $ECR_URI"

# ─── 2. Lifecycle policy — keep last 30 SHA images, expire untagged after 7d ─
log "Applying lifecycle policy..."
aws ecr put-lifecycle-policy \
  --repository-name "$ECR_REPO_NAME" \
  --lifecycle-policy-text "file://$ECR_DIR/lifecycle-policy.json" \
  --region "$AWS_REGION" >/dev/null
done_msg "Lifecycle: keep last 30 SHA images, expire untagged after 7 days"

# ─── 3. Output summary ───────────────────────────────────────────────────────
# No IAM user or access keys here (#823): CI deploys through the GitHub OIDC
# role from infrastructure/modules/deploy-iam, so nothing long-lived can leak.
cat <<EOF

═══════════════════════════════════════════════════════════════════════
✓ ECR repository provisioned

ECR repository:  $ECR_URI
ECR repo name:   $ECR_REPO_NAME

CI access: apply infrastructure/ (module deploy-iam) and put
  AWS_DEPLOY_ROLE_ARN (tofu output -raw github_actions_deploy_role_arn)
into the GitHub "production" environment. See docs/runbooks/aws-ecs-deploy.md.
═══════════════════════════════════════════════════════════════════════
EOF
