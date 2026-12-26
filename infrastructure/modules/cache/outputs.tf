output "redis_url_secret_arn" {
  description = "Secrets Manager ARN holding REDIS_URL, injected into the ECS task"
  value       = aws_secretsmanager_secret.redis_url.arn
}

output "redis_primary_endpoint" {
  value = aws_elasticache_replication_group.this.primary_endpoint_address
}
