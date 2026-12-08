#!/usr/bin/env bash

# Vercel's ignore command skips on exit 0 and builds on any other exit.
previous=${VERCEL_GIT_PREVIOUS_SHA:-}
if [[ ${VERCEL_ENV:-} != preview || ! $previous =~ ^[0-9a-f]{40}$ ]]; then
  exit 1
fi

root=$(git rev-parse --show-toplevel) || exit 1
git -C "$root" cat-file -e "$previous^{commit}" 2>/dev/null || exit 1

# Compare with the last successful deployment so an earlier skipped build
# cannot hide a change. Every path except repository documentation can build.
if git -C "$root" diff --quiet "$previous" HEAD -- . \
  ':(exclude)docs/**' ':(exclude)README.md' ':(exclude)CONTRIBUTING.md' ':(exclude)AGENTS.md'
then
  exit 0
fi
exit 1
