#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means

# Stops a release whose tag isn't this commit's version, or whose commit isn't on main.
# Usage: check-tag.sh v1.2.3
set -euo pipefail

tag=$1
version=$(jq -r .version package.json)

if [[ ! $tag =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "::error::$tag isn't a version like v1.2.3"
  exit 1
fi
if [ "$tag" != "v$version" ]; then
  echo "::error::The tag is $tag, but package.json says $version"
  exit 1
fi
if ! git merge-base --is-ancestor HEAD origin/main; then
  echo "::error::$tag isn't on main"
  exit 1
fi
