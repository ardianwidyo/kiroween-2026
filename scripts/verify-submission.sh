#!/usr/bin/env bash
# Pre-submission sanity checks for Kiroween 2026 rules.
set -u
fail=0
ok()  { printf '  \033[32m✔\033[0m %s\n' "$1"; }
bad() { printf '  \033[31m✘\033[0m %s\n' "$1"; fail=1; }

echo "Kiroween submission checks"
[ -d .kiro ] && ok ".kiro/ exists at repo root" || bad ".kiro/ missing at repo root"
if git check-ignore -q .kiro 2>/dev/null || git check-ignore -q .kiro/specs/README.md 2>/dev/null; then
  bad ".kiro/ is git-ignored (disqualification risk)"
else
  ok ".kiro/ is not ignored"
fi
[ -n "$(git ls-files .kiro 2>/dev/null)" ] && ok ".kiro/ is committed" || bad ".kiro/ has no committed files"
for d in steering specs hooks; do
  [ -n "$(ls -A .kiro/$d 2>/dev/null)" ] && ok ".kiro/$d has content" || bad ".kiro/$d is empty"
done
[ -f LICENSE ] && grep -qi "MIT License" LICENSE && ok "MIT LICENSE present" || bad "LICENSE missing"
remote=$(git remote get-url origin 2>/dev/null || true)
case "$remote" in *github.com*) ok "origin is GitHub ($remote)";; *) bad "origin is not a GitHub remote";; esac
first=$(git log --reverse --format=%cs 2>/dev/null | head -1)
[ -n "$first" ] && [[ "$first" > "2026-10-29" ]] && ok "first commit $first is inside the Submission Period" || bad "first commit date '$first' looks outside the Submission Period"
exit $fail
