#!/usr/bin/env bash
# Publish the committed HEAD to a Hugging Face Docker Space (free, no card needed).
# Usage: scripts/deploy-hf.sh <hf-user>/<space-name>
# A Space needs a README.md with a YAML header; it is added to a throwaway copy, so the
# GitHub README stays clean. Log in with an HF access token (write) when git asks for a password.
set -euo pipefail
space="${1:?usage: scripts/deploy-hf.sh <hf-user>/<space-name>}"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
git archive HEAD | tar -x -C "$tmp"
{
  printf -- '---\ntitle: Phantom Pipes\nemoji: 👻\ncolorFrom: gray\ncolorTo: green\nsdk: docker\napp_port: 7860\nlicense: mit\n---\n\n'
  cat "$tmp/README.md"
} > "$tmp/README.new" && mv "$tmp/README.new" "$tmp/README.md"
cd "$tmp"
git init -q -b main
git add -A
git -c user.name=deploy -c user.email=deploy@localhost commit -q -m "Deploy Phantom Pipes"
git push --force "https://huggingface.co/spaces/${space}" main
