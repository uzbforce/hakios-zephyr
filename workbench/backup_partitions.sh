#!/usr/bin/env bash
# backup_partitions.sh - save the phone's boot-critical partitions to this machine over ADB (root).
#
# Read-only for the phone: it copies bytes from /dev/block/by-name/<part> and writes nothing there.
# Every partition is checked against the phone's own sha256sum (taken on the device).
# The files are identifiers/vendor data: firmware-extract/ is gitignored; never commit them.
#
# Usage: workbench/backup_partitions.sh [OUT_DIR]
#   OUT_DIR default: <workspace>/firmware-extract/live/backup
#
# Restore (only if a flash is ever needed; this script does NOT do it):
#   fastboot flash boot_a boot_a.img        (same for init_boot_a, vendor_boot_a, dtbo_a,
#   fastboot flash vbmeta_a vbmeta_a.img     vbmeta_a, vbmeta_system_a)
set -u
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT="${1:-$ROOT/firmware-extract/live/backup}"
ADB="${ADB:-adb}"
PARTS=(boot_a init_boot_a vendor_boot_a dtbo_a vbmeta_a vbmeta_system_a)
mkdir -p "$OUT"

if [ "$("$ADB" get-state 2>/dev/null || true)" != "device" ]; then
  echo "backup_partitions.sh: no phone in 'adb devices' (state 'device')." >&2
  exit 1
fi

fail=0
: > "$OUT/SHA256SUMS"
for p in "${PARTS[@]}"; do
  remote="/dev/block/by-name/$p"
  dev_sum="$("$ADB" exec-out "su -c 'sha256sum $remote'" 2>/dev/null | tr -d '\r' | awk '{print $1}')"
  if [ -z "$dev_sum" ] || [ "${#dev_sum}" -ne 64 ]; then
    echo "FAIL $p: no sha256 from the phone (is root granted?)" >&2
    fail=1
    continue
  fi
  "$ADB" exec-out "su -c 'cat $remote'" > "$OUT/$p.img" 2>/dev/null || true
  host_sum="$(sha256sum "$OUT/$p.img" | awk '{print $1}')"
  size="$(wc -c < "$OUT/$p.img")"
  if [ "$host_sum" = "$dev_sum" ] && [ "$size" -gt 0 ]; then
    echo "ok   $p  $size bytes  sha256 $host_sum"
    printf '%s  %s.img\n' "$host_sum" "$p" >> "$OUT/SHA256SUMS"
  else
    echo "FAIL $p: size $size, host $host_sum != device $dev_sum" >&2
    rm -f "$OUT/$p.img"
    fail=1
  fi
done

"$ADB" exec-out "su -c 'ls -l /dev/block/by-name'" 2>/dev/null | tr -d '\r' > "$OUT/by-name.txt" || true
{
  echo "zephyr partition backup, taken $(date -u +%Y-%m-%dT%H:%M:%SZ) from the running phone."
  echo "Parts: ${PARTS[*]}"
  echo "Checked with the phone's sha256sum; verify here with: (cd $OUT && sha256sum -c SHA256SUMS)"
  echo "Never commit this folder."
  echo
  echo "What is NOT here: super (1.5 GB; logical system/vendor/product), userdata, board firmware"
  echo "partitions (xbl, abl, tz, ...). We do not flash any of them; the HyperOS images in"
  echo "Documents/firmware/zephyr_global_images_OS4.0.4.0.XBUMIXM_17.0/images are the full rollback."
  echo "The phone's bootloader is unlocked (fastboot getvar unlocked: 0 = unlocked), so stock"
  echo "images can be flashed with fastboot if a flash is ever needed."
} > "$OUT/README.txt"

echo "saved to $OUT"
exit "$fail"
