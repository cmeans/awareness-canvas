#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later | Copyright (C) 2026 Chris Means

# Packs dist/ into release/awareness-canvas-<version>.tar.gz, with index.html at its
# root, and puts its SHA-256 next to it. The server refuses an archive with anything
# but plain files and folders, so this does too.
set -euo pipefail

file=awareness-canvas-$(jq -r .version package.json).tar.gz

for needed in index.html licenses; do
  if [ ! -e "dist/$needed" ]; then
    echo "::error::dist/$needed is missing: run the build first"
    exit 1
  fi
done
other=$(find dist ! -type f ! -type d)
if [ -n "$other" ]; then
  echo "::error::Not a plain file or folder: $other"
  exit 1
fi

rm -rf release
mkdir release
# The same files always give the same archive: sorted, with the commit's time and no owner.
find dist -mindepth 1 -printf '%P\0' | LC_ALL=C sort -z |
  tar --create --directory=dist --null --no-recursion --files-from=- \
    --format=ustar --mtime="@$(git log -1 --format=%ct)" --mode=u=rwX,go=rX \
    --owner=0 --group=0 --numeric-owner |
  gzip -9 -n > "release/$file"
cd release
sha256sum "$file" | tee "$file.sha256"
