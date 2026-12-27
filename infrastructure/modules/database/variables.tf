variable "project_name" {
  type = string
}

variable "private_subnet_ids" {
  type = list(string)
}

variable "rds_security_group_id" {
  type = string
}

variable "instance_class" {
  type = string
}

variable "db_name" {
  type = string
}

variable "username" {
  type = string
}

variable "allocated_storage_gb" {
  type = number
}

variable "deletion_protection" {
  description = "Block deletion of the RDS instance. True for production."
  type        = bool
}
