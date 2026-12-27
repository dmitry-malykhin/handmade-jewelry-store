# Role that GitHub Actions assumes through OIDC to push the API image and roll the ECS
# service (#771). No long-lived access keys: each run gets credentials valid for one
# hour, and only a job running in this repository's `production` environment can get them.

locals {
  github_oidc_host = "token.actions.githubusercontent.com"
  github_oidc_provider_arn = var.create_github_oidc_provider ? aws_iam_openid_connect_provider.github[0].arn : (
    "arn:aws:iam::${var.aws_account_id}:oidc-provider/${local.github_oidc_host}"
  )

  ecs_arn_prefix          = "arn:aws:ecs:${var.aws_region}:${var.aws_account_id}"
  ecs_service_arn         = "${local.ecs_arn_prefix}:service/${var.ecs_cluster_name}/${var.ecs_service_name}"
  ecs_task_arn_pattern    = "${local.ecs_arn_prefix}:task/${var.ecs_cluster_name}/*"
  task_definition_pattern = "${local.ecs_arn_prefix}:task-definition/${var.task_definition_family}:*"
}

# An account holds one provider per issuer URL. Set create_github_oidc_provider = false
# when another stack already created it.
resource "aws_iam_openid_connect_provider" "github" {
  count = var.create_github_oidc_provider ? 1 : 0

  url            = "https://${local.github_oidc_host}"
  client_id_list = ["sts.amazonaws.com"]
  # AWS validates GitHub's issuer through its own trusted CAs and ignores these, but
  # provider versions before 5.81 still require the argument.
  thumbprint_list = [
    "6938fd4d98bab03faadb97b34396831e3780aea1",
    "1c58a3a8518e8759bf075b76b750d4f2df264fcd",
  ]
}

resource "aws_iam_role" "github_actions_deploy" {
  name                 = "${var.project_name}-github-actions-deploy"
  max_session_duration = 3600

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect    = "Allow"
        Action    = "sts:AssumeRoleWithWebIdentity"
        Principal = { Federated = local.github_oidc_provider_arn }
        Condition = {
          StringEquals = {
            "${local.github_oidc_host}:aud" = "sts.amazonaws.com"
            # A job with `environment:` gets this subject instead of the branch ref, so
            # the environment's branch rule (main only) is what limits who can deploy.
            "${local.github_oidc_host}:sub" = "repo:${var.github_repository}:environment:${var.github_environment}"
          }
        }
      },
    ]
  })
}

resource "aws_iam_role_policy" "github_actions_deploy" {
  name = "${var.project_name}-github-actions-deploy"
  role = aws_iam_role.github_actions_deploy.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        # These actions do not support resource-level permissions; AWS only accepts "*".
        Sid    = "AccountLevelReadsWithoutResourceScope"
        Effect = "Allow"
        Action = [
          "ecr:GetAuthorizationToken",
          "ecs:RegisterTaskDefinition",
          "ecs:DescribeTaskDefinition",
          "ec2:DescribeSubnets",
          "ec2:DescribeSecurityGroups",
        ]
        Resource = "*"
      },
      {
        Sid    = "EcrPushToApiRepository"
        Effect = "Allow"
        Action = [
          "ecr:BatchCheckLayerAvailability",
          "ecr:PutImage",
          "ecr:InitiateLayerUpload",
          "ecr:UploadLayerPart",
          "ecr:CompleteLayerUpload",
          "ecr:BatchGetImage",
          "ecr:GetDownloadUrlForLayer",
        ]
        Resource = var.ecr_repository_arn
      },
      {
        Sid      = "RollApiService"
        Effect   = "Allow"
        Action   = ["ecs:DescribeServices", "ecs:UpdateService"]
        Resource = local.ecs_service_arn
      },
      {
        Sid      = "RunMigrationTask"
        Effect   = "Allow"
        Action   = "ecs:RunTask"
        Resource = local.task_definition_pattern
        Condition = {
          ArnEquals = { "ecs:cluster" = var.ecs_cluster_arn }
        }
      },
      {
        Sid      = "WatchMigrationTask"
        Effect   = "Allow"
        Action   = "ecs:DescribeTasks"
        Resource = local.ecs_task_arn_pattern
      },
      {
        Sid      = "ReadApiLogsOnFailedMigration"
        Effect   = "Allow"
        Action   = ["logs:FilterLogEvents", "logs:DescribeLogStreams"]
        Resource = [var.api_log_group_arn, "${var.api_log_group_arn}:*"]
      },
      {
        Sid    = "PassTaskRoles"
        Effect = "Allow"
        Action = "iam:PassRole"
        Resource = [
          var.task_execution_role_arn,
          var.task_role_arn,
        ]
        Condition = {
          StringEquals = { "iam:PassedToService" = "ecs-tasks.amazonaws.com" }
        }
      },
    ]
  })
}
