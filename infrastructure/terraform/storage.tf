# The off-site backup path: bucket, lifecycle expiry, and the two IAM pieces that let the host
# (and only the host) write into it. All three were created by hand in the OCI Console on
# 2026-09-26; this file describes them so a rebuilt tenancy gets the same, least-privilege setup.
# Import once before ever applying (then `terraform plan` must show no changes):
#
#   terraform import oci_objectstorage_bucket.backups n/<namespace>/b/nexora-backups
#   terraform import oci_identity_policy.backups <policy OCID of "nexora-backups">
#   terraform import oci_identity_dynamic_group.backup_host <OCID of dynamic group "nexora-backup-host">
#
# Why the policy is this narrow: the host may create and inspect objects in this one bucket, and
# nothing else. It cannot delete, overwrite or list other buckets, so a compromised host cannot wipe
# the off-site copies. Consequence worth knowing: multipart upload is NOT allowed, which is why
# infrastructure/deployment/backup-all.sh uploads with --no-multipart (above ~128 MiB the OCI CLI
# otherwise uploads in parts and OCI answers with a misleading BucketNotFound).

data "oci_objectstorage_namespace" "this" {
  compartment_id = local.compartment_ocid
}

resource "oci_objectstorage_bucket" "backups" {
  compartment_id = local.compartment_ocid
  namespace      = data.oci_objectstorage_namespace.this.namespace
  name           = "nexora-backups"
  access_type    = "NoPublicAccess"
  storage_tier   = "Standard"
  versioning     = "Disabled"
}

# Expiry lives here, not on the host (see the comment on the policy below). Needs the Object
# Storage service principal to be allowed to manage object-family, which the policy grants.
# No prefix filter: the rule covers platform/ and cspm/. Do not narrow it, or CSPM's copies would never expire.
resource "oci_objectstorage_object_lifecycle_policy" "backups" {
  namespace = data.oci_objectstorage_namespace.this.namespace
  bucket    = oci_objectstorage_bucket.backups.name

  rules {
    name        = "delete-after-30-days"
    action      = "DELETE"
    is_enabled  = true
    time_amount = var.backup_retention_days
    time_unit   = "DAYS"
    target      = "objects"
  }
}

# The instance, identified by its OCID, so the dynamic group matches exactly this host. After a
# rebuild the new instance has a new OCID: this rule must follow it, otherwise uploads fail
# silently with BucketNotFound. That is why the OCID comes from the managed resource, not text.
resource "oci_identity_dynamic_group" "backup_host" {
  compartment_id = local.compartment_ocid
  name           = "nexora-backup-host"
  description    = "The nexora-platform instance, for instance-principal backup uploads"
  matching_rule  = "instance.id = '${oci_core_instance.nexora_platform.id}'"
}

resource "oci_identity_policy" "backups" {
  compartment_id = local.compartment_ocid
  name           = "nexora-backups"
  description    = "backups"

  statements = [
    "Allow dynamic-group nexora-backup-host to read buckets in tenancy where target.bucket.name = 'nexora-backups'",
    "Allow dynamic-group nexora-backup-host to manage objects in tenancy where all {target.bucket.name = 'nexora-backups', any {request.permission = 'OBJECT_CREATE', request.permission = 'OBJECT_INSPECT'}}",
    "Allow service objectstorage-eu-frankfurt-1 to manage object-family in tenancy",
    "Allow dynamic-group nexora-backup-host to read buckets in tenancy where target.bucket.name = 'nexora-offsite-gpg'",
    "Allow dynamic-group nexora-backup-host to manage objects in tenancy where all {target.bucket.name = 'nexora-offsite-gpg', any {request.permission = 'OBJECT_CREATE', request.permission = 'OBJECT_INSPECT'}}",
  ]
}

# Second, GPG-encrypted copy of the same archives (infrastructure/deployment/offsite-copy.sh): each
# archive is encrypted on the host to a public key whose private half never touches the host, then
# uploaded here with rclone. Same least privilege as nexora-backups: the host may create and inspect
# objects, never delete them; expiry is this bucket's own lifecycle rule. Uploads must therefore be
# single-part too (rclone --oos-upload-cutoff at its maximum, 5 GiB).
resource "oci_objectstorage_bucket" "offsite_gpg" {
  compartment_id = local.compartment_ocid
  namespace      = data.oci_objectstorage_namespace.this.namespace
  name           = "nexora-offsite-gpg"
  access_type    = "NoPublicAccess"
  storage_tier   = "Standard"
  versioning     = "Disabled"
}

resource "oci_objectstorage_object_lifecycle_policy" "offsite_gpg" {
  namespace = data.oci_objectstorage_namespace.this.namespace
  bucket    = oci_objectstorage_bucket.offsite_gpg.name

  rules {
    name        = "expire-offsite-copies"
    action      = "DELETE"
    is_enabled  = true
    time_amount = var.backup_retention_days
    time_unit   = "DAYS"
    target      = "objects"
  }
}
