# Redis for the API's shared rate-limit counters and catalog response cache (#83).
# Single node, no replica: the API treats Redis as optional and keeps serving from
# Postgres if it is down, so a failover replica would double cost for little gain.

resource "random_password" "redis_auth_token" {
  length  = 32
  special = false
}

resource "aws_security_group" "redis" {
  name        = "${var.project_name}-redis-sg"
  description = "ElastiCache Redis, accepts traffic only from ECS tasks"
  vpc_id      = var.vpc_id

  ingress {
    description     = "Redis from ECS"
    from_port       = 6379
    to_port         = 6379
    protocol        = "tcp"
    security_groups = [var.ecs_security_group_id]
  }

  tags = {
    Name = "${var.project_name}-redis-sg"
  }
}

resource "aws_elasticache_subnet_group" "this" {
  name        = "${var.project_name}-redis-subnets"
  description = "Private subnets for ${var.project_name} Redis"
  subnet_ids  = var.private_subnet_ids
}

resource "aws_elasticache_replication_group" "this" {
  replication_group_id = "${var.project_name}-redis"
  description          = "Rate limiting and catalog cache for ${var.project_name} API"

  engine               = "redis"
  engine_version       = "7.1"
  parameter_group_name = "default.redis7"
  node_type            = var.node_type
  port                 = 6379

  num_cache_clusters         = 1
  automatic_failover_enabled = false

  subnet_group_name  = aws_elasticache_subnet_group.this.name
  security_group_ids = [aws_security_group.redis.id]

  # TLS + AUTH: the URL below is rediss:// with the token, never plain redis://.
  transit_encryption_enabled = true
  at_rest_encryption_enabled = true
  auth_token                 = random_password.redis_auth_token.result

  # Cache contents are disposable; no snapshots to pay for.
  snapshot_retention_limit = 0
  apply_immediately        = false

  tags = {
    Name = "${var.project_name}-redis"
  }
}

resource "aws_secretsmanager_secret" "redis_url" {
  name        = "${var.project_name}/redis-url"
  description = "REDIS_URL for the ${var.project_name} API (TLS, with AUTH token)"
}

resource "aws_secretsmanager_secret_version" "redis_url" {
  secret_id     = aws_secretsmanager_secret.redis_url.id
  secret_string = "rediss://:${random_password.redis_auth_token.result}@${aws_elasticache_replication_group.this.primary_endpoint_address}:6379"
}
