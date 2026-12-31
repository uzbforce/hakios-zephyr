#!/usr/bin/env bash
# capture_fastboot.sh - read-only inventory of the phone in fastboot (bootloader) mode.
# Writes fastboot-getvar.txt and fastboot-device-info.txt into OUT_DIR (default firmware-extract/live).
# It never flashes, erases or reboots anything.
set -u
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT="${1:-$ROOT/firmware-extract/live}"
FB="${FASTBOOT:-fastboot}"
mkdir -p "$OUT"

if ! command -v "$FB" >/dev/null 2>&1; then
  echo "capture_fastboot.sh: fastboot not found in PATH" >&2
  exit 1
fi
if ! "$FB" devices 2>/dev/null | grep -q fastboot; then
  echo "capture_fastboot.sh: no phone in fastboot mode ('fastboot devices' is empty)." >&2
  echo "  Power off, then hold Power + Volume Down. Nothing is changed by this script." >&2
  exit 1
fi

"$FB" getvar all > "$OUT/fastboot-getvar.txt" 2>&1 || true
{
  echo "=== fastboot devices"; "$FB" devices 2>&1
  echo "=== oem device-info"; "$FB" oem device-info 2>&1
  echo "=== current-slot"; "$FB" getvar current-slot 2>&1
  echo "=== product"; "$FB" getvar product 2>&1
  echo "=== unlocked"; "$FB" getvar unlocked 2>&1
  echo "=== hw-revision"; "$FB" getvar hw-revision 2>&1
} > "$OUT/fastboot-device-info.txt" 2>&1

echo "wrote $OUT/fastboot-getvar.txt and $OUT/fastboot-device-info.txt"
echo "Note: getvar output can include serial numbers. Do not commit it without review."
