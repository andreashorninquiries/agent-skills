#!/usr/bin/env bash
# Fetch the ONDE Single Source of Truth (the YAML class definitions).
#
# The conformance checker validates against these files rather than against a
# hand-written copy of the rules, so the checker is always as current as the
# specification itself. Run once before the training.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
target="$here/.onde-spec"

if [ -d "$target/.git" ]; then
  echo "updating $target"
  git -C "$target" pull --ff-only
else
  echo "cloning COFREND/ONDE-format into $target"
  git clone --depth 1 https://github.com/COFREND/ONDE-format.git "$target"
fi

echo
echo "class definitions: $target/class_definitions ($(ls "$target/class_definitions" | wc -l | tr -d ' ') classes)"
echo "specification:     $target/specification/overview.md"
echo "                   $target/specification/data_model.md"
