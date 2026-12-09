#!/usr/bin/env bash
set -euo pipefail

usage() {
  printf 'Usage: %s [commit-message]\n' "${0##*/}"
  printf 'Commit staged changes, then push the current branch to origin.\n'
}

if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
  usage
  exit 0
fi

if [[ "$#" -gt 1 ]]; then
  usage >&2
  exit 2
fi

repo_root=$(git rev-parse --show-toplevel 2>/dev/null) || {
  printf 'Error: run this script from inside a Git repository.\n' >&2
  exit 1
}
cd "$repo_root"

branch=$(git branch --show-current)
if [[ -z "$branch" ]]; then
  printf 'Error: cannot push while HEAD is detached.\n' >&2
  exit 1
fi

if ! git remote get-url origin >/dev/null 2>&1; then
  printf 'Error: no Git remote named origin is configured.\n' >&2
  exit 1
fi

if git diff --cached --quiet; then
  if [[ -n "$(git status --porcelain)" ]]; then
    printf 'Error: there are no staged changes. Stage the files you want to commit first.\n' >&2
    printf 'Unstaged and untracked files are not changed by this script.\n' >&2
    exit 1
  fi

  if [[ "$#" -gt 0 ]]; then
    printf 'Error: a commit message was provided, but there are no staged changes.\n' >&2
    exit 1
  fi

  printf 'No staged changes; pushing any existing commits on %s.\n' "$branch"
else
  if [[ "$#" -eq 1 ]]; then
    commit_message=$1
  else
    if ! read -r -p 'Commit message: ' commit_message; then
      printf 'Error: provide a commit message as an argument or at the prompt.\n' >&2
      exit 1
    fi
  fi

  if [[ -z "$commit_message" ]]; then
    printf 'Error: commit message cannot be empty.\n' >&2
    exit 1
  fi

  if [[ -n "$(git diff --name-only)" || -n "$(git ls-files --others --exclude-standard)" ]]; then
    printf 'Only staged changes will be committed; unstaged and untracked files will remain untouched.\n'
  fi

  git commit -m "$commit_message"
fi

if ! git push --set-upstream origin "$branch"; then
  printf 'The commit remains local. Fix origin authentication and run this script again to push it.\n' >&2
  exit 1
fi
