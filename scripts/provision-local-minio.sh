#!/usr/bin/env sh
set -eu

: "${MINIO_ENDPOINT:=http://localhost:9000}"
: "${MINIO_ROOT_USER:=folio_local}"
: "${MINIO_ROOT_PASSWORD:=replace_this_local_password}"
: "${S3_BUCKET_ORIGINALS:=folio-originals-private}"
: "${S3_BUCKET_READER:=folio-reader-private}"

if ! command -v mc >/dev/null 2>&1; then
  echo "MinIO Client (mc) is required. Install it from the official MinIO documentation." >&2
  exit 1
fi

mc alias set folio-local "$MINIO_ENDPOINT" "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD"
mc mb --ignore-existing "folio-local/$S3_BUCKET_ORIGINALS"
mc mb --ignore-existing "folio-local/$S3_BUCKET_READER"
mc anonymous set none "folio-local/$S3_BUCKET_ORIGINALS"
mc anonymous set none "folio-local/$S3_BUCKET_READER"

printf 'Private buckets provisioned: %s and %s\n' "$S3_BUCKET_ORIGINALS" "$S3_BUCKET_READER"
