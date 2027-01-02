# Test matrix and phone-run runbook

Last updated: 2026-12-31. Sources: `upstream/hakios-xnu-kernel/Documentation/{porting,boot-args,images}.md`,
`build.config.bench`, `./bench` headers.

## Rules for every phone run

1. **RAM only.** Start with `fastboot boot …` / `./bench run` / `tools/opencore.sh boot <EFI>`. No
   `fastboot flash`, no `erase`, no `format`. Do not use the OpenCore `save` profile and never pass
   `ufs_write=1` while testing.
2. Rollback: hold Power ~15 s (or `fastboot reboot`); Android boots again. No data is lost. The
   boot chain may write a small log to the `logdump` partition; that is expected.
3. Battery > 50 %. Have the stock image copies at `Documents/firmware/...` at hand.
4. One variable at a time. Record: date/time, git commit of kernel/loader, board package hash,
   defconfig/boot args, what was on the screen (photo), where the log is (`logs/…`), result.
5. Red screen (OpenDuet fault) = stop, photograph the text, reboot, debug on QEMU/host first.
6. No screen change and no USB/ADB after ~20 s = hang: hold Power ~15 s, note the phase.

## 0. Host-only checks (no phone)

| Check | Command (in `upstream/hakios-xnu-kernel` unless noted) | Passing means |
| --- | --- | --- |
| Loader builds | `make loader` | `arch/arm64/boot/loader.efi` rebuilt without warnings |
| Board package valid | `tools/device.py add --from ../../ports/hakios-device-zephyr` then `tools/boards.py check` | no reasons printed, exit 0 |
| Board next steps | `tools/boards.py status zephyr` / `tools/boards.py doctor zephyr` | lists features and remaining `TO FILL IN`; doctor exits 0 only when check passes |
| Board vs live tree | `tools/boards.py compare zephyr --dts ../../firmware-extract/live/live.dts` | every value `same`, differences are understood |
| Kernel builds | `. ../../workbench/env.sh` then `kernel/build.sh -j8` (or with `XNU_CPU_FLAGS=…`) | `build.sh: kernel: … (bytes), linked with cctools's tools` |
| Upstream checks | `make boards-check`, `make kconfig-check`, targeted `workbench/*_test` | pass (see `PORTING_STATUS.md` for the two known upstream `make check` failures) |
| Kernel in QEMU | `QEMU_MEMORY=4G make qemu` | kernel boots to its first process; its tests pass |
| OpenDuet chain in QEMU | `tools/opencore.sh qemu <EFI> --duet` | OpenDuet → loader → kernel on QEMU `virt` |
| ARMv8.0 on QEMU | `QEMU_CPU=cortex-a72 QEMU_MEMORY=4G make qemu` | only after G1 is solved: kernel boots on a v8.0 CPU |

## 1. HakiOS `./bench` defconfigs (phone)

From `Documentation/porting.md` §5 and `./bench`:

| Defconfig | What it runs | When to use on zephyr |
| --- | --- | --- |
| `phone_first` | One core, every hardware feature off, console on the screen, failures described | **Phase 4**: first kernel run on the A73 |
| `phone_look` | Every "look only" driver level (clocks, thermal, cpufreq, buttons, battery, …), all cores, GPU/Wi-Fi/sound off | After first boot; compare with Android values |
| `phone_metal` | `phone_look` + GPU, Metal, Wi-Fi | After the A610v2 GPU driver exists |
| `phone_ufs_check` | Reads partitions through the kernel's own UFS driver and compares every byte with the loader's reads (`ufs: native check:` lines) | Before `phone_perf`; `DIFFERENT` or `STOP` = do not continue |
| `phone_perf` | Clocks + kernel UFS driver (`ufs_native=1`) | Only after `phone_ufs_check` passes |
| `phone_bt` | `phone_metal` + `bt=2` (controller handed to `bluetoothd`) | When BT exists; test with Settings switch |
| `phone_ufs_bench` | UFS read throughput with 1–31 reads in flight, back to loader | Optional, after UFS works |

Typical use:

```sh
cd upstream/hakios-xnu-kernel
. ../../workbench/env.sh
BENCH_BOARD=zephyr BENCH_DEFCONFIG=phone_first ./bench run   # then: ./bench log, make logcheck
BENCH_BOARD=zephyr BENCH_DEFCONFIG=phone_look ./bench run
```

`BENCH_BOARD=zephyr make ready` checks the host-side prerequisites before the phone is connected.
`bench` refuses a phone whose `fastboot getvar product` is not the board's `boot { fastboot-product }`.

## 2. Boot arguments relevant to zephyr (`Documentation/boot-args.md`)

| Argument | Levels / values | Meaning / what to look for |
| --- | --- | --- |
| `cpus=N` | 1, 2, 4 | kernel starts on boot core and takes the next N-1 cores from the loader's list; start with 1, end with 4 (A73s only) |
| `bootcpu=N` | 0–7 (loader argument, not kernel) | loader wakes MPIDR of core N and runs the kernel there while UEFI stays on the boot core; N=4 → A73 core 0 (`0x100`) with cluster-aware layout |
| `cpumask=M` | bitmask by position in the list | select specific cores later |
| `small_cores=` | mask | handled by the platform `small-cores`; A53s stay parked |
| `gpu=1` / `metal=1` | 0/1 | GPU driver steps / Metal user space; needs a working A610v2 driver first |
| `fb_scan=1`, `fb_hz=120` | | command-mode panel scan sync; zephyr panels are video mode → probably not applicable; frames are drawn on a timer |
| `backlight=1`, `backlight=2` | 1 read-only, 2 apply | needs `clocks { }` offsets + `backlight { type = "dcs" }` |
| `thermal=1`, `thermal=2` | 1 read, 2 limit (normal image uses 0) | TSENS read / limiter; `th_trip=N th_clear=N th_critical=N` (tenths of a degree), `th_period_ms=N`; floors from board `thermal { }` |
| `cpufreq=1` | | log `cpufreq: group N …: row A -> B …, NNNN MHz` |
| `ddr=1`, `ddr=2` | | RPMh memory bandwidth vote |
| `buttons=1` | | log PMIC arbiter version, keys found, each press/release |
| `touchscreen=-1`, `touchscreen=1` | -1 read only, 1 full (normal image uses 1) | touch driver; `fts_trace=1` logs first decoded touches, `fts_spi_hz=N` overrides SPI rate (1–12 MHz), `touch_flip` mirrors axes |
| `sensors=1`, `sensors=2` | 1 identity, 2 sample at 104 Hz | only for the AP-I2C IMU drivers (may not apply to zephyr's sensor DSP) |
| `wifi=1` | | Wi-Fi driver log; needs the WCN3950 driver |
| `bt=-1`, `bt=1`, `bt=2` | -1 inspect, 1 identify, 2 hand to Darwin | Bluetooth bring-up |
| `adsp=1` | | audio DSP services |
| `modem=1` | | modem driver (SM7325-tied today) |
| `ufs=2`, `ufs_native=1` | | kernel's own UFS driver (after `phone_ufs_check`) |
| `rtc=0` | 0 leaves RTC alone (default) | read-only RTC status is printed when enabled |
| `var_apfs=1` | | RAM data volume (default when no `storage { }`); **keep the default while testing** |
| `otg=N` | nonzero | USB OTG host mode (keyboard/mouse); normal image uses `otg=3` |
| `usb=N` | 0/absent off, 1 probe only, 2 start gadget | DWC3 CDC-ECM device mode (`ue0` 192.168.7.2/24). **Never set `usb` together with `otg`**: both nonzero starts neither USB mode |
| `usblog=0` | default on | turns off the UDP console log on 192.168.7.1:5140 |
| `usbshell=0` | default on | turns off the raw console shell on 192.168.7.2:2323 |
| `usb_debug=1` | default off | per-event `usbdev:` log lines for device mode |

Never on zephyr without a deliberate decision: `ufs_write=1`, the `save` profile, any storage
`storage { }` section (none exists in the draft package).

## 2a. USB debugging test (device mode, RAM only)

1. Put `usb=2` in the test image's boot args **instead of** `otg=3` (do not keep both); keep
   `touchscreen=1` if you want touch. For a self-returning test, add `loader_return_after=90
   return_fast=1`.
2. Boot with `fastboot boot`; connect the phone to the host with a data-capable USB cable.
3. On the host (Linux `cdc_ether`): allow the firewall on the new USB interface, then run
   `sudo workbench/usbdebug.sh net` once (sets 192.168.7.1/24) and check ping 3/3 to 192.168.7.2.
4. `workbench/usbdebug.sh log logs/usbdev-udp.log` captures the live console (UDP 5140);
   `workbench/usbdebug.sh shell` connects to the raw console shell (TCP 2323). Test commands:
   `ls /`, `echo TEST`, `ps`.
5. Expected: `usbdev: started with usb=2`, `usbdev: ue0 192.168.7.2/24 up`, `usbdev: shell listening
   on 192.168.7.2:2323`; no `usbdev: event` lines unless `usb_debug=1`; ping 3/3; shell commands
   return console output. With `usb=` and `otg=` both set, expect the conflict message and no USB.
6. Restore the normal `otg=3 touchscreen=1` config after the test, and remove the temporary
   firewall rule.

## 3. Expected log lines, phase by phase

| Phase | Look for | Meaning |
| --- | --- | --- |
| 3 (OpenDuet) | screen stripes white/blue/green/yellow; OpenDuet text lines | OpenDuet started, read the DTB, mapped RAM, copied payload, started loading |
| 3 (loader) | `display 1080x2396 at 0x…` (or the live panel size), `platform zephyr` | framebuffer found and matches `loader { fb-base }` |
| 4 (kernel) | `board: zephyr (Xiaomi Redmi Note 17 4G, sm6225): cpufreq-epss buttons-pmic touch-ft3683g` (early boots used fewer features) | kernel found its board row (`/chosen/darwin-board`) |
| 4 (kernel) | `MiniIOMobileFramebuffer: display … on a panel of …` | UEFI framebuffer became the display |
| 5 | launchd, then SpringBoard drawn in software | Darwin user space is up |
| 6 `buttons=1` | `buttons: PMIC arbiter version 0x…`, key peripheral lines, press/release | PMIC arbiter + keys work (verified on phone: `0x50010000`, PM6125 power-on block + GPIO5, key events in `logs/live-probe-1.txt`) |
| 6 `thermal=1` | `thermal: zephyr: trip 70.0 C, clear 62.0 C, critical 95.0 C; the groups at rows …`; `thermal: hottest sensor NN.N C (thermal=1: looking only)` | TSENS works (verified on phone: `30.7–31.1 C`, matching Android `cpu-1-3` `31.1 C` before the test; `logs/thermal-run1-raw.txt`) |
| 6 `cpufreq=1` | `cpufreq: group 0/1 …: row A -> B …, NNNN MHz` | OSM cpufreq works (verified: group 0 row 4 -> 6 at 1900 MHz, loop 34 -> 49) |
| 6 `backlight=1/2` | `backlight: dcs: DSI controller at …: version 2.x … (on, …)`; `NOT SENT` = wrong controller/mode | DCS brightness works (verified: DSI 0x5e94000 version 2.4; `backlight=2` sent and restored 265, visible change not checked) |
| 6 `touchscreen=1` | `fts: FT3683G ID 0x5572`, firmware `0x33`, `actual SPI 9600000 Hz`, `touchscreen ready, 1079x2395, ten contacts`; with `fts_trace=1`: `fts: finger 0 DOWN at x,y` | FT3683G touch works (verified on phone: five decoded touch-down events, no rejected reports, `logs/touch-run4-raw.txt`; shell `input` program not run) |
| 6 `gpu=1` | `adreno: a610: NAME: Adreno 610 v2 (chip 0x6010001)`, `powered: RBBM_STATUS 0x1, gfx3d 300 MHz`, `zap shader loaded through TrustZone`, `CP up: ME_INIT, SET_SECURE_MODE 0, fence word 0xa6100001 written through the SMMU`, `GPU STARTED`, `stopped again after the self-test` | A610v2 GPU bring-up self-test works (verified on phone: `logs/gpu-a610-run5-raw.txt`, firmware in RAM disk `/fw/`; no Metal yet) |
| 6 `phone_ufs_check` | `ufs: native check:` all match | kernel UFS driver reliable |
| 6 `usb=2` | `usbdev: ue0 192.168.7.2/24 up`; `usbdev: shell listening on 192.168.7.2:2323`; host ping to 192.168.7.2 works | USB device console channel works (not ADB protocol) |

## 4. Android comparison commands (for `phone_look` data)

Run while Android is booted (normal adb shell; root only where needed):

| What | Command | Compare with |
| --- | --- | --- |
| Thermal | `dumpsys thermalservice` or `for z in /sys/class/thermal/thermal_zone*; do echo $z $(cat $z/type) $(cat $z/temp); done` | `thermal=1` hottest sensor |
| CPU freq | `for c in /sys/devices/system/cpu/cpu[0-7]; do echo $c $(cat $c/cpufreq/scaling_cur_freq) $(cat $c/cpufreq/cpuinfo_max_freq); done` | `cpufreq=1` rows (max frequencies: read live from `cpuinfo_max_freq`) |
| GPU | `cat /sys/class/kgsl/kgsl-3d0/gpu_available_frequencies; cat /sys/class/kgsl/kgsl-3d0/gpu_model` | `gpu=1` speeds |
| Battery | `dumpsys battery` | `battery=1` state of charge |
| Backlight | `cat /sys/class/backlight/*/max_brightness` and `brightness` | `backlight { max }` |
| Touch | `getevent -pl` (names of input devices) | touch driver identity |
| Wi-Fi | `dumpsys wifi | grep -E 'mWifiInfo|SSID|MacAddress'` | `wifi=1` log |
| RTC | `date`, `dumpsys alarm | grep -i rtc` | `hw.rtc_seconds` |

(Read-only; `dumpsys` may need root for some sections.)

## 5. Phone-run record sheet (copy for each run)

```
Date/time:
Kernel commit:            (git -C upstream/hakios-xnu-kernel rev-parse --short HEAD; plus local diff)
Loader build:             (sha256 of loader.efi)
Package:                  (ports/hakios-device-zephyr commit/hash; live-derived or draft?)
Defconfig / boot args:
Phone state:              (battery %, slot, build)
What was on screen:       (photo name in logs/photos/)
Log file:                 (logs/…)
Result:                   (pass / fail at step)
Notes / next action:
```

## 5a. Recorded phone runs (2026-12-31, redacted)

| Item | Live capture | live1: backlight probe + keys + cpufreq | live2: backlight write |
| --- | --- | --- | --- |
| Date/time | 2026-12-31, ~19:17 local | 2026-12-31, ~19:31 local | 2026-12-31, ~19:36 local |
| Kernel commit | n/a (Android 17 build `CP2A.260605.016`, kernel 5.15.211) | local live-package kernel, published as `7d6266cb` (built before the commit) | same kernel, published as `7d6266cb` |
| Loader build | n/a | existing `mivendor` EFI loader (unchanged) | existing `mivendor` EFI loader (unchanged) |
| Package | live capture only | live update, published as `a7cc28d` | live update, published as `a7cc28d` |
| Boot args | n/a | `-v cpus=1 console_screen=1 console_scale=2 launchd_unsecure_cache=1 thermal=0 bootcpu=4 otg=3 backlight=1 buttons=1 cpufreq=1 loader_return_after=45 return_fast=1` | `-v cpus=1 console_screen=1 console_scale=2 launchd_unsecure_cache=1 thermal=0 bootcpu=4 otg=3 backlight=2 loader_return_after=35 return_fast=1` |
| Phone state | Android 17, 4 GB SKU, slot a, unlocked | same; RAM-only `fastboot boot` | same; RAM-only `fastboot boot` |
| Screen | n/a | not photographed; auto-return followed | not photographed; brightness change not visually checked; auto-return followed |
| Log file | `firmware-extract/live/*` (gitignored) | `logs/live-probe-1.txt` | `logs/live-probe-2.txt` |
| Result | pass: `live.dts` 17,598 lines; 36 package values same, 0 differ | pass: board `cpufreq-epss buttons-pmic`; cpufreq group 0 row 4 -> 6 at 1900 MHz (loop 34 -> 49); PMIC arbiter `0x50010000`, PM6125 channels 141/151, key events; DSI 0x5e94000 v2.4 ctrl 0x1f7 (on, video, command) | pass: DCS 5..4095, 2 bytes MSB first, video; no `NOT SENT`; run end restored 265 |
| Notes / next | live values synced to package; open items in inventory §16 | normal args restored after tests; `display-scan` still off | normal args restored; `boot.img` repacked with `otg=3` only |

### SMP test boots (`cpus=4`)

| Item | live3: old core order | live4: same-cluster order |
| --- | --- | --- |
| Date/time | 2026-12-31, ~19:52 local | 2026-12-31, ~20:00 local |
| Kernel / loader | kernel `7d6266cb`; old loader (numeric-distance core order) | kernel `7d6266cb`; `dad39370` loader (built before the commit) |
| Package | `a7cc28d` | `a7cc28d` |
| Boot args | `-v cpus=4 console_screen=1 console_scale=2 launchd_unsecure_cache=1 thermal=0 bootcpu=4 otg=3 loader_return_after=35 return_fast=1` | same |
| Log file | `logs/live-probe-3-smp.txt` | `logs/live-probe-4-smp2.txt` |
| Result | bug found: loader listed core 3 (A53) before the fourth A73; `CPU_ON` started MPIDR 0x101, 0x3, 0x102; `GenericARMPE: all 4 processors are running (RRRR)` | pass: loader list `100 101 102 103 3 2 1`; `CPU_ON` started MPIDR 0x100, 0x101, 0x102, 0x103; all 4 processors running (RRRR); auto-return saved the log |
| Notes / next | fixed in loader `arch/arm64/boot/src/run.c` (same-cluster cores first) | normal `cpus=1` args restored; `make loader`, `boards_test` (101), `loader_boot_test` pass; normal `boot.img` repacked |

### Touch test boots (`touchscreen`, 2027-01-01)

| Item | look-only | run 2: ID ready, old decoder | run 4: pv2 pass |
| --- | --- | --- | --- |
| Kernel / package | local touch work (published `f4475521` / `c173d22`) | same | same |
| Boot args | normal args with `touchscreen=-1 loader_return_after=35 return_fast=1` | `... otg=3 touchscreen=1 loader_return_after=35 return_fast=1` | `... otg=3 touchscreen=1 fts_trace=1 loader_return_after=35 return_fast=1` |
| Log file | `logs/touch-look-raw.txt` | `logs/touch-run2-raw.txt` | `logs/touch-run4-raw.txt` |
| Result | pass: logged pin/vote/clock/supply state without starting touch | pass: `FT3683G ID 0x5572`, firmware `0x33`, GENI 9.6 MHz, `touchscreen ready, 1079x2395, ten contacts`; old FT3658U decoder decoded no touches | pass: five decoded `pv2` touch-down events, no rejected reports; shell prompt visible; earlier first full boot had ID `0x0000` until `tlmm.h` set EGPIO enable bit 12 |
| Notes / next | fixed unpowered GPIO111 with EGPIO bit-12 enable | switched to vendor `pv2` report layout (4-byte header, 8-byte records, 16-bit 1/16-pixel coords) and accepted 84-byte idle report | normal args now include `touchscreen=1` (`boot.img` repacked); host checks `boards.py check`/`doctor`/`status`, 101 `boards_test` cases, focused touch tests, build and `verify.sh` pass; `input` program not run |

### Thermal test boots (`thermal`, 2027-01-01)

| Item | run 1: read only | run 2: limiter with temporary trip |
| --- | --- | --- |
| Kernel / package | local thermal work (board `thermal { floor-mhz = <1000 1100>; }`) | same |
| Boot args | `... thermal=1 bootcpu=4 otg=3 touchscreen=1 loader_return_after=35 return_fast=1` | `... thermal=2 cpufreq=1 th_trip=250 th_clear=200 bootcpu=4 otg=3 touchscreen=1 loader_return_after=35 return_fast=1` |
| Log file | `logs/thermal-run1-raw.txt` | `logs/thermal-run2-raw.txt` |
| Result | pass: init rows `4 0`, floors `3 0`; hottest `30.7–31.1 C` over 40 s; Android hottest zone before test `cpu-1-3` `31.1 C` | pass: group 0 row `4 -> 6` (1900 MHz, loop 40 -> 49); held back `1 -> 2 -> 3 of 3` (rows `5 -> 4 -> 3`); `at the run's end: the groups back at rows 6 0` |
| Notes / next | `thermal=1` read only, no rows written; normal image keeps `thermal=0` | low thresholds were test-only; normal `thermal=0` args restored, `boot.img` repacked; board check and 101 `boards_test` cases pass |

### UFS native test boots (`ufs`, 2027-01-01)

| Item | runs 3–5: mapping fixed, compare mismatch | run 6: pass |
| --- | --- | --- |
| Kernel / loader | local UFS work (`ufshc.c` UCD page mapping) | plus loader `logstore.c` separate log read-back buffer |
| Boot args | `... ufs=2 ufs_native=1 ufs_native_check=1 loader_return_after=120 return_fast=1` | same |
| Log file | `logs/ufs-run3-raw.txt`, `logs/ufs-run4-raw.txt`, `logs/ufs-run5-raw.txt` | `logs/ufs-run6-raw.txt` |
| Result | native driver read 604 reads, 0 errors, 153 MB before a byte mismatch; mismatches at 4 MiB offsets on `modem_a` (loader `2b 2d...` log bytes vs native/Android data) | pass: `ufs: native check done: 37 spans, 481501184 bytes, 0 NOT THE SAME, 0 failed reads`; loader 5127 ms, native 1819 ms; native 1,854 reads, 0 errors, 481,525,760 bytes |
| Notes / next | fixed UEFI slot-0 descriptor page map in `ufshc.c` and loader live-log read-back buffer in `logstore.c` | normal `ufs` test args removed, `boot.img` repacked; host `uefi_descriptor_elsewhere` scenario passes |

### GPU Adreno 610 v2 test boot (`gpu=1`, 2027-01-01)

| Item | result |
| --- | --- |
| Kernel / package | local A610v2 driver work (`adreno_a610.c`, `gpu-a610v2`, `gpu { }`/`adreno { }`) |
| Boot args | normal args with `gpu=1 loader_return_after=60 return_fast=1`; RAM disk `/fw/` had `a610_zap.mdt`, `a610_zap.b02`, `a630_sqe.fw` |
| Log file | `logs/gpu-a610-run5-raw.txt` |
| Result | pass: `powered: RBBM_STATUS 0x1, gfx3d 300 MHz`; `zap shader loaded through TrustZone (region 0x55615000, 4096 bytes)`; `SMMU IDR 4c017e04 20000005 00005511 TTBR0 00000000856ac000 SCTLR 0x167 TCR 0x802020 TCR2 0x38061 CBAR 0x1f300`; `CP up: ME_INIT, SET_SECURE_MODE 0, fence word 0xa6100001 written through the SMMU`; `GPU STARTED`; `stopped again after the self-test` |
| Notes / next | earlier runs failed on the Topaz SMMU register values (`CBAR0 0x1f000`/`TCR 0x800020`/`TCR2 1`/`MAIR0 0x44`), faulting at `0xF0000000` with FSR `0x402`; using Sapphire's A610 SMMU settings fixed the walk. Normal config/root restored, normal `boot.img` untouched; Metal/window acceleration later |

### Darwin 16.5 user space and SpringBoard UI boot (`cpus=4 cpufreq=1`, 2027-01-02)

| Item | result |
| --- | --- |
| Kernel / userland | local XNU changes (`kernel/verify.sh` pass: 231 overlay files, 7 patches) + test userland root with `com.apple.mobileactivationd` job |
| Boot args | `-v cpus=4 cpufreq=1 console_screen=1 console_scale=2 launchd_unsecure_cache=1 thermal=0 bootcpu=4 otg=3 touchscreen=1 ufs=2 root_apfs=ufs_dsu loader_return_after=900 return_fast=1 ool_port_array_enforced=0 ipc_legacy=1` (test config/root in `logs/efi-165-flash`) |
| Log file | `logs/ios165-flash18-raw.txt` |
| Result | pass: `GenericARMPE: all 4 processors are running (RRRR)`; `cpufreq: group 0 (4 of our cores): row 4 -> 6 of the frequency table, 1900 MHz`; boot UI swaps at 81–82 s; boot UI cleared at 299 s; SpringBoard frames from 324 s through 907 s; 43–52 frames per ~5 s (about 9 fps steady), 16–22 fps while moving; no panic; user saw the device boot on screen |
| Notes / next | LaunchServices registers 142 applications from `/Applications` at every boot; with `cpus=4 cpufreq=1` this took about 300 s on the phone. `rwtouch wait` diagnostic notifications did not appear in the log. Normal `boot/opencore/out/mivendor/boot.img` untouched; test config/root stay in `logs/efi-165-flash` |

## 6. Stop conditions

- OpenDuet red screen: photograph, reboot, do not repeat until the cause is fixed on host/QEMU.
- Two consecutive hangs at the same log point: stop, fix on host/QEMU.
- Any sign of storage write (`ufs_write=1`, `save` profile, `storage { }` in package): abort the run.
- Overheating / phone hot at boot: power down, wait; check with `thermal=1` first later.
