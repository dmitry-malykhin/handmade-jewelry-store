output "deploy_role_arn" {
  description = "Set as the AWS_DEPLOY_ROLE_ARN secret of the GitHub production environment."
  value       = aws_iam_role.github_actions_deploy.arn
}
