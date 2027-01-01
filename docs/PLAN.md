# Porting plan — HakiOS on Redmi Note 17 4G (`zephyr`)

Status: living document, started 2026-12-30. Read with `PORTING_STATUS.md` (where we are) and
`HARDWARE_INVENTORY.md` (what the phone is).

## Goal

A **native** HakiOS boot on zephyr: XNU + Darwin user space running from the phone's RAM via
OpenCore/OpenDuet (`fastboot boot`), not the Android GSI. Everything is staged so each step is
testable on the phone and reversible by rebooting to Android.

Ground rules:

- `fastboot boot` only (RAM). Never `fastboot flash` / `erase` / format while porting.
- One change at a time; log every phone run (`logs/`, `docs/TEST_MATRIX.md` record).
- Data before drivers: a value goes into `ports/hakios-device-zephyr` only after it is read from the
  live phone (or marked draft in `NOTES.md`).
- Never commit Apple files, vendor firmware, `firmware-extract/live/`, serial numbers/MACs.

## Phase 0 — Workspace and baseline (DONE 2026-12-30)

Delivered: this workspace, source ledger, hardware inventory, stock device-tree extraction
(`firmware-extract/hyperos4/`), read-only capture scripts, draft device package
(`ports/hakios-device-zephyr`), host toolchain (theos cctools + iPhoneOS 16.5 SDK + kernel deps),
and baseline builds.

Baseline evidence (see `PORTING_STATUS.md` for exact results):

- `make loader` OK (`loader.efi`, 81,408 B, placeholder identity).
- `kernel/build.sh` OK with cctools: `mach.development.bcm2837`, 19,443,856 B (default ARMv8.2
  flags; two boards qemu-virt + redmi-note-10-je).
- Upstream `make check` has two upstream-side failures at `af2c2899` (lint pins of removed
  `components/metal`, stale `Documentation/boot-args.md`), unrelated to zephyr. `boards-check` and
  `kconfig-check` pass; host tests are long (left running, see status file).

## Phase 1 — Live phone capture and true data (LIVE CAPTURE DONE 2026-12-31)

Done 2026-12-31: `workbench/capture_device.sh` + `capture_fastboot.sh` produced
`firmware-extract/live/{live.dts,device-report.txt,fdt.dtb}` (`live.dts` 17,598 lines) and the
fastboot vars. The device package was updated from the live tree (`a7cc28d`), installed with
`tools/device.py add`, and compared: 36 values same, 0 differ. Still open: OpenCore `dump --root`
and a custom manifest were not needed for the current RAM boot (the existing `mivendor` EFI is
used); sensor bus, fingerprint variant, charger/gauge identity, PMIC list and RTC source remain
open (inventory §16).

Steps:

1. Phone in Android, USB debugging on, SukiSu granting root to `adb shell`:
   `bash workbench/capture_device.sh` → `firmware-extract/live/{device-report.txt,fdt.dtb,live.dts,live-symbols.txt}`.
2. Reboot to bootloader: `bash workbench/capture_fastboot.sh` → `fastboot-getvar.txt`,
   `fastboot-device-info.txt`; note `current-slot`, `hw-revision`, `unlocked`, `product`.
3. HakiOS's own dump (from `upstream/hakios-xnu-kernel`):
   `tools/opencore.sh dump --root` (creates `boot/opencore/out/<name>/dump`), then
   `tools/opencore.sh info boot/opencore/out/<name>/dump`.
4. Answer the 13 questions in `HARDWARE_INVENTORY.md` §16 and update the inventory tags from
   `[LIVE]` to live facts (keep the source in the table).
5. Rebuild the package from the live tree:
   `tools/boards.py new zephyr --soc sm6225 --dts <workspace>/firmware-extract/live/live.dts --panel <msm_drm.dsi_display0=...>`,
   merge the live panel/keys/mic/fb values into `ports/hakios-device-zephyr` (do not lose the
   comments), then `tools/device.py add --from <ports/hakios-device-zephyr>` and
   `tools/boards.py check`.
6. Device manifest for OpenCore: `tools/opencore.sh init-device zephyr --soc sm6225 --vendor xiaomi
   --title "Redmi Note 17 4G"`, then copy the pattern of `device/xiaomi/redwood` (product.json,
   board.mk, `hakios_zephyr.mk`): `HeaderVersion = 4`, 4096 page size, stock boot DTB/DTBO from the
   dump, `DeviceTreeFrom = live` if available; try `tools/opencore.sh build boot/opencore/out/<name>/dump --add-board`.
7. Record the framebuffer address/size/stride/bpp (for `loader { fb-base }` and to confirm
   OpenDuet's config block), RAM size and reserved memory.

Exit criteria:

- `tools/boards.py check` passes with the live-derived package; `tools/opencore.sh info` of the
  built EFI shows the phone's chip, memory, screen and header v4.
- Every `[LIVE]` item in the inventory has a value or is marked unknown on purpose.

Risks: `su` not granted to adb shell (grant it in SukiSu manager); `opencore dump` cannot identify
the device (fall back to `init-device` and fill from the manual capture); panel node name differs
from our draft (expected — use the live one).

## Phase 2 — Host rehearsal in QEMU (no phone; ~1 h)

1. `QEMU_MEMORY=4G make qemu` in `upstream/hakios-xnu-kernel` (6 GB default is larger than this
   machine has free). Result 2026-12-30: both the cctools and the LLVM-linked kernel boot to the
   shell, but 3 checks fail identically (second processor, 440 Hz audio tone, xattr ENOATTR) and
   `qemu_post_test`/`qemu_smp_test` are not reached — treat as a QEMU/host/upstream issue for now
   (`logs/make-qemu-baseline.log`, `logs/make-qemu-llvm.log`). The boot/loader/kernel/network/disk/
   input/shell checks all pass.
2. Once an EFI exists (Phase 1), `tools/opencore.sh qemu <EFI> --duet` (OpenDuet as ABL starts it →
   loader → kernel). Also try the `qemu-virt` board with the `--duet` flow.
3. Test the ARMv8.0 question on QEMU's `cortex-a72` (v8.0, no LSE):
   `QEMU_CPU=cortex-a72 ...` with the baseline kernel (expected: crash / UDF) and later with the
   ARMv8.0 build — QEMU becomes the fast feedback loop for G1/G2 without touching the phone.

Exit: QEMU baseline known-good; `--duet` chain reaches the loader; v8.0 QEMU result recorded.

## Phase 3 — First phone run: OpenDuet + loader only (RAM only; needs the phone)

1. Battery > 50 %. Keep the stock images in `Documents/firmware` untouched as the rollback.
2. `fastboot boot <EFI>/boot.img` via `tools/opencore.sh boot <EFI>` or directly.
3. Observe: OpenDuet progress stripes at the top (white, blue, green, yellow) and its console;
   a red screen means an OpenDuet fault with the reason printed.
4. Loader output: `display WxH at ADDRESS` (this address goes into `loader { fb-base }`), then
   `platform zephyr` once the fb matches.
5. Recover the log: `./bench log` (loader's log in the logdump) or `tools/opencore.sh log`.
6. Hold Power ~15 s if anything hangs; Android boots again.

Exit: stripes + loader banner + log recovered, nothing written to the phone.

Failure map:

| Symptom | Likely cause | Action |
| --- | --- | --- |
| ABL says boot image invalid / reboots | header/AVB mismatch for v4 | rebuild from `opencore dump --root`; check `HeaderVersion`, page size, DTB set |
| Red screen early in OpenDuet | fault in OpenDuet (maybe an ARMv8.1+ instruction on A53, or bad FB/DTB) | photo + text; test same image with `opencore qemu EFI --duet`; check disassembly of OpenDuet for v8.1+ ops |
| Stripes move, no loader text | framebuffer wrong (base/stride/bpp) | fix `loader { fb-base }` and rebuild; confirm OpenCore config block values from the dump |
| Loader runs, "display …" printed, no `platform zephyr` | `fb-base` mismatch vs detected FB | put the printed address into `loader { fb-base }` and rebuild loader |
| Loader picks another board/qemu | fb detection table | same fix |

## Phase 4 — ARMv8.0 kernel + cluster-aware loader; first kernel log (main code work; ~days)

Work items (can be done partly without the phone, using QEMU `-cpu cortex-a72`):

1. **G3/G4 — loader core layout for khaje.** ✅ **Implemented 2026-12-30, published, and
   confirmed on the phone 2026-12-31** (`bootcpu=4` runs the kernel on MPIDR `0x100`; `cpus=4`
   runs all four A73s after loader `dad39370`): optional `cores-per-cluster = <4>` in
   `platform { }`; MPIDR for core `c` is `((c / cpc) << 8) | (c % cpc)`; `small-cores` bits use the
   core index (`0x0f` for the A53s); `bootcpu=N`, `cpumask` and `cpus=` keep working on core numbers
   0..7. Changes: `arch/arm64/boot/src/run.c` (`core_mpidr()`, `core_number()`), `platform.h`,
   `tools/boards.py` (schema, platform table, check, COUNTS), `tools/devicetree.py` (detects the
   clustered layout; `small-cores` by index), `_template/soc.dtsi`, `workbench/boards_test.py`
   (`test_cores_numbered_in_clusters`), and `ports/hakios-device-zephyr/soc.dtsi`. Tests: boards_test
   100 OK, loader_boot_test 9 ok, porting_test 48 ok, `make loader` OK; with a temporary `loader { }`
   the generated table has `.cores_per_cluster = 4, .small_cores = 0xf`. On the phone 2026-12-31,
   `bootcpu=4` → MPIDR `0x100` is confirmed; `cpus=4` starts `0x100`–`0x103` after the loader's
   same-cluster ordering fix (`dad39370`). The first `cpus=4` run with the old order picked A53
   `0x3` (`logs/live-probe-3-smp.txt`).
   (Zero-change fallback if something is wrong on the phone: `cores=<2>`, `core-shift=<8>`,
   `bootcpu=<1>`, `cpus=1` for a single A73 core.)
2. **G1 — ARMv8.0 kernel build.** Build with `XNU_CPU_FLAGS="-march=armv8-a -mtune=cortex-a73"`
   (no `-D__ARM_ARCH_8_2__=1`). `kernel/env.sh` uses `${XNU_CPU_FLAGS-…}` so any non-empty explicit
   value is kept; `kernel/host/xnu-clang` passes it to the kernel compiles only. Start from
   `arch/arm64/include/pexpert/BCM2837.h`: it hard-defines `__ARM_AMP__ 1` (Edge scheduler, needs to
   build) and `__ARM_PAN_AVAILABLE__ 1` with the comment "the cores are ARMv8.2: they set
   PSTATE.PAN on every exception entry" — zephyr has **no PAN** (v8.1 feature), so that define and
   every place that relies on lifting PAN must be made conditional on a build option (e.g. add a
   build.config fragment or `-D` for v8.0) rather than edited for all boards. Check all uses of
   `__ARM_ARCH_8_2__` in XNU itself (CAS atomics, FP16 exposure to user space) — none are defined
   by clang, so XNU falls back to LL/SC and reports no FP16, which is right for A73. Scan the linked
   Mach-O for v8.1+ instructions (LSE, LDAPR, PAN ops, UAO, RCPC2) with an `llvm-objdump` script;
   test in QEMU `QEMU_CPU=cortex-a72` (v8.0).
3. **G5 — 16K on A73 only.** Package `platform { cores = <8>; cores-per-cluster = <4>; core-shift = <8>;
   small-cores = <0x0f>; }`, boot with `bootcpu=4`, `cpus=1` first; confirm A73's TCR supports
   16K (topaz does) and that the loader's `othercore.c` path runs the kernel on the A73 while UEFI
   stays on core 0. A53s are never started (they cannot use 16K page tables).
4. **First kernel run (done; current package has live features).** The first run used
   `features = <>` and `backlight { type = "soft" }` (log `board: zephyr …: no features listed`).
   The current package has `features = "cpufreq-epss", "buttons-pmic"` and DCS backlight; a normal
   boot prints `board: zephyr …: cpufreq-epss buttons-pmic` and
   `MiniIOMobileFramebuffer: display … on a panel of …`.

Exit: kernel reaches the framebuffer/first log lines on one A73; QEMU `cortex-a72` boots the same
kernel to its shell/tests; logs saved in `logs/`.

## Phase 5 — Darwin user space on ARMv8.0, software-drawn SpringBoard (largest unknown)

1. **Identity / user space sources.** HakiOS's Darwin images need the owner's Apple IPSW (`ios27`)
   and team tools not in the public repo (`darwin-renoir` host tools; see
   `Documentation/architecture.md` "What is not in this repository"). Options to investigate:
   extract the needed pieces with the published scripts + theos cctools; or study how the GSI
   (`firmware-extract/HackiOS-GSI-iOS27.2-arm64.img`, `gsi` branch) carries Darwin 27.2 binaries and
   whether that path can seed a RAM boot without distributing Apple files. Record what is legal and
   reproducible (nothing Apple may be published).
2. **G2 — ARMv8.0 user-space instruction emulation.** Darwin 26/27 arm64e code uses LSE atomics
   (`LDADD/CAS/SWP/…`), `LDAPR` (v8.3), possibly other v8.2+ instructions. Current `a64emu.c`
   handles only PAC-family, LDRAA/B, LDAPUR/STLUR (RCPC2), FJCVTZS, SB — **not LSE or LDAPR**.
   Prior art: `upstream/hakios-xnu-kernel` branch `gsi` (`gsi/kernel/gsi_lse.c`, `gsi_atomics.s`,
   `gsi/stub/a64v80.h`), `reference/ios-topaz` patches and `shim/`, `reference/ios-sapphire`.
   Port LSE+LDAPR emulation into the current XNU EL0 handler (or rewrite user binaries with the
   `pacstrip`-style tool at build time if that is cleaner).
3. Iterate until launchd → SpringBoard reach the home screen in software rendering (no GPU,
   no Wi-Fi, no touch).

Exit: SpringBoard visible on the phone in software rendering, one A73 core.

## Phase 6 — Hardware, one piece at a time (HakiOS's order; each independent)

For each: add the feature to `features = <…>`, rebuild, run the matching `./bench` defconfig, read
the log, compare with Android, record verified date + result in the package README, commit the
smallest change.

Done 2026-12-31: **live device package** (`a7cc28d`: panel `p19a_38_0e_0a_mp`, FT3683G SPI
identity, 4 GB RAM, A610v2, clocks, DCS backlight, `cpufreq-epss` + `buttons-pmic`), **DCS
backlight** (kernel `7d6266cb`: `backlight=1` DSI probe; `backlight=2` sent brightness and
restored 265 at run end; screen change not visually checked; SM6225 has no MDSS GDSC, offset 0
skips the check), **buttons-pmic** (`buttons=1`: PMIC arbiter `0x50010000`, PM6125 keys and
events), **cpufreq-epss** (`cpufreq=1`: group 0 row 4 -> 6 at 1900 MHz, loop 34 -> 49), and
**USB device mode + console debugging** (test boot `usb=2`, normal boot keeps `otg=3 touchscreen=1`): DWC3
CDC-ECM `ue0` at 192.168.7.2/24, live kernel console over UDP to 192.168.7.1:5140, raw console
shell on TCP 192.168.7.2:2323; host helper `workbench/usbdebug.sh`. This is not the Android ADB
protocol; real `adbd` transport is still open (G13).

Done 2027-01-01: **FocalTech FT3683G SPI touch** (`touch-ft3683g` in package `c173d22`, kernel
`f4475521`): `touchscreen=-1` look-only boot read pin/vote/clock/supply state; `touchscreen=1`
logged ID `0x5572`, firmware `0x33`, GENI SPI 9.6 MHz, `touchscreen ready, 1079x2395, ten
contacts`, and five decoded touch-down events with no rejected reports (`logs/touch-run4-raw.txt`).
Required khaje EGPIO bit-12 enable for GPIO111 and vendor `pv2` report decode (4-byte header,
8-byte records, 16-bit 1/16-pixel coordinates); normal boot args now include `touchscreen=1`.
Shell `input` program was not run.

Done 2027-01-01: **thermal limiter** (`thermal { floor-mhz = <1000 1100>; }` in `board.dts`; TSENS
`0x04411000` and OSM cpufreq already in `soc.dtsi`). `thermal=1` RAM boot logged init rows `4 0`,
floors `3 0`, and hottest `30.7–31.1 C` over 40 s; Android's hottest zone just before the test was
`cpu-1-3` `31.1 C`. `thermal=2` with `cpufreq=1 th_trip=250 th_clear=200` logged group 0 row
`4 -> 6` (1900 MHz), held back 3 of 3 (rows `5 -> 4 -> 3`), and restored rows `6 0` at run end
(`logs/thermal-run1-raw.txt`, `logs/thermal-run2-raw.txt`). Normal args keep `thermal=0`.

Done 2027-01-01: **UFS native read** (`ufs=2 ufs_native=1 ufs_native_check=1`). Run 6 logged
`ufs: native check done: 37 spans, 481501184 bytes, 0 NOT THE SAME, 0 failed reads` (loader
5127 ms, native 1819 ms; 1,854 native reads, 0 errors). Fixes: map UEFI slot-0 command
descriptor page `0xffffc000` separately in `ufshc.c`, and give loader live-log read-back
its own `log_check_buffer` in `logstore.c`. Normal args keep UFS off; log `logs/ufs-run6-raw.txt`.

| # | Piece | What it needs here | Notes / risk |
| --- | --- | --- | --- |
| 1 | Buttons (`buttons-pmic`, `buttons=1`) | confirm PMIC arbiter version and PON/volume GPIO in live tree; `buttons { }` | **done 2026-12-31**: `buttons=1` read arbiter `0x50010000`, PM6125 power-on block + GPIO5, key events |
| 2 | Thermal + CPU freq (`thermal { }`, `cpufreq-epss`, `thermal=1/2`, `cpufreq=1`) | `cpufreq { block = "osm" }` already drafted; board `thermal { floor-mhz = <1000 1100>; }` | **cpufreq=1 done 2026-12-31** (row 4 -> 6, 1900 MHz, loop 34 -> 49); **thermal done 2027-01-01**: `thermal=1` hottest 30.7–31.1 C (Android 31.1 C); `thermal=2` test held group 0 rows 6 -> 3, restored 6 at run end |
| 3 | Brightness (`backlight=1/2`) | live clock offsets: `gcc_disp_ahb_clk` 0x1700c, `disp_cc_mdss_ahb_clk` 0x104c; no MDSS GDSC → `dispcc-mdss-gdscr = 0`; `backlight { type = "dcs" }` | **done 2026-12-31**: `backlight=1` DSI 0x5e94000 v2.4; `backlight=2` sent + restored 265; visible change not checked |
| 4 | Tearing-free frames (`display-scan`, `fb_scan=1`) | `display { intf1 }` already drafted | optional; timer-drawn frames work without it; **do not enable** until `adreno.c` handles `dispcc-mdss-gdscr = 0` |
| 5 | Touch (`touchscreen=-1` then `1`) | controller identified live: FocalTech FT3683G on SPI SE2 (`spi@4a88000`, 9.6 MHz, input `fts_ts`); `touch-ft3683g` uses reset 60, IRQ 102, IOVDD 111, AVDD 35, coords 1079x2395, SE clocks/votes/pins 6/7/71/80 and `pv2` report decode | **done 2027-01-01**: ID `0x5572`, firmware `0x33`, five decoded touch-down events; normal image uses `touchscreen=1`; shell `input` not run |
| 6 | SMP (all 4 A73) | G3 loader patch; `cpus=4`, `bootcpu=4`; confirm PSCI starts 0x100-0x103 | **done 2026-12-31**: all four A73s start (`dad39370`); A53s stay parked (16K); normal image keeps `cpus=1` |
| 7 | GPU Adreno 610v2 (`gpu` feature, `gpu=1`, then `metal=1`) | **new driver path** for pre-GMU A6xx (no `gmu`/`cx_misc`/`rscc`; kgsl-smmu 0x59a0000, gpucc, `cx_dbgc` 0x5961000); zap shader from stock firmware; frequencies 1260…320 MHz; study `upstream/hakios-sapphire-a610` and `upstream/hakios-metal` | **bring-up self-test done 2027-01-01**: `gpu=1` with firmware in `/fw/` starts power/zap/SMMU/CP, writes `0xa6100001` through the SMMU and stops again (`logs/gpu-a610-run5-raw.txt`); Metal/window acceleration still to build |
| 8 | UFS native (`ufs=2`, `phone_ufs_check`, then `ufs_native=1`, `phone_perf`) | loader already reads UFS; kernel's own UFS driver against `0x04804000` | **done 2027-01-01**: `ufs_native_check=1` checked 37 spans, 481,501,184 bytes, 0 `NOT THE SAME`, 0 failed reads; normal image keeps UFS off |
| 9 | Wi-Fi + BT WCN3950 (`wifi=1`, `bt=-1/1/2`) | new driver/port for CNSS-style WCN3950 (not WCN6750 ath11k); firmware files from the phone (`bdwlan*`, `wlanmdsp`? read live), `icnss@C800000`, `wlan_msa_region@51900000`; nearest reference topaz/sapphire integrated WCN3988 | large; needs firmware reverse-engineering/porting |
| 10 | Audio (`adsp`, codec, speaker, mic) | WCD937x codec + Bolero macros + amp chips (OCA72xxx/FS1815); ADSP firmware `adsp.mdt` from phone; new codec support (current driver is WCD938x) | large |
| 11 | Sensors (`sensors=1/2`) | likely on SLPI sensor DSP (check live); HakiOS IMU drivers are only for AP-I2C LSM6DSO/BMI160 | maybe not reachable without sensor DSP work |
| 12 | Camera (`cam=…`) | OV50D40/SC1620CS sensors; current camera driver is SM7325-specific (PM8008 + Lucid/Zonda PLLs); SM6225 camera stack differs | large |
| 13 | Modem (`modem=1`) | current `modem-sm7325` is address-tied to SM7325; SM6225 modem needs new addresses/TZ numbers | large |
| 14 | Battery (`battery-uefi`), RTC, haptics, FOD | test `uefi-charger` in loader; RTC `rtc@6000/6100` on PM6125; Goodix FOD driver absent | later |

## Phase 7 — Packaging, publishing, upstreaming

- Fill `ports/hakios-device-zephyr/README.md` state table with dated, on-phone verified results.
- Publish images without Apple data (`make publish`); document the `fastboot boot` command.
- Upstream the generic work as separate changes to `hakiOS main`: loader cluster layout (G3/G4),
  ARMv8.0 build option + a64emu LSE/LDAPR (G1/G2), A610v2 GPU driver, WCN3950 radio,
  `touch-ft3683g` with tiled TLMM/EGPIO and `pv2` reports.
- Update `AGENTS.md`, this plan, the inventory and the status file after each phase.

## Progress log (phone runs)

- **2026-12-30, boot #6**: ARMv8.0 kernel (`-march=armv8-a -mtune=cortex-a73 -DHAKIOS_ARM_V80=1`,
  `HAKIOS_ARM_V80` gates PAN/AMP in `BCM2837.h`, `+pan` removed from `MakeInc.def`) boots on
  core 0x100 into XNU user space and shows the OpenCore boot menu. No timer IRQ: heartbeat stays 1.
- **Boot #7**: `log-other-cpu;` in `loader { }` (3 `board.dts` copies). Loader notes confirm
  kernel log frozen at the menu; loader hang check (50 s) resets the phone.
- **Boot #8**: GICv3 fix in `osfmk/arm64/gic_v3_irq.c`: set `GICD_CTLR` bits 0+1+4
  (`EnableGrp1NS`, `EnableGrp1`, `ARE_NS`) as Linux does, then enable PPI 27. Timer IRQ 27 now
  fires, heartbeat climbs, menu timeout picks `HakiOS (RAM disk)`, kernel mounts `md0`, starts
  `MiniIOMobileFramebuffer`, and calls `load_init_program` for `/sbin/launchd`.
- Debug lines still in tree: `hakios: gic`/`gic2`/`irq`/`hv_wdt_pet`/`set_decrementer`.
- **2026-12-31, SMP**: first `cpus=4` boot (`logs/live-probe-3-smp.txt`) showed the old loader's
  core list ordering picked A53 `0x3` before the fourth A73 (`CPU_ON` started 0x101, 0x3, 0x102).
  Loader change `dad39370` lists the boot core's cluster first (`100 101 102 103 3 2 1`); second
  boot (`logs/live-probe-4-smp2.txt`) started 0x100–0x103, `GenericARMPE: all 4 processors are
  running (RRRR)`, auto-return saved the log. Host: `make loader`, `boards_test` 101 OK,
  `loader_boot_test` ok. Normal `cpus=1` args restored and `boot.img` repacked.
- **2026-12-31, live capture**: `capture_device.sh` + `capture_fastboot.sh` read the running
  Android 17 build (`CP2A.260605.016`): panel `qcom,mdss_dsi_p19a_38_0e_0a_mp_video_dphy`,
  FocalTech FT3683G SPI touch (`fts_ts`), 4 GB RAM, Adreno 610 v2 1260…320 MHz, framebuffer
  `0x5c000000` + `0xf00000`, ramoops@48000000 size 0x200000. Package `a7cc28d` updated and
  compared (36 values same, 0 differ); `logs/live-probe-1.txt` and `live-probe-2.txt`.
- **2026-12-31, live1/live2 test boots**: `backlight=1 buttons=1 cpufreq=1` boot showed
  `cpufreq-epss buttons-pmic`, cpufreq group 0 row 4 -> 6 at 1900 MHz (loop 34 -> 49), PMIC
  arbiter `0x50010000` + PM6125 key events, DSI 0x5e94000 v2.4 (on, video, command);
  `backlight=2` boot reported the panel's 5..4095 range, sent brightness with no `NOT SENT`
  error, and restored 265 at run end. Screen change not visually checked; normal args restored.
- **2026-12-31, USB device mode**: `usb=2` test image enumerates CDC-ECM (`1209:0001`), `ue0`
  192.168.7.2/24 is up, host ping 3/3; UDP console log on 5140 and raw TCP console shell on
  2323 (`ls /`, `echo`, `ps`) verified on the phone; quiet log had 0 per-event lines. Normal
  boot config restored to `otg=3` (normal args now also include `touchscreen=1`).
- **2027-01-01, touch**: `touch-ft3683g` enabled in `board.dts` with SE2 clocks/vote, bus pins
  6/7/71/80, GPIO-switched IOVDD 111 and AVDD 35, reset 60, IRQ 102, coords 1079x2395 and
  9.6 MHz SPI. Look-only boot (`logs/touch-look-raw.txt`) read the pin/clock/supply state. The
  first full boot read ID `0x0000`; setting EGPIO enable bit 12 for GPIO111 in `tlmm.h` fixed
  power. Final boot (`logs/touch-run4-raw.txt`) logged ID `0x5572`, firmware `0x33`, 9.6 MHz,
  ready 1079x2395 ten contacts, five decoded `pv2` touch-down events, no rejected reports.
  Host: `boards.py check`/`doctor`/`status`, `boards_test` 101 OK, focused touch tests,
  `kernel/build.sh -j8`, `verify.sh` pass. Normal args now include `touchscreen=1`; published
  device `c173d22`, kernel `f4475521`. Shell `input` program not run.
- **2027-01-01, thermal**: added `thermal { floor-mhz = <1000 1100>; }` to `board.dts` (floors
  from Android's `scaling_available_frequencies`: silver 1000 MHz, gold 1100 MHz). `thermal=1`
  boot (`logs/thermal-run1-raw.txt`) logged init rows `4 0`, floors `3 0`, and hottest
  `30.7–31.1 C` over 40 s, matching Android's hottest zone `cpu-1-3` (`31.1 C`) before the test.
  `thermal=2 cpufreq=1 th_trip=250 th_clear=200` boot (`logs/thermal-run2-raw.txt`) logged
  group 0 row `4 -> 6` (1900 MHz), held back 3 of 3 (rows `5 -> 4 -> 3`), restored rows
  `6 0` at run end. `boards.py check`, `doctor`, `status` and 101 `boards_test` cases pass;
  normal `thermal=0` args restored and `boot.img` repacked.
- **2027-01-01, GPU Adreno 610 v2 bring-up**: `adreno_a610.c` powers the GPU (300 MHz from
  GPLL0), loads the zap shader through TrustZone PAS 13, sets up SMMU context bank 0 with the
  proven A610 settings (`CBAR0 0x1f300`, `TCR 0x802020`, `TCR2 0x38001`, `MAIR0 0xf404ff44`,
  `SCTLR 0x1167`, PTE `nG`), loads `a630_sqe.fw` and runs `CP_ME_INIT`, `CP_SET_SECURE_MODE 0`
  and one `CACHE_FLUSH_TS` self-test through the SMMU, then stops the GPU. Test boot
  (`logs/gpu-a610-run5-raw.txt`, firmware in RAM disk `/fw/`) logged `powered: RBBM_STATUS 0x1,
  gfx3d 300 MHz`, `zap shader loaded through TrustZone`, `CP up: ME_INIT, SET_SECURE_MODE 0,
  fence word 0xa6100001 written through the SMMU`, `GPU STARTED`, and `stopped again after the
  self-test`. Normal config/root restored and normal `boot.img` untouched; no Metal yet.
- **2027-01-01, UFS native**: runs 3–5 proved the UEFI slot-0 command descriptor page mapping
  (`0xffffc000`, separate from UTRL `0xffff0000`) lets the kernel's own driver read UFS, but the
  loader/native compare failed at 4 MiB chunk boundaries: loader live-log read-back reused the
  shared `block_buffer`. `logstore.c` got a separate 64 KiB `log_check_buffer`. Run 6
  (`logs/ufs-run6-raw.txt`) logged `ufs: native check done: 37 spans, 481501184 bytes, 0 NOT THE
  SAME, 0 failed reads` (loader 5127 ms, native 1819 ms; 1,854 native reads, 0 errors). Normal
  args restored (`ufs` test args removed) and `boot.img` repacked.

## Next actions (in order)

1. (Code) WCN3950 CNSS radio (G9), then GPU Metal/window acceleration and audio/camera/sensors/modem (G11).
   Do not enable `display-scan` until `adreno.c` handles `dispcc-mdss-gdscr = 0`.
2. (Code) Keep GPU firmware out of git; test boots put `/fw/` in the RAM disk.
3. (Code) G2 LSE/LDAPR emulation when a later Darwin binary traps.
4. (Safety) Keep every test RAM-only via `fastboot boot`; normal image stays on
   `otg=3 touchscreen=1` and no test args (cpus=1). SMP `cpus=4` is verified in a test boot.
