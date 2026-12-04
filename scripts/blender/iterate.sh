#!/usr/bin/env bash
# Rebuild clips, render previews and tile them into one sheet.
# usage: scripts/blender/iterate.sh NAME [--frames N] [--views side,quarter] CLIP[@F+F] ...
set -e
cd "$(dirname "$0")/../.."
B="${BLENDER:-/c/Program Files/Blender Foundation/Blender 5.3/blender.exe}"
name="$1"; shift
here="$(pwd -W 2>/dev/null || pwd)"
"$B" -b assets/processed/cat-rig.blend --python-exit-code 9 --python scripts/blender/reanimate.py -- "$here" --no-export 2>&1 | grep -E "Error|Traceback|line [0-9]" || true
rm -rf "work/qp-$name"
"$B" -b assets/processed/cat-rig.blend --python-exit-code 9 --python scripts/blender/quick_preview.py -- "$here/work/qp-$name" "$@" 2>&1 | grep -E "Error|Traceback|line [0-9]" || true
python scripts/blender/sheet.py "work/qp-$name" "work/$name.png" "${SCALE:-.6}"
