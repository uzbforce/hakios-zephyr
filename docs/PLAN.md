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

## Phase 1 — Live phone capture and true data (needs the phone; ~1 h)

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

1. **G3/G4 — loader core layout for khaje.** ✅ **Implemented 2026-12-30 on branch `zephyr`**
   (uncommitted, host-tested, not yet on a phone): optional `cores-per-cluster = <4>` in
   `platform { }`; MPIDR for core `c` is `((c / cpc) << 8) | (c % cpc)`; `small-cores` bits use the
   core index (`0x0f` for the A53s); `bootcpu=N`, `cpumask` and `cpus=` keep working on core numbers
   0..7. Changes: `arch/arm64/boot/src/run.c` (`core_mpidr()`, `core_number()`), `platform.h`,
   `tools/boards.py` (schema, platform table, check, COUNTS), `tools/devicetree.py` (detects the
   clustered layout; `small-cores` by index), `_template/soc.dtsi`, `workbench/boards_test.py`
   (`test_cores_numbered_in_clusters`), and `ports/hakios-device-zephyr/soc.dtsi`. Tests: boards_test
   100 OK, loader_boot_test 9 ok, porting_test 48 ok, `make loader` OK; with a temporary `loader { }`
   the generated table has `.cores_per_cluster = 4, .small_cores = 0xf`. On the phone, verify
   `bootcpu=4` → MPIDR `0x100` and that core 5..7 are listed after core 4.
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
4. **First kernel run.** `BENCH_DEFCONFIG=phone_first ./bench run` (or `tools/opencore.sh run`) with
   the rebuilt loader+kernel, `features = <>`, `backlight { type = "soft" }`.
   Expected log lines (from `Documentation/porting.md`): `board: zephyr …: no features listed`,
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

Done 2026-12-31: **USB device mode + console debugging** (test boot `usb=2`, normal boot keeps
`otg=3`): DWC3 CDC-ECM `ue0` at 192.168.7.2/24, live kernel console over UDP to
192.168.7.1:5140, and a raw console shell on TCP 192.168.7.2:2323; host helper
`workbench/usbdebug.sh`. This is an ADB-like console channel, not the Android ADB protocol;
real `adbd` transport is still open (G13).

| # | Piece | What it needs here | Notes / risk |
| --- | --- | --- | --- |
| 1 | Buttons (`buttons-pmic`, `buttons=1`) | confirm PMIC arbiter version and PON/volume GPIO in live tree; `buttons { }` | read-only support already; likely mostly data |
| 2 | Thermal + CPU freq (`thermal { }`, `cpufreq-epss`, `thermal=1/2`, `cpufreq=1`) | `cpufreq { block = "osm" }` already drafted | verify OSM register layout works for SM6225 (docs say OSM supported) |
| 3 | Brightness (`backlight=1/2`) | three clock offsets from `aosp-untested-kernel/5.15.185/drivers/clk/qcom/{gcc,dispcc}-khaje.c`: `gcc_disp_ahb_clk.halt_reg`, `mdss_core_gdsc.gdscr`, `disp_cc_mdss_ahb_clk`; `backlight { type = "dcs" }` | start with `backlight=1` (read only) |
| 4 | Tearing-free frames (`display-scan`, `fb_scan=1`) | `display { intf1 }` already drafted | optional; timer-drawn frames work without it |
| 5 | Touch (`touchscreen=-1` then `1`) | identify controller live (FocalTech FT3683G SPI vs Synaptics TCM I2C); write/adapt driver: FocalTech FTS SPI (adapt `board/fts.c` from FT3658U, cf. topaz/sapphire SM6225 FTS work) or Synaptics TCM; fill `touch { }` or `touch-i2c { }` | without touch the phone is just a picture |
| 6 | SMP (all 4 A73) | G3 loader patch; `cpus=4`, `bootcpu=4`; confirm PSCI starts 0x100-0x103 | A53s stay parked (16K) |
| 7 | GPU Adreno 610v2 (`gpu` feature, `gpu=1`, then `metal=1`) | **new driver path** for pre-GMU A6xx (no `gmu`/`cx_misc`/`rscc`; kgsl-smmu 0x59a0000, gpucc, `cx_dbgc` 0x5961000); zap shader from stock firmware; frequencies 1260…320 MHz; study `upstream/hakios-sapphire-a610` and `upstream/hakios-metal` | biggest driver task after radio; software rendering works without it |
| 8 | UFS native (`ufs=2`, `phone_ufs_check`, then `ufs_native=1`, `phone_perf`) | loader already reads UFS; kernel's own UFS driver against `0x04804000` | only after `phone_ufs_check` says all bytes match |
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
  ARMv8.0 build option + a64emu LSE/LDAPR (G1/G2), A610v2 GPU driver, WCN3950 radio, touch driver.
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
- **2026-12-31, USB device mode**: `usb=2` test image enumerates CDC-ECM (`1209:0001`), `ue0`
  192.168.7.2/24 is up, host ping 3/3; UDP console log on 5140 and raw TCP console shell on
  2323 (`ls /`, `echo`, `ps`) verified on the phone; quiet log had 0 per-event lines. Normal
  boot config restored to `otg=3`.

## Next 10 actions (in order)

1. (Phone) `bash workbench/capture_device.sh`; then in fastboot `bash workbench/capture_fastboot.sh`.
2. (Phone) `tools/opencore.sh dump --root` + `info`; record FB, RAM, panel, touch, boot vars.
3. Rebuild `ports/hakios-device-zephyr` from `live.dts` (`--panel <live>`), add `device/xiaomi/zephyr`
   manifest, build the EFI with `--add-board`.
4. (Host) `QEMU_MEMORY=4G make qemu` baseline; try `opencore qemu <EFI> --duet`.
5. ✅ (Code) loader `cores-per-cluster` support + `tools/devicetree.py` small-cores fix + test —
   done 2026-12-30 on branch `zephyr` (uncommitted); phone verification still pending.
6. (Code) ARMv8.0 kernel build (`XNU_CPU_FLAGS="-march=armv8-a -mtune=cortex-a73"`), QEMU
   `cortex-a72` smoke test, scan for v8.1+ opcodes.
7. (Phone) Phase 3: first `fastboot boot` (OpenDuet only / loader), capture stripes + log.
8. (Phone) Phase 4: kernel with `bootcpu=4 cpus=1`, `phone_first`; iterate to first log lines.
9. (Code) Phase 5: user-space v8.0 emulation (LSE/LDAPR) + identity route; SpringBoard software.
10. Then hardware table Phase 6 in order (buttons → thermal/cpufreq → backlight → scan → touch → SMP →
    GPU → UFS → radio → …).
