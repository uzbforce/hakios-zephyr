#!/usr/bin/env bash
# capture_device.sh - read-only inventory capture of the zephyr phone over ADB.
#
# The phone must be in Android, USB debugging on, and rooted (SukiSu). Nothing on the phone
# is changed: every command only reads. It needs `adb` and `dtc` on this machine.
#
# Usage: workbench/capture_device.sh [OUT_DIR]
#   OUT_DIR default: <workspace>/firmware-extract/live
#
# Writes into OUT_DIR:
#   device-report.txt   one text file, section by section (identifiers redacted)
#   fdt.dtb             /sys/firmware/fdt of the running Android (live merged device tree)
#   live.dts            fdt.dtb decompiled with dtc
#   live-symbols.txt    the live tree's __symbols__ and aliases (short)
#   capture.err         stderr of the capture (normally empty)
#
# The report and live.dts can still contain identifiers (MAC addresses, serial numbers in
# device tree properties). Do NOT commit them to a public repository without review.
set -u

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT="${1:-$ROOT/firmware-extract/live}"
ADB="${ADB:-adb}"
DTC="${DTC:-dtc}"
mkdir -p "$OUT"

if ! command -v "$ADB" >/dev/null 2>&1; then
  echo "capture_device.sh: adb not found in PATH" >&2
  exit 1
fi
if [ "$("$ADB" get-state 2>/dev/null || true)" != "device" ]; then
  echo "capture_device.sh: no phone in 'adb devices' (state must be 'device')." >&2
  echo "  Check: USB data cable, Developer options > USB debugging, tap Allow on the phone." >&2
  exit 1
fi

echo "capturing from ADB device into $OUT ..."

cat > "$OUT/.capture-on-device.sh" <<'EOS'
echo "=== SECTION date"; date; uname -a
echo "=== SECTION build"
for p in ro.product.device ro.product.model ro.product.vendor.model ro.product.name ro.build.display.id \
         ro.build.version.release ro.build.version.security_patch ro.vendor.build.security_patch \
         ro.boot.hardware ro.hardware ro.board.platform ro.soc.manufacturer ro.soc.model \
         ro.boot.slot_suffix ro.boot.verifiedbootstate ro.boot.flash.locked ro.boot.hwc ro.boot.hwlevel \
         ro.boot.product.hardware.sku ro.boot.product.vendor.sku ro.miui.ui.version.name ro.mi.os.version.name \
         ro.hardware.wlan.chip ro.hardware.wlan.vendor; do
  echo "$p=$(getprop $p)"
done
echo "=== SECTION getprop"; getprop | sort
echo "=== SECTION cmdline"; cat /proc/cmdline
echo "=== SECTION cpuinfo"; cat /proc/cpuinfo
echo "=== SECTION meminfo"; head -12 /proc/meminfo
echo "=== SECTION soc0"
for f in /sys/devices/soc0/*; do
  [ -f "$f" ] && echo "$(basename "$f")=$(cat "$f" 2>/dev/null)"
done
echo "=== SECTION block"
ls -l /dev/block/by-name 2>/dev/null
echo "--- /proc/partitions"; cat /proc/partitions
echo "=== SECTION dt-model"
cat /proc/device-tree/model 2>/dev/null; echo
cat /proc/device-tree/compatible 2>/dev/null | tr '\0' ' '; echo
echo "--- /proc/device-tree children:"; ls /proc/device-tree/ 2>/dev/null | tr '\n' ' '; echo
echo "=== SECTION kgsl"
for f in gpu_model gpu_available_frequencies gpu_clock min_gpuclk max_gpuclk \
         gpu_busy_percentage devfreq/cur_freq devfreq/min_freq devfreq/max_freq \
         devfreq/available_frequencies devfreq/governor; do
  p="/sys/class/kgsl/kgsl-3d0/$f"
  [ -r "$p" ] && echo "$p: $(cat "$p" 2>/dev/null)"
done
echo "--- kgsl-3d0 files:"; ls /sys/class/kgsl/kgsl-3d0 2>/dev/null | tr '\n' ' '; echo
echo "--- kgsl-3d0/devfreq:"; ls /sys/class/kgsl/kgsl-3d0/devfreq 2>/dev/null | tr '\n' ' '; echo
echo "=== SECTION display"
ls /sys/class/graphics 2>/dev/null | tr '\n' ' '; echo
for f in /sys/class/graphics/fb0/virtual_size /sys/class/graphics/fb0/bits_per_pixel \
         /sys/class/graphics/fb0/stride /sys/class/graphics/fb0/name \
         /sys/class/backlight/*/max_brightness /sys/class/backlight/*/brightness \
         /sys/class/backlight/*/type; do
  [ -r "$f" ] && echo "$f: $(cat "$f" 2>/dev/null)"
done
echo "--- SurfaceFlinger:"; dumpsys SurfaceFlinger 2>/dev/null | grep -iE 'activeMode|DisplayDeviceInfo|resolution|refreshRate|colorMode' | head -20
echo "--- dumpsys display:"; dumpsys display 2>/dev/null | grep -iE 'mBaseDisplayInfo|real [0-9]|DisplayDeviceInfo' | head -12
echo "=== SECTION input"; cat /proc/bus/input/devices
echo "=== SECTION touch-props"
getprop | grep -iE 'touch|focal|synap|goodix|fts|panel|display|dsi|wlan|wifi|wcn|bluetooth|finger|fod|sensor|nfc' | sort
echo "=== SECTION modules"
echo "--- vendor_dlkm:"; ls /vendor_dlkm/lib/modules 2>/dev/null | sort | tr '\n' ' '; echo
echo "--- vendor/lib/modules:"; ls /vendor/lib/modules 2>/dev/null | sort | tr '\n' ' '; echo
echo "--- system_dlkm:"; ls -R /system_dlkm/lib/modules 2>/dev/null | tr '\n' ' '; echo
echo "=== SECTION firmware"
echo "--- /vendor/firmware:"; ls /vendor/firmware 2>/dev/null | sort | tr '\n' ' '; echo
echo "--- /vendor/firmware_mnt/image:"; ls /vendor/firmware_mnt/image 2>/dev/null | sort | tr '\n' ' '; echo
echo "--- /vendor/firmware/wlan:"; ls -R /vendor/firmware/wlan 2>/dev/null | head -80
echo "--- /vendor/etc/wifi:"; ls /vendor/etc/wifi 2>/dev/null | sort | tr '\n' ' '; echo
echo "=== SECTION audio"
echo "--- /proc/asound/cards:"; cat /proc/asound/cards 2>/dev/null
echo "--- mixer:"; grep -iE 'wcd|bolero|aw882|tfa|wsa|swr' /proc/asound/cards 2>/dev/null | head -10
echo "=== SECTION sensors"
dumpsys sensorservice 2>/dev/null | grep -iE '^ *[0-9]+\)|sensor|accel|mag|prox|light|gyro' | head -40
echo "=== SECTION mounts"
mount | grep -E 'vendor|firmware|persist|modem|logdump|super|by-name' | head -25
echo "=== SECTION logdump"
ls -l /dev/block/by-name/logdump 2>/dev/null
echo "=== SECTION dmesg"
dmesg 2>/dev/null | grep -iE 'kgsl|adreno|gpu|dsi|panel|mdss|touch|focal|synaptics|goodix|wcn|cnss|icnss|wlan|ufs|ufshcd|tsens|cpufreq|osm|wcd937|swr|pm6125|pmi632|smmu|ramoops|fdt|bootconfig' | head -300
echo "=== SECTION end"; echo done
EOS

# SukiSu's `su -c 'sh -s'` starts an interactive shell and does not read a script on stdin
# (hung on 2026-12-30). Push the script and run it by path instead, then remove it.
REMOTE="/data/local/tmp/hakios-capture.sh"
if "$ADB" push "$OUT/.capture-on-device.sh" "$REMOTE" > /dev/null 2> "$OUT/capture.err"; then
  "$ADB" shell "su -c 'sh $REMOTE'" > "$OUT/device-report.raw.txt" 2>> "$OUT/capture.err" || true
  "$ADB" shell "rm -f $REMOTE" > /dev/null 2>&1 || true
else
  echo "capture_device.sh: adb push failed" >&2
fi
rm -f "$OUT/.capture-on-device.sh"

if ! grep -q '=== SECTION end' "$OUT/device-report.raw.txt" 2>/dev/null; then
  echo "capture_device.sh: the on-phone script did not finish. Is 'su' granted to 'adb shell' (SukiSu)?" >&2
  echo "  stderr is in $OUT/capture.err, the partial output in $OUT/device-report.raw.txt" >&2
  exit 1
fi

# Keep the identifiers out of the saved report (serial numbers, IMEI, MAC addresses).
sed -E \
  -e 's/^(ro\.(serialno|boot\.serialno|boot\.wifimacaddr|boot\.btmacaddr|boot\.imei|boot\.meid|boot\.oem_unlock_code)[^=]*)=.*/\1=<redacted>/' \
  -e 's/^(Serial[[:space:]]*:).*/\1 <redacted>/' \
  -e 's/^(\[ro\.(serialno|boot\.serialno|boot\.wifimacaddr|boot\.btmacaddr|boot\.imei|boot\.meid)[^]]*\]): \[.*\]/\1: [<redacted>]/' \
  "$OUT/device-report.raw.txt" | tr -d '\r' > "$OUT/device-report.txt"
rm -f "$OUT/device-report.raw.txt"

# The live merged device tree (base + selected overlays), straight from the kernel.
"$ADB" exec-out "su -c 'cat /sys/firmware/fdt'" > "$OUT/fdt.dtb" 2>> "$OUT/capture.err" || true
if [ -s "$OUT/fdt.dtb" ]; then
  if command -v "$DTC" >/dev/null 2>&1; then
    "$DTC" -I dtb -O dts -o "$OUT/live.dts" "$OUT/fdt.dtb" 2>/dev/null || echo "capture_device.sh: dtc failed on fdt.dtb" >&2
  else
    echo "capture_device.sh: dtc not found; fdt.dtb saved but live.dts not made" >&2
  fi
  "$DTC" -I dtb -O dts "$OUT/fdt.dtb" 2>/dev/null | awk '
    /__symbols__ \{/ {p=1} /aliases \{/ {p=1} p {print} p && /^\t\};/ {p=0}' > "$OUT/live-symbols.txt" 2>/dev/null || true
else
  echo "capture_device.sh: no /sys/firmware/fdt (empty); live.dts skipped" >&2
fi

echo "done:"
echo "  $OUT/device-report.txt"
[ -s "$OUT/fdt.dtb" ] && echo "  $OUT/fdt.dtb ($(wc -c < "$OUT/fdt.dtb") bytes)"
[ -s "$OUT/live.dts" ] && echo "  $OUT/live.dts ($(wc -l < "$OUT/live.dts") lines)"
echo "Review before sharing: device-report.txt and live.dts can hold identifiers."
