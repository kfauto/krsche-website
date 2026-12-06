#!/usr/bin/env bash
# Git pre-commit hook (called by scripts/pre-commit-hook.sh, setup see README "Image metadata"):
# losslessly strips metadata (EXIF incl. GPS position, camera make/model/serial, timestamps,
# XMP, IPTC, comments, ...) from every staged jpg/jpeg/png/gif/webp image before it is committed.
# The colour profile (ICC) and the orientation are kept, the pixel data is not re-encoded.
#
# It works on the *staged* content (the index), not on the working tree file, so partially
# staged images and Git LFS work: the staged blob is read via the LFS smudge filter, stripped
# with exiftool and written back to the index via the clean filter. The working tree file is
# replaced with the stripped version too, unless it has unstaged changes (then only the staged
# version is stripped and a note is printed).
#
# If exiftool is missing or stripping fails, the commit is aborted (never committed unchanged).
# Can also be run manually: `npm run rm-image-metadata` (strips the currently staged images).
# Must stay compatible with bash 3.2 (macOS /bin/bash).

set -euo pipefail

# GUI git clients often run hooks with a minimal PATH; add the usual exiftool install locations.
PATH="${PATH}:/opt/homebrew/bin:/usr/local/bin"
# Treat file names as literal paths, not as glob pathspecs.
export GIT_LITERAL_PATHSPECS=1

log() { printf 'strip-image-metadata: %s\n' "$@" >&2; }
fail() {
  log "ERROR: $1" "Commit aborted so that no image is committed with its metadata." \
    "Fix the problem and commit again (see README, 'Image metadata')."
  exit 1
}

cd "$(git rev-parse --show-toplevel)"

# Staged added/modified images. -z: file names may contain spaces, umlauts, quotes, ...
# --no-renames: a renamed (and possibly changed) image shows up as added.
images=()
while IFS= read -r -d '' f; do
  case "${f}" in
    *.[jJ][pP][gG] | *.[jJ][pP][eE][gG] | *.[pP][nN][gG] | *.[gG][iI][fF] | *.[wW][eE][bB][pP]) images+=("${f}") ;;
  esac
done < <(git diff --cached --name-only -z --no-renames --diff-filter=AM)

[[ ${#images[@]} -eq 0 ]] && exit 0

if ! command -v exiftool > /dev/null 2>&1; then
  fail "'exiftool' not found in PATH (${PATH}). Install it, e.g. 'brew install exiftool' (macOS) or 'sudo apt install libimage-exiftool-perl' (Debian/Ubuntu)."
fi

tmp="$(mktemp -d "${TMPDIR:-/tmp}/strip-image-metadata.XXXXXX")"
trap 'rm -rf "${tmp}"' EXIT

for f in "${images[@]}"; do
  # Index entry: "<mode> <blob> <stage>\t<path>"
  read -r mode blob _ < <(git ls-files --stage -- "${f}") || fail "'${f}' is not in the index."
  [[ "${mode}" == "120000" ]] && continue # symlink, not an image file

  ext="${f##*.}"
  in="${tmp}/in.${ext}"
  out="${tmp}/out.${ext}"
  rm -f "${in}" "${out}"

  # Staged content; --filters runs the LFS smudge filter (pointer -> image).
  git cat-file --filters --path="${f}" "${blob}" > "${in}" || fail "could not read the staged content of '${f}'."
  # -all=: delete all metadata, --icc_profile:all: except the colour profile,
  # -tagsfromfile @ -Orientation: but copy the orientation back. Never re-encodes the image.
  exiftool -q -q -all= --icc_profile:all -tagsfromfile @ -Orientation -o "${out}" "${in}" ||
    fail "exiftool failed to strip the metadata of '${f}'."
  [[ -s "${out}" ]] || fail "exiftool produced no output for '${f}'."
  cmp -s "${in}" "${out}" && continue # nothing to strip

  # Store the stripped image (the clean filter turns it into an LFS pointer) and stage it.
  new_blob="$(git hash-object -w --path="${f}" -- "${out}")" || fail "could not store the stripped '${f}'."
  git update-index --cacheinfo "${mode},${new_blob},${f}" || fail "could not stage the stripped '${f}'."

  worktree_blob=""
  [[ -f "${f}" ]] && worktree_blob="$(git hash-object --path="${f}" -- "${f}")"
  if [[ "${worktree_blob}" == "${blob}" ]]; then
    cp "${out}" "${f}"
    log "stripped metadata from '${f}'"
  elif [[ "${worktree_blob}" == "${new_blob}" ]]; then
    log "stripped metadata from '${f}'"
  else
    log "stripped metadata from the staged version of '${f}'." \
      "  NOTE: your working tree version has unstaged changes and was left untouched (it may still contain metadata)."
  fi
done
