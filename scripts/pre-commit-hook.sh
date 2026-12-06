#!/usr/bin/env bash
# Git pre-commit hook. Install once per clone (shared by all worktrees), see README "Image metadata":
#   cp scripts/pre-commit-hook.sh "$(git rev-parse --git-path hooks)/pre-commit"
# It only delegates to the script of the checked-out branch, so script changes need no reinstall.
# The Git LFS hooks (pre-push, post-checkout, ...) in the same directory are not affected.
script="$(git rev-parse --show-toplevel)/scripts/strip-staged-image-metadata.sh"
if [[ ! -f "${script}" ]]; then
  echo "pre-commit: ${script} not found, cannot strip image metadata. Commit aborted." >&2
  exit 1
fi
exec bash "${script}"
