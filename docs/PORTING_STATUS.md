# Porting status — zephyr

Snapshot: **2027-01-02**. Phone boots via `fastboot boot` (RAM only). Normal image (`otg=3 touchscreen=1`)
reaches the OpenCore boot menu, runs `startup.sh` and reaches the shell on one Cortex-A73. Test
image (`usb=2`) also gives a CDC-ECM USB link with a live console log and a raw console shell.
Live capture is done (2026-12-31); test boots verified DCS backlight, PM6125 buttons, EPSS cpufreq
and SMP on all four A73s (`cpus=4`, loader `dad39370`). A 900 s test boot with `cpus=4 cpufreq=1`
booted Darwin 16.5 user space to the SpringBoard UI; the display kept drawing frames to the end
(about 9 fps steady, about 20 fps while moving). Read `PLAN.md` for the phase definitions
and `HARDWARE_INVENTORY.md` for the phone's facts.

## 1. One-line state

Workspace, stock + live data, loader, OpenCore and an ARMv8.0 kernel run on the phone via
`fastboot boot` (no storage write). Boot #6 reached the XNU user-space boot menu on the A73;
boot #7 showed dead timers (heartbeat stayed 1); boot #8 added the GICv3 Group 1 fix. Trace23/24
enable the real virtual timer PPI 19 from the device-tree property `virtual-timer-intid`, reach
the RAM disk (`md0`), load `/sbin/launchd`, run the OpenCore menu and `startup.sh`, and reach the
interactive shell. USB OTG host + SC6601 boost now work on the phone: an OTG USB keyboard types
at the shell, a USB mouse works, and USB debug lines stay off the screen in the normal image
(`otg=3` host mode, `touchscreen=1`). USB device mode (`usb=2`, test image) also works: DWC3 CDC-ECM `ue0` at
192.168.7.2/24, live kernel console over UDP to 192.168.7.1:5140, and a raw console shell on TCP
192.168.7.2:2323. This is an ADB-like console channel, not the Android ADB protocol.
Live capture (2026-12-31) fixed the phone data: live panel `p19a_38_0e_0a_mp` (1080x2396@120),
FocalTech FT3683G SPI touch (input `fts_ts`), 4 GB RAM, Adreno 610 v2. RAM test boots then
verified DCS backlight (`backlight=1/2`), PM6125 buttons (`buttons=1`), EPSS cpufreq
(`cpufreq=1`) and the FocalTech FT3683G touch driver (`touchscreen=1`: ID `0x5572`, firmware
`0x33`, five decoded touch-down events). SMP `cpus=4` starts all four A73 cores (MPIDR
`0x100`–`0x103`); the first run exposed an A53 in the loader's core list, fixed in loader
kernel `dad39370`. Published: device `c1e3679`, kernel `f4475521` (on top of `dad39370`).
Normal boot args now include `touchscreen=1`; `thermal=1/2` is verified in RAM test boots and the
normal image keeps `thermal=0`. UFS native reads are verified with `ufs=2 ufs_native=1
ufs_native_check=1`: 37 spans, 481,501,184 bytes, 0 `NOT THE SAME`, 0 failed reads. An Adreno
610 v2 GPU bring-up test boot (with the phone's firmware in the RAM disk's `/fw/`) started the
GPU at 300 MHz, loaded the zap shader through TrustZone, mapped the SQE/ring/fence page through
the SMMU, ran CP `ME_INIT` and `SET_SECURE_MODE 0`, wrote `0xa6100001` into the fence page
through the SMMU, and stopped the GPU again (`logs/gpu-a610-run5-raw.txt`); no Metal/window
acceleration yet. Darwin 16.5 user space (launchd, daemons and SpringBoard) reached the UI in a
900 s test boot with `cpus=4 cpufreq=1`; the display drew continuously until return (about 9 fps
steady, 20 fps while moving). Next: WCN3950 radio (G9); G2 (LSE/LDAPR user-space emulation) still
needs a check against later binaries.

## 1a. Phone runs (RAM only, `fastboot boot`)

Boot args: `-v cpus=1 console_screen=1 console_scale=2 launchd_unsecure_cache=1 thermal=0 bootcpu=4 otg=3 touchscreen=1`.
Test-only args (not in the normal image): `otg_debug=1` (USB log lines on screen),
`loader_return_after=N return_fast=1` (return to loader/Android after N seconds and save the
full kernel log to `rawdump`), `backlight=1/2` (DCS probe / write), `buttons=1` (PMIC keys),
`cpufreq=1` (EPSS clock check), `cpus=4` (all four A73s; normal image keeps `cpus=1`),
`thermal=1/2` (TSENS read / limiter), `th_trip=N th_clear=N` (tenths of a degree),
`ufs=2 ufs_native=1 ufs_native_check=1` (native UFS read/check; no writes),
`touchscreen=-1` (look only), `fts_trace=1` (log first decoded touches), `fts_spi_hz=N`
(override SPI rate), and USB device mode: replace `otg=3` with `usb=2` (never both;
both nonzero starts neither mode). `usb=1` probes the controller read-only, `usblog=0` stops
the UDP console log, `usbshell=0` stops the TCP console shell, `usb_debug=1` adds per-event
logs. Host helper: `workbench/usbdebug.sh {net,log,shell,status}`.
Loader output: `arch/arm64/boot/build.sh` -> `arch/arm64/boot/loader.efi` ->
`boot/opencore/out/mivendor/EFI/BOOT/BOOTAA64.EFI`; kernel output `$XNU_SRC/BUILD/obj/mach.development.bcm2837`
-> `boot/opencore/out/mivendor/EFI/OC/Kernel/kernel`; then `tools/opencore.sh validate` and
`tools/opencore.sh pack boot/opencore/out/mivendor/EFI` from `$HAKIOS`.

Loader log without photos: `LOG_PARTITION "rawdump"`, `LOG_PARTITION_OFFSET 0x12400000`
(`arch/arm64/boot/src/conventions.h`, `logstore.c`) puts it in the last 8 MB of the 300 MB `rawdump`
partition (zero there, Android does not mount it). Read it after Android is back:
`adb exec-out "su -c 'dd if=/dev/block/by-name/rawdump bs=4096 skip=74752 count=512 2>/dev/null'" | tr -d '\000'`.
`log-other-cpu;` in `loader { }` adds 2 s notes (kernel bytes, heartbeat, last 240 chars); the loader
writes the full kernel log to `rawdump` when the kernel hangs (after 50 s with no heartbeat).
The `oops` partition does not work: Android's mtdoops erases slots without a valid mtdoops record at
boot (the loader's slot 7 log was gone). pstore/ramoops is also unreliable here (Android's own pmsg test
was empty after a reboot). The loader's live USB mode (resident loader with `usb` payload entry) does not
start under OpenDuet: the photo shows `USB: HAKIOS AND VENDOR DEVICE PROTOCOLS NOT FOUND` and `NO KERNEL
IN PAYLOAD`; OpenDuet provides no USB device protocol.
Saved logs: `logs/rawdump-log.txt` (diag9), `logs/oops-log-*.bin/.txt`, `logs/kernel-build-armv80*.log`,
`logs/loader-build-zephyr.log`, `logs/live-probe-1.txt` (backlight probe + buttons + cpufreq),
`logs/live-probe-2.txt` (backlight write + restore), `logs/live-probe-3-smp.txt` (first `cpus=4`
run, old core order), `logs/live-probe-4-smp2.txt` (fixed same-cluster core order).

| Boot | Change | Result |
| --- | --- | --- |
| #1–#4 | loader, OpenCore, earlier kernels | see logs; no kernel progress |
| #5 | loader log to `oops` partition | log read back from Android, full loader text |
| #6 | ARMv8.0 kernel: `XNU_CPU_FLAGS="-march=armv8-a -mtune=cortex-a73 -DHAKIOS_ARM_V80=1"`; `HAKIOS_ARM_V80` gates PAN/AMP in `pexpert/pexpert/arm64/BCM2837.h`, `+pan` removed in `makedefs/MakeInc.def` | kernel runs into XNU and shows the OpenCore boot menu on core 0x100; timers dead: heartbeat stays 1, menu never times out |
| #7 | `log-other-cpu;` in all `board.dts` copies | loader notes: kernel log frozen at menu, heartbeat 1; loader reports hang at 50 s and resets |
| #8 | GICv3 fix + debug lines in `osfmk/arm64/gic_v3_irq.c` | `HAKIOS: IRQ n INTID 27` (virtual timer); heartbeat 1,2,3; menu 5 s timeout picks RAM disk; `md0` Root mounted; `MiniIOMobileFramebuffer` up; `load_init_program` for `/sbin/launchd`; kernel log on screen |
| clean1 | remove PAST/QEXP/set_decrementer diagnostics; keep GICv3 fix, ARMv8.0, console log, syscall and hv_wdt logs | exact rawdump log of diag9 showed the hypervisor delivers timer PPI 27 about 20 raw ticks (1 us) before CNTV_CVAL; XNU's resync handles it, so the PAST spin was our diagnostic. The clean1 boot was reset by the loader after it read a stale heartbeat (1 while the kernel log showed 4): the A53 loader and A73 kernel do not share caches, and the kernel never cleaned `loader_live.heartbeat` / `loader_log` lines to memory; the loader also did not invalidate its own copies. The saved log stopped at `dlil_init` although the screen showed more |
| clean2 | cache fix: `loader_return.c` cleans the cache line after each log char/control update and heartbeat (`dc cvac` + `dsb sy`); `othercore.c`/`othercore_start.c` invalidate `heartbeat`, `log_len`, `log_ring_at`, `log_wrapped` and the log bytes before reading | loader did not reset the phone for >200 s: heartbeat now visible, kernel alive (screen not checked yet). rawdump log to fetch after next reset |
| trace19–21 | `virtual-timer-intid` property from loader device tree to kernel; `/sbin/launchd` runs PID 1 | loader writes `virtual-timer-intid = 19`; kernel reads it from `/arm-io/gic`; trace21 shows PID 1 system calls 1–35 and the OpenCore boot menu on screen |
| trace22 | timer enable diagnostic | found that `mine` (the PPI enable mask) was computed before the kernel read `virtual-timer-intid`; log showed `vt 19` but `mine 8000000` (bit 27) and `isen 8000000` |
| trace23 | recompute `mine` after the property read | `gic: v3 ... virtual timer on PPI 19`; `isen 80000`; timer IRQ 1–12 on INTID 19; boot menu times out, `startup.sh` runs `ls`, `df`, `ps`, and reaches the shell prompt `#` |
| trace24 | remove bring-up logs (syscalls, page-in, TWR, preemption, GIC, timer resync, user faults) | clean kernel log reaches the shell prompt again; one `bsd_ast` log was removed after the run |
| trace25 | remove the last `bsd_ast` log; final clean build | clean log with no `hakios:` debug lines reaches the OpenCore menu, `startup.sh` and the shell prompt (`#`) again |
| live1 | live panel/clocks (`gcc-disp-ahb-cbcr=0x1700c`, `dispcc-mdss-ahb-cbcr=0x104c`, `dispcc-mdss-gdscr=0`), no-GDSC backlight skip, features `cpufreq-epss` + `buttons-pmic`; boot args `backlight=1 buttons=1 cpufreq=1 loader_return_after=45 return_fast=1` | live-probe-1: board row `cpufreq-epss buttons-pmic`; cpufreq group 0 row 4 -> 6 at 1900 MHz, loop 34 -> 49; PMIC arbiter `0x50010000`, 256 channels; PM6125 power-on block channel 141 + GPIO5 channel 151; key events logged; DSI 0x5e94000 version 2.4, ctrl 0x1f7 (on, video, command); auto-return saved the log |
| live2 | `backlight=2 loader_return_after=35 return_fast=1` (write path) | `backlight: dcs: the panel's brightness is ours: 5 to 4095, 2 bytes MSB first, video mode`; no `NOT SENT`; run end `backlight: at the run's end: the panel back at 265`; screen change not visually checked; normal config restored to `otg=3` |
| live3 | first `cpus=4 loader_return_after=35 return_fast=1` boot with old core order | bug found: loader listed an A53 (`0x3`) before the fourth A73; `CPU_ON` started `0x101, 0x3, 0x102`; log `logs/live-probe-3-smp.txt` |
| live4 | `cpus=4` after loader `dad39370` (same-cluster cores first) | pass: loader core list `100 101 102 103 3 2 1`; `CPU_ON` started `0x100, 0x101, 0x102, 0x103` (all four A73s); `GenericARMPE: all 4 processors are running (RRRR)`; log `logs/live-probe-4-smp2.txt`; normal `cpus=1` args restored and `boot.img` repacked |

### GICv3 and timer INTID (boot #8 and trace23)

This phone's GIC has two security states (`GICD_TYPER` bit 10 = 1). The generic XNU GICv3 code
enabled only `GICD_CTLR` bit 1, but the non-secure view uses bit 0 (`EnableGrp1NS`) and bit 1
reads back 0. Fix, as Linux `gic_dist_init` does: set `GICD_CTLR` bits 0 + 1 + 4 (`ARE_NS`).

The virtual timer is **INTID 19** on this phone (Android `/proc/interrupts`: `arch_timer` = `GICv3 19`).
The generic XNU code hardcoded Apple's PPI 27. The loader now writes `virtual-timer-intid` from the
board's `platform { gic-vtimer-intid = <19>; }` (`gic_vtimer_intid = 0x13` in the zephyr platform),
and the kernel reads that property from `/arm-io/gic` for enable, handler, priority and log lines
(default 27 when absent). Trace22 showed the enable mask was computed before the property was read;
trace23 recomputes `mine` after the read and uses INTID 19. Bring-up debug lines were mostly removed
in trace24; panic, exit-reason and boot-milestone lines stay.

## 2. Host environment (ready)

| Tool | State | Log / note |
| --- | --- | --- |
| `dtc`, `fdtget`, `fdtput` | installed (`/usr/bin/dtc`) | pacman log `logs/pacman-install.log` |
| `qemu-system-aarch64`, `qemu-aarch64`, `edk2-aarch64` firmware | installed (`/usr/share/edk2/aarch64/QEMU_EFI.fd`) | same |
| `aarch64-linux-gnu-gcc` | installed | same |
| `shellcheck`, `ruff` | installed | same |
| clang / LLD / LLVM | installed (clang 23.1.5, LLD 23.1.5, `/usr/bin/ld64.lld`) | pre-existing |
| theos (cctools toolchain) | `tools/theos/` (`toolchain/linux/iphone/bin/{ld,clang,libtool,nm,…}`) | `logs/theos-install.log` (download); `git clone theos + iOSToolchain-x86_64` |
| iPhoneOS 16.5 SDK | `tools/sdks/iPhoneOS16.5.sdk` (271 MB) | sparse clone of `theos/sdks`; logs: `logs/sdks-install.log` |
| XNU tree + deps | `upstream/xnu-12377-hakios/` (624 MB), `upstream/xnu-12377-hakios-deps/` (164 MB) | `logs/kernel-build-baseline.log` |

Use `. workbench/env.sh` to get the paths (`THEOS`, `DARWIN_SDK`, `XNU_SRC`, `HAKIOS`, `PORT_REPO`).

## 3. Baseline results (upstream `common` at `af2c2899`, 2026-12-19)

| Check | Result | Details | Log |
| --- | --- | --- | --- |
| `make loader` | **PASS** | `arch/arm64/boot/loader.efi`, 81,408 B; placeholder identity (no `ios27/DeviceTree.bin`) | `logs/make-loader-baseline.log` |
| Loader in QEMU under UEFI (`workbench/loader_boot_test.sh arch/arm64/boot/loader.efi`) | **PASS** (9 checks) | identity handling and "on to the kernel" | run manually, see §6 |
| `kernel/build.sh -j8` (theos cctools, `DARWIN_SDK`) | **PASS** | `mach.development.bcm2837`, 19,443,856 B; 2 boards (qemu-virt, redmi-note-10-je); 60/60 kconfig symbols on; linked with cctools's tools; default ARMv8.2 CPU flags | `logs/kernel-build-baseline.log` |
| `make boards-check` | **PASS** | 2 boards, 2 SoCs at baseline; 3 boards, 3 SoCs after adding the zephyr package | `logs/make-check-parts.log` |
| `make kconfig-check` | **PASS** | 7 files, 60 symbols, 4 fragments ok; 16 user headers written | `logs/make-check-parts.log` |
| `make docs-check` | **FAIL (upstream drift)** | `Documentation/boot-args.md is not what the sources say` (324 vs 326 args); `make docs` would rewrite it | `logs/make-check-parts.log` |
| `make lint` | **FAIL (upstream drift)** | `tools/components.py check`: NOTICE/docs pin files under `components/metal`, removed in upstream commit `c6eb455b`; also stale doc references (see `logs/make-check-baseline.log`) | `logs/make-check-baseline.log` |
| `make test` (`workbench/run.sh`) | **FAIL (exit 1, upstream stale tests)** | 211 test sections ran; the failures are `tools_test.py` (2), `maintainers_test.py` (4), `mkimage26` helper test (1), `bootargs_test.py` (1). The 5 `mutate.sh` checks pass when run directly. The loader-QEMU section was skipped in this run (QEMU installed during it) | `logs/make-test-baseline.log` |
| `make kernel-check` (LLVM-linked kernel) | **PASS** | 18,460,472 B, linked with LLVM's tools, `no warning in HakiOS' files`, exit 0 | `logs/kernel-check-llvm.log` |
| `QEMU_MEMORY=4G make qemu` with the **LLVM** kernel | **boots; same 3 checks fail** | kernel boots to its shell; same 3 failures as cctools (second processor "2 processors running" absent, 440 Hz tone WAV not written, xattr ENOATTR). `make` stops there, so `qemu_post_test`/`qemu_smp_test` did not run. Not caused by the toolchain; treat as an upstream/QEMU-version or host issue for now, not a porting blocker | `logs/make-qemu-llvm.log` |
| `QEMU_MEMORY=4G make qemu` with the **cctools** kernel | **boots; 3 checks fail** | kernel boots to its shell in QEMU `virt` (UEFI → loader → kernel). `qemu_boot_test` failures: "its second processor joins it", the 440 Hz sound tone (`tone_in_wav: not a WAVE file`), and extended attributes (`ENOATTR`). `qemu_post_test`/`qemu_smp_test` did not run (make stopped). The docs pair `make qemu` with the LLVM-linked kernel (`make kernel-check`); see §6 for that run | `logs/make-qemu-baseline.log` |
| `workbench/boards_test.py` + `loader_boot_test.sh` + `porting_test.sh` after our G3/G4 change (branch `zephyr`) | **PASS** | boards_test: 100 tests OK; loader UEFI boot: 9 checks ok; porting_test: 48 checks, 0 failed | see §6 |
| `tools/opencore.sh doctor` | OK for Python, adb, fastboot, LLVM, bash, dtc, qemu; HakiOS checkout is found when run through `tools/opencore.sh` | | |

Conclusion: the build environment is complete. The `make check` failures are inherited from
upstream at this commit and are not caused by the workspace; do not chase them unless needed.

## 4. Device package (`ports/hakios-device-zephyr`, branch `zephyr` of the HakiOS checkout)

State after the live capture (commit `a7cc28d`), installed into the kernel checkout with
`tools/device.py add zephyr --from ../../ports/hakios-device-zephyr`:

- `tools/boards.py check` → **passes** ("3 boards, 3 SoCs: ok").
- `tools/boards.py doctor zephyr` exits 0; its two remaining notes are the Mu-Silicium-route
  `uefi { }`/`firmware/zephyr/uefi/` items, which the OpenCore route does not use. Earlier
  missing clock/`loader`/`io-base` notes are cleared.
- `tools/boards.py compare zephyr --dts live.dts --panel qcom,mdss_dsi_p19a_38_0e_0a_mp_video_dphy`:
  36 values as in the tree, 0 differ, 12 items the tree does not say (clock offsets, I/O window,
  firmware names and measured values).
- `tools/boards.py status zephyr`: `cpufreq-epss` and `buttons-pmic` are on; backlight is DCS;
  `display-scan` "can be listed" but **do not enable it** until `adreno.c` also handles
  `dispcc-mdss-gdscr = 0` (it still reads offset 0 as a GDSC).

Package facts and status:

| Item | Value in package | Status |
| --- | --- | --- |
| Source | live FDT/panel from `firmware-extract/live/live.dts`; stock base DTB + overlay history in `NOTES.md` | **live-derived** (2026-12-31) |
| Panel | `qcom,mdss_dsi_p19a_38_0e_0a_mp_video_dphy`, 1080×2396@120, DCS 5..4095 init/restore 265, inverted DBV, video mode | live cmdline + FDT; `backlight=1/2` tested |
| Backlight | `type = "dcs"` | tested: `backlight=1` DSI 0x5e94000 v2.4; `backlight=2` sent and restored 265 (visible change not checked) |
| buttons | `pon = <0x008>`, `volume-up = <0x0c4>` (PM6125) | live capture + `buttons=1` test |
| touch | FT3683G on SPI SE2 (`0x4a88000`, 9.6 MHz); reset 60, IRQ 102, IOVDD 111, AVDD 35, `coordinates = <1079 2395>`; feature `touch-ft3683g` enabled | tested on phone: ID `0x5572`, firmware `0x33`, five decoded touch-down events; normal args include `touchscreen=1` |
| thermal | `thermal { floor-mhz = <1000 1100>; }`; SoC TSENS `0x04411000` and OSM cpufreq rows | tested on phone: `thermal=1` hottest `30.7–31.1 C` (Android `cpu-1-3` `31.1 C`); `thermal=2` held rows 6 -> 3, restored 6 at run end |
| mic | `codec-reset = <92>` | WCD937x; driver is WCD938x-only today |
| clocks | gcc 0x01400000, dispcc 0x05f00000; `gcc-disp-ahb-cbcr = <0x1700c>`, `dispcc-mdss-ahb-cbcr = <0x104c>`, `dispcc-mdss-gdscr = <0x0>` | live + `aosp-untested-kernel/5.15.185`; DCS tested |
| display / tsens / cpufreq / spmi / pins / platform (gic, ufs) | from live/base DTB (see inventory §13) | addresses solid; `platform` clusters boot on core 4 |
| `platform { cores = 8; core-shift = 8; cores-per-cluster = 4; small-cores = 0x0f }` | published with loader/tool support (G3/G4) | `bootcpu=4` → MPIDR `0x100` and `cpus=4` → all four A73 cores (`0x100`–`0x103`) confirmed on phone (kernel `dad39370`); normal image keeps `cpus=1` |
| `loader { }`, `io-base/io-size`, `boot { }` | `loader { fb-base = 0x5C000000; ramoops = <0x48000000 0x00200000 0x00040000 0x00080000 0x00100000>; log-other-cpu; }`; `io-base = 0x00400000`, `io-size = 0x3FC00000`; boot fastboot-product `zephyr`, cpus 1, bootargs bootcpu=4 thermal=0 | live capture; loader finds the phone by `fb-base` |
| `features` | `cpufreq-epss`, `buttons-pmic`, `touch-ft3683g` | tested on phone (`logs/live-probe-1.txt`, `logs/touch-run4-raw.txt`) |

## 5. What is verified vs. what waits for the phone

Verified on the phone (2026-12-31 – 2027-01-01, live capture + RAM test boots):

- Running build: Android 17 `CP2A.260605.016` / HyperOS OS4.0, kernel `5.15.211-android13`, model
  `26012RN62A`, SKU `p19a`; 4 GB RAM (`MemTotal` 3,723,196 kB); Adreno 610 v2 at 1260…320 MHz.
- Active panel `qcom,mdss_dsi_p19a_38_0e_0a_mp_video_dphy` (1080×2396@120/90/60); framebuffer
  `cont_splash_region` 0x5c000000 + 0xf00000; ramoops@48000000 size 0x200000.
- Touch: FocalTech FT3683G on SPI SE2 (`spi@4a88000`, input `fts_ts`); Synaptics I2C disabled.
  `touchscreen=-1` read the pin/clock/supply state; `touchscreen=1` logged ID `0x5572`, firmware
  `0x33`, GENI SPI 9.6 MHz, `touchscreen ready, 1079x2395, ten contacts`, and five decoded
  touch-down events with no rejected reports (`logs/touch-run4-raw.txt`). Khaje GPIO111 needs
  EGPIO enable bit 12; reports use the vendor `pv2` layout (4-byte header, 8-byte records,
  16-bit 1/16-pixel coordinates). Normal boot args include `touchscreen=1`; the shell `input`
  program was not run.
- DCS backlight: `backlight=1` read DSI 0x5e94000 version 2.4 (on, video, command); `backlight=2`
  sent brightness (5..4095, 2 bytes MSB first) and restored 265 at run end. Visible change not checked.
- Buttons: `buttons=1` read PMIC arbiter 0x50010000, PM6125 power-on block and GPIO5; key events.
- CPU freq: `cpufreq=1` moved group 0 row 4 -> 6 at 1900 MHz; loop count 34 -> 49.
- Thermal: `thermal=1` init logged rows `4 0`, floors `3 0`; hottest `30.7–31.1 C` over 40 s,
  matching Android's hottest zone just before the test (`cpu-1-3` `31.1 C`). `thermal=2` with
  `cpufreq=1 th_trip=250 th_clear=200` moved group 0 row 4 -> 6, held back 3 of 3 (rows
  `5 -> 4 -> 3`) and restored rows `6 0` at run end (`logs/thermal-run1-raw.txt`,
  `logs/thermal-run2-raw.txt`).
- SMP: `cpus=4` boot started MPIDR `0x100`–`0x103` (all four A73s); all four processors running
  (RRRR). The first run picked an A53; loader `dad39370` lists the boot core's cluster first.
- UFS native read: `ufs=2 ufs_native=1 ufs_native_check=1` boot logged `ufs: native check done:
  37 spans, 481501184 bytes, 0 NOT THE SAME, 0 failed reads` (loader 5127 ms, native 1819 ms);
  native stats 1,854 reads, 0 errors, 481,525,760 bytes (`logs/ufs-run6-raw.txt`). Earlier runs
  3–5 failed at 4 MiB chunk boundaries; fixed UEFI slot-0 command descriptor page mapping
  (`ufshc.c`) and the loader live-log read-back buffer (`logstore.c`).
- GPU Adreno 610 v2 bring-up: `gpu=1` test boot (firmware `a610_zap.mdt`, `a610_zap.b02`,
  `a630_sqe.fw` in `/fw/`) logged `powered: RBBM_STATUS 0x1, gfx3d 300 MHz`, `zap shader loaded
  through TrustZone`, `SMMU TTBR0 ...`, `CP up: ME_INIT, SET_SECURE_MODE 0, fence word
  0xa6100001 written through the SMMU`, `GPU STARTED`, then `stopped again after the self-test`
  (`logs/gpu-a610-run5-raw.txt`). No Metal/window acceleration yet.
- Darwin 16.5 user space: a 900 s test boot with `cpus=4 cpufreq=1` ran `launchd`, the daemons
  and SpringBoard to the UI. `GenericARMPE: all 4 processors are running (RRRR)`; `cpufreq:
  group 0 (4 of our cores): row 4 -> 6 of the frequency table, 1900 MHz`. Boot UI swaps began at
  81 s; after LaunchServices registered the 142 applications, the boot UI cleared at 299 s and
  SpringBoard frames began at 324 s. The framebuffer driver logged 43–52 frames in about 5 s
  (8–10 fps) and 16–22 fps while moving, through 908 s; no panic
  (`logs/ios165-flash18-raw.txt`). The user saw the device boot on screen.
- Fastboot: product `zephyr`, slot `a`, unlocked, hw-revision `10000`; `fastboot boot` works.

Still open / waiting for drivers:

- WCN3950 radio, audio, camera, sensors, modem; GPU Metal/window acceleration (the A610 v2
  driver currently runs the bring-up self-test only).
- Live identity of sensor bus, fingerprint variant, charger/gauge, full PMIC list and RTC source.

## 6. Run log (newest first)

| Date | What | Command | Result |
| --- | --- | --- | --- |
| 2027-01-02 | Darwin 16.5 user space and SpringBoard UI **seen on the phone** (RAM boot, `cpus=4 cpufreq=1`, 900 s) | `kernel/build.sh`; `mkjobs.py` / `mkapfs.py` test root; `tools/opencore.sh validate/pack` test config; `fastboot boot` with `cpus=4 cpufreq=1 loader_return_after=900 return_fast=1` | `GenericARMPE: all 4 processors are running (RRRR)`; `cpufreq: group 0 (4 of our cores): row 4 -> 6 of the frequency table, 1900 MHz`; boot UI swaps at 81–82 s; LaunchServices registered 142 apps; boot UI cleared at 299 s; SpringBoard frames from 324 s through 907 s at 43–52 frames per ~5 s (about 9 fps) and 16–22 fps while moving; no panic; user saw the device boot; `logs/ios165-flash18-raw.txt`; `kernel/verify.sh` pass (231 overlay files, 7 patches); test kernel changes exported and published as kernel `1ad1bb7f`; normal `boot/opencore/out/mivendor/boot.img` untouched |
| 2027-01-01 | GPU Adreno 610 v2 bring-up (`gpu=1`, firmware in `/fw/`) **verified on the phone** (RAM boot, self-test then stop) | `kernel/build.sh -j8`; `tools/opencore.sh validate/pack` with test config/root; `fastboot boot` | `powered: RBBM_STATUS 0x1, gfx3d 300 MHz`; zap shader loaded through TrustZone; SMMU stage-1 tables (`CBAR0 0x1f300`, `TCR 0x802020`, `TCR2 0x38001`, `MAIR0 0xf404ff44`, `SCTLR 0x1167`); `CP up: ME_INIT, SET_SECURE_MODE 0, fence word 0xa6100001 written through the SMMU`; `GPU STARTED`; stopped again after the self-test (`logs/gpu-a610-run5-raw.txt`); host `adreno_a610_test` 4 scenarios, `boards.py check`, `boards_test` 101, `drivers_list_test`, `drivers_kconfig_test`, `porting_test` 48, `kernel/verify.sh` pass; normal config/root restored, normal `boot.img` untouched; no Metal yet |
| 2027-01-01 | UFS native read (`ufs=2 ufs_native=1 ufs_native_check=1`) **verified on the phone** (RAM boot) | `kernel/build.sh -j8`; `make loader`; `tools/opencore.sh validate/pack`; `fastboot boot` | earlier runs 3–5: UCD mapping fix made native reads work, but loader/native compare failed at 4 MiB boundaries with loader log bytes; fixes: `hc_uefi_map_ucd()` maps UEFI slot-0 command descriptor page `0xffffc000` separately from UTRL page `0xffff0000`; loader `log_check_buffer` decouples log read-back from shared `block_buffer`; run6: `ufs: native check done: 37 spans, 481501184 bytes, 0 NOT THE SAME, 0 failed reads` (loader 5127 ms, native 1819 ms); native 1,854 reads, 0 errors, 481,525,760 bytes; logs `logs/ufs-run6-raw.txt`; normal args restored, `boot.img` repacked |
| 2027-01-01 | Thermal TSENS (`thermal=1` read, `thermal=2` with low test trip) **verified on the phone** (RAM boot) | `kernel/build.sh -j8`; `tools/opencore.sh validate/pack`; `fastboot boot` with `thermal=1 ...` then `thermal=2 cpufreq=1 th_trip=250 th_clear=200 ...` (`loader_return_after=35 return_fast=1`) | board `thermal { floor-mhz = <1000 1100>; }` added; `thermal=1` logged init rows `4 0`, floors `3 0` and hottest `30.7–31.1 C` over 40 s (Android hottest zone before test `cpu-1-3` `31.1 C`); `thermal=2` logged group 0 row `4 -> 6` (1900 MHz), held back 3 of 3 (rows `5 -> 4 -> 3`), restored rows `6 0` at run end; logs `logs/thermal-run1-raw.txt`, `logs/thermal-run2-raw.txt`; normal `thermal=0` args restored, `boot.img` repacked; `boards.py check` and 101 `boards_test` cases pass |
| 2027-01-01 | FocalTech FT3683G touch **verified on the phone** (RAM boot) | `kernel/build.sh -j8`; `tools/opencore.sh validate/pack`; `fastboot boot` with `touchscreen=1 fts_trace=1 loader_return_after=35 return_fast=1` | look-only `touchscreen=-1` logged pins/votes/clocks/supplies; after EGPIO bit-12 fix ID `0x5572` firmware `0x33`; final pv2 decoder logged 9.6 MHz, ready 1079x2395 ten contacts, five touch-down events, no rejected reports (`logs/touch-run4-raw.txt`). Normal args now include `touchscreen=1`, `boot.img` repacked. Host: `boards.py check`/`doctor`/`status`, `boards_test` 101, focused touch tests, build, `verify.sh` pass; published device `c173d22`, kernel `f4475521` |
| 2026-12-31 | SMP `cpus=4` **verified on the phone**; first run exposed A53 ordering bug (loader fixed `dad39370`) | `make loader`; `kernel/build.sh`; `tools/opencore.sh validate/pack`; `fastboot boot` with `cpus=4 loader_return_after=35 return_fast=1` | live3 (old loader): `cpus=4` started `0x101, 0x3 (A53), 0x102`; live4 (core list `100 101 102 103 3 2 1`): `CPU_ON` started `0x100, 0x101, 0x102, 0x103`, `GenericARMPE: all 4 processors are running (RRRR)`, auto-return saved the log; `make loader`, `boards_test` 101 OK, `loader_boot_test` ok, `check-publishable` pass; normal args restored, `boot.img` repacked |
| 2026-12-31 | Live capture + live device package + RAM test boots (`backlight=1/2 buttons=1 cpufreq=1`) **verified on the phone** | `bash workbench/capture_device.sh`; `tools/device.py add zephyr --from ../../ports/hakios-device-zephyr`; `kernel/build.sh -j8`; `fastboot boot`; rawdump read | `live.dts` 17,598 lines; `compare`: 36 values same, 0 differ; boot `logs/live-probe-1.txt`: board features `cpufreq-epss buttons-pmic`, cpufreq row 4 -> 6 at 1900 MHz (loop 34 -> 49), PMIC arbiter `0x50010000` + PM6125 key events, DSI 0x5e94000 v2.4 (on, video); boot `logs/live-probe-2.txt`: DCS brightness sent, restored 265, no `NOT SENT` (screen change not viewed); normal args restored; published device `a7cc28d`, kernel `7d6266cb` |
| 2026-12-31 | USB device mode + live console/shell **verified on the phone** (test image, `usb=2`; normal config restored to `otg=3`) | `kernel/build.sh -j8`; `tools/opencore.sh validate/pack`; `fastboot boot`; host `workbench/usbdebug.sh` | CDC-ECM enumerated (`1209:0001`), `usbdev: ue0 192.168.7.2/24 up`, host ping 3/3; UDP log captured boot and shell; TCP 2323 returned `ls /`, `echo FINAL_SHELL_OK`, `ps`; quiet build had 0 per-event lines; `usbdev: host` / shell threads active; auto-return config kept for the test |
| 2026-12-31 | Published the work to GitHub (3 repos) | `gh repo create` / `gh repo fork`; `git push` | `uzbforce/hakios-zephyr` (`main`), `uzbforce/hakios-device-zephyr` (`main`, submodule of workspace), `uzbforce/hxnu-mainline-kernel` (fork, branch `zephyr` default). README/AI disclosure, CONTRIBUTING, AGENTS.md save rule, PR templates and CI added; host checks run locally (see workspace AGENTS.md) |
| 2026-12-31 | Upstream check (`oosexgang` org) + export of kernel edits to the HakiOS repo | `git fetch` / `git ls-remote`; clone `hxnu-modem-engine`; `kernel/export.sh ../xnu-12377-hakios` | `hxnu-mainline-kernel` `common` rewritten to `hxnu-12377.121.6` (no merge base with `af2c2899`; new layout; no zephyr board; no USB device mode); `hxnu-metal-engine` rewritten (A635 only, CPU fallback); new `hxnu-modem-engine` cloned; userland +1 commit; `xnu-uefi` unchanged. Kernel/USB/GIC/ARMv8.0/loader edits exported into the HakiOS repo (`kernel/overlay`, 7 patches, `arch/arm64/kernel`, 14 new `drivers/board/usb_*`); assembled tree clean at `e6804bf`; nothing committed or pushed yet |
| 2026-12-31 | USB host / OTG input **verified on the phone** (`logs/auto5.txt`) | `kernel/build.sh -j8`; `tools/opencore.sh validate/pack`; `fastboot boot` | SC6601 boost + VBUS ~5006 mV; keyboard `1a2c:4fe8` (SEMICO) types at the shell (`help`, commands) and RGB change works; mouse `1bcf:08b8` works (boot protocol, RGB button); fixed loader return stub `PAN`/`UAO` guards for ARMv8.0; auto-return saved the full log; removed periodic `GET_REPORT` diagnostic and test boot args from `config.plist` (normal args now `... bootcpu=4 otg=3`), so USB logs no longer print on screen; clean image rebuilt (kernel 19,483,880 B, `boot.img` 96 MiB) and booted |
| 2026-12-31 | USB host / OTG keyboard driver (zephyr) | `kernel/build.sh -j8`; `tools/opencore.sh validate/pack` | built and packed; new `bsd/dev/board/usb_host_zephyr.c` + `usb_lp_*.c/h` (libpayload xHCI/USB), boot-arg `otg=3`, NU6601 boost/TCPC, DWC3 host switch, HID keyboard to `cons_cinput()` |
| 2026-12-30 | LLVM check build (`make kernel-check`) | `XNU_WARNINGS=1` | **ok**, 18,460,472 B, no warning in HakiOS' files |
| 2026-12-30 | QEMU baseline with LLVM kernel | `QEMU_MEMORY=4G make qemu` | boots to shell; 3 failures as with cctools: second processor, 440 Hz tone, xattr ENOATTR; `qemu_kernel` scripts 2/3 not reached. Likely QEMU-version/host issue |
| 2026-12-30 | **G3/G4 loader core layout + tool** | edits on `zephyr` branch: `run.c`, `platform.h`, `boards.py`, `devicetree.py`, `_template/soc.dtsi`, `boards_test.py`; package `soc.dtsi` updated | host tests: `boards_test.py` 100 OK, `loader_boot_test.sh` 9 ok, `porting_test.sh` 48 ok, `make loader` OK; table shows `.cores_per_cluster = 4, .small_cores = 0xf`; not run on a phone that day; later published and `bootcpu=4` verified 2026-12-31 |
| 2026-12-30 | QEMU baseline kernel (cctools) | `QEMU_MEMORY=4G make qemu` | kernel boots to its shell; 3 of ~100 boot checks fail (2nd CPU, sound, xattr); see §3/§6 |
| 2026-12-30 | Loader UEFI boot in QEMU | `workbench/loader_boot_test.sh arch/arm64/boot/loader.efi` | **ok** (all 9 checks; identity + on to the kernel) — also ok after the G3/G4 change |
| 2026-12-30 | Interface/board check | `tools/device.py add --from ports/…`, `tools/boards.py check` | ok, 3 boards / 3 SoCs |
| 2026-12-30 | Kernel baseline build | `THEOS=… DARWIN_SDK=… kernel/build.sh -j8` | **ok**, 19,443,856 B |
| 2026-12-30 | Loader baseline build | `make loader` | **ok**, 81,408 B |
| 2026-12-30 | Stock extraction | `python3 workbench/extract_stock.py` | **ok**, 16 base DTB + 70 overlays + kernel Image |

## 7. Gap register

| ID | Gap | Why it matters | Approach | Status |
| --- | --- | --- | --- | --- |
| G1 | Kernel is built/tuned for ARMv8.2 (`XNU_CPU_FLAGS`, `__ARM_ARCH_8_2__`); zephyr cores are ARMv8.0 (no LSE/ldapr/PAN/UAO/FP16) | kernel faults on A73 otherwise | build with `-march=armv8-a -mtune=cortex-a73 -DHAKIOS_ARM_V80=1` (no `__ARM_ARCH_8_2__`), gate PAN/AMP in `BCM2837.h`, remove `+pan` in `MakeInc.def`; **done, boots to launchd on phone (boot #8)**; LLVM opcode scan still to do | **implemented + phone-verified (kernel); scan pending** |
| G2 | Darwin 26/27 arm64e user space uses LSE atomics and `LDAPR`; `a64emu.c` emulates only PAC, LDRAA/B, LDAPUR/STLUR, FJCVTZS, SB | later user binaries may trap on A73 | port LSE + LDAPR emulation from branch `gsi` (`gsi_lse.c`, `gsi_atomics.s`, `a64v80.h`) / topaz / sapphire; or rewrite user binaries at build time | open; ramdisk userland (menu, `startup.sh`, shell) runs on trace24 without trapped LSE/LDAPR so far |
| G3 | Loader builds core MPIDRs as `core << core_shift`; khaje needs cluster/core layout (`0x000-0x003`, `0x100-0x103`) | cannot start kernel on A73 (`bootcpu=4` → 0x400) or use SMP | optional `cores-per-cluster = <N>` in `platform { }`: MPIDR = `((c/N) << 8) | (c % N)`; helper `core_mpidr()` / `core_number()` in `run.c` used for `bootcpu=`, core list and `small-cores` | **implemented, published, phone-verified for `bootcpu=4` and `cpus=4` (all four A73s; same-cluster order in `dad39370`)** |
| G4 | `tools/devicetree.py` computed `small-cores` by `mpidr >> core_shift`, giving `0x1` instead of `0x0f` for khaje | wrong cluster type for kernel scheduler | same change: `from_dts` detects the clustered layout, sets `cores_per_cluster` and computes `small-cores` by core index; package now `0x0f`; test `test_cores_numbered_in_clusters` added | **implemented, published, tests pass** |
| G5 | XNU arm64 uses 16K pages; Cortex-A53 lacks 16K, A73 has it | kernel cannot run on A53 | run kernel on A73 via loader `bootcpu=4` (`othercore.c` path); park A53s; verify on phone (topaz: gold-only 16K works) | **verified on phone**: kernel runs on core 0x100 (MPIDR 0x80000100), `cpus=1`, 16K pages OK |
| G6 | Current `gpu-a660` driver needs A660+ with GMU register set; Adreno 610 v2 (`0x6010001`) has no GMU/cx_misc/rscc, has kgsl-smmu `0x59a0000`, gpucc, `cx_dbgc` `0x5961000`, zap region | Metal/GPU acceleration not available; software rendering works without it | new `adreno_a610.c` driver: GCC/GPUCC power, TrustZone PAS 13 zap shader, SMMU stage-1 (Sapphire A610 settings), `a630_sqe.fw` + `CP_ME_INIT`/`CP_SET_SECURE_MODE`/`CP_EVENT_WRITE` self-test; board `gpu { }` + `gpu-a610v2` | **closed 2027-01-01 for the bring-up self-test (verified on phone, `logs/gpu-a610-run5-raw.txt`); Metal/window acceleration later** |
| G7 | Panel variant and DCS backlight clock offsets unknown | wrong panel values, no brightness control (soft dim works) | live cmdline + `gcc-khaje.c`/`dispcc-khaje.c` offsets; SM6225 has no MDSS GDSC so `dispcc-mdss-gdscr = 0` skips the check | **closed 2026-12-31**: live panel + `backlight=1/2` verified; visible brightness change not checked |
| G8 | Touch controller is FocalTech FT3683G (SPI) or Synaptics TCM (I2C); no matching HakiOS driver today | no touch on this unit without a driver; Synaptics I2C variant unused | controller identified: FocalTech FT3683G on SPI SE2, input `fts_ts`; added `touch-ft3683g` with GENI clocks/vote, GPIO-switched supplies, tiled TLMM/EGPIO fix and `pv2` report decode | **closed 2027-01-01 (verified on phone)** |
| G9 | Radio is WCN3950 CNSS-style, not WCN6750 ath11k | no Wi-Fi/BT | later-phase port using topaz/sapphire integrated references; firmware from phone | open (later) |
| G10 | Darwin images need owner's Apple IPSW (`ios27`) + unpublished `darwin-renoir` tools | cannot build Darwin user space from public repo alone | investigate reproducible path; GSI has Darwin 27.2 pieces (do not redistribute Apple files) | open (large unknown) |
| G11 | Audio (WCD937x/Bolero + OCA72xxx/FS1815 amps) vs WCD938x/AW88261 drivers; sensors likely on SLPI; camera SM7325-specific; modem SM7325-tied | later features | one by one in Phase 6 | open (later) |
| G12 | Live-phone facts missing | everything phone-specific is provisional | `capture_device.sh`; live package + `boards.py compare` | **closed 2026-12-31** (live capture; open items in inventory §16) |
| G13 | No Android ADB protocol / `adbd`; USB debug is CDC-ECM `ue0` + UDP console log + raw TCP console shell | `adb` cannot use it; debugging needs the host helper | use `workbench/usbdebug.sh`; port an ADB transport later if needed | console channel **works on phone** (`usb=2`); ADB protocol open |

## 8. Decisions log

| # | Decision | Why |
| --- | --- | --- |
| D1 | Main upstream = `hakios-xnu-kernel` `common` at `af2c2899`; local work on branch `zephyr` | current kernel, OpenCore/OpenDuet path, board-tool data model |
| D2 | Use OpenCore/OpenDuet (RAM boot via `fastboot boot`), not Mu-Silicium UEFI port | no per-phone UEFI port; upstream's current path; `uefi { }` section/doctor step not needed |
| D3 | SoC is SM6225 / khaje, never `bengal`/SM6115 | `qcom,msm-id = 0x206`, khaje compatibles; avoid the `OcSocLib` alias trap |
| D4 | Keep the device package in its own repo `ports/hakios-device-zephyr`, bring it in with `tools/device.py add` | upstream's recommended layout, keeps kernel diff clean |
| D5 | Old `hakios-sapphire-a610` and topaz/sapphire references are for reading only | different generator/XNU; never copy board values |
| D6 | Draft DTS = base DTB 07 + `dtbo-21` merged with `fdtoverlay` | only for starting the tooling; live FDT replaces it |
| D7 | Kernel built with theos cctools (not `ld64.lld`) for any phone image | `ld64.lld` layout is a check/QEMU only; cctools is the team's phone linker |
| D8 | Do not modify upstream `common`; do not "fix" upstream's stale lint/docs/tests unless required | keep our diff focused |
| D9 | 16K ⇒ kernel runs on A73 cluster only, via loader `bootcpu` mechanism | A53 lacks TGran16; topaz proves the gold-only approach |
| D10 | No storage writes while porting; backlight was `soft` until the clock offsets were filled, now DCS with `dispcc-mdss-gdscr = 0` for SM6225 (no MDSS GDSC) | safety + live clock data |
| D11 | Core layout: optional `cores-per-cluster = <N>` in `platform { }` (MPIDR = `((c/N)<<8) | (c%N)`), not an explicit MPIDR table | smallest change that keeps `core` numbers 0..cores-1 for `bootcpu=`, `cpumask`, `small-cores` and the kernel's `cpus=`; khaje is 2 × 4 |
| D12 | `make qemu` baseline: the LLVM-linked kernel (`make kernel-check`) behaves the same as the cctools kernel (boots, same 3 failed checks) | so the 3 failures are not the linker; leave them alone for now (note: after `make kernel-check`, `BUILD/obj/mach.development.bcm2837` is the LLVM-linked kernel — rerun `kernel/build.sh` with cctools for a phone image) |

## 9. Immediate next step

1. Live capture and the live package are done; DCS backlight (`backlight=1/2`), buttons
   (`buttons=1`), cpufreq (`cpufreq=1`), SMP (`cpus=4` test), touch (`touchscreen=1`), thermal
   (`thermal=1/2`) and UFS native reads/check (`ufs=2 ufs_native=1 ufs_native_check=1`) are
   verified in test boots. Normal boot keeps `otg=3 touchscreen=1` with no test args; use
   `usb=2` in a test image and `workbench/usbdebug.sh` for the console channel. Reboot from
   the shell with `sysctl kern.hakios.restart_phone=1`.
2. Next priority: WCN3950 radio (G9), then GPU Metal/window acceleration. Do not enable
   `display-scan` until `adreno.c` handles `dispcc-mdss-gdscr = 0`.
3. Later: audio/camera/sensors/modem (G11), real ADB
   transport (G13), and a check of later Darwin user binaries for LSE/LDAPR traps (G2).

## 10. Upstream watch (2026-12-31)

The `oosexgang` org renamed and rewrote its repositories. Fetched refs only; local `zephyr` work is
untouched and stays on the old base `af2c2899` (the new `common` has no merge base with it).

| Repo now | Change | Useful for zephyr? |
| --- | --- | --- |
| `hxnu-mainline-kernel` (was `hakios-xnu-kernel`) | `common` force-pushed to `hxnu-12377.121.6` (`94eea727`): kernel sources at Apple's paths, `boot/loader/`, `pexpert/boards/`, `makedefs/build.sh`, submodules `gpu/`, `userland/`, `modem-engine/` | **No zephyr/khaje board and no USB device mode/ADB** (USB only in `boot/loader/src/usb.c`). New: Goodix/FocalTech touch auto-detect, GPU zap shader, display frame pacing/planes, modem integration. Port our work to this layout later |
| `hxnu-metal-engine` (was `hakios-metal`) | Rewritten as the kernel's `gpu/` submodule | A635 (`0x06030500`) only, not A610 v2 (`0x06010001`); has a CPU fallback for unsupported Adreno (`metal_cpu=1`) |
| `hxnu-modem-engine` | New (2026-12-29): cellular/QMI/IPA/modem + Rust crates | Later for radio/cellular (G9/G11); cloned at `upstream/hxnu-modem-engine` |
| `xnu-hackios-userland` | +1 commit (`6457693`): phone/Messages injection build lines and symlinks into `modem-engine` | Nothing for USB now |
| `xnu-uefi` | Unchanged (`7fc7967`, 2026-12-20) | — |

Our kernel changes are now in the old HakiOS repo source tree (`kernel/overlay`, `kernel/patches`,
`arch/arm64/kernel`, `drivers/board/usb_*`, loader `arch/arm64/boot/src`). The assembled tree
`upstream/xnu-12377-hakios` is clean at `e6804bf` (Apple files stay local, never pushed).

Published repositories (updated 2027-01-01): workspace
[`uzbforce/hakios-zephyr`](https://github.com/uzbforce/hakios-zephyr) (`main`; docs, workbench,
device package as submodule), device package
[`uzbforce/hakios-device-zephyr`](https://github.com/uzbforce/hakios-device-zephyr) (`main`,
latest `c1e3679`), and the kernel fork
[`uzbforce/hxnu-mainline-kernel`](https://github.com/uzbforce/hxnu-mainline-kernel)
(branch `zephyr`, latest `1ad1bb7f`; default branch of the fork; base `af2c2899`, do not merge
the rewritten `common`).
