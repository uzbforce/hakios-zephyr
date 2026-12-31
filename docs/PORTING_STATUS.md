# Porting status — zephyr

Snapshot: **2026-12-31**. Phone boots via `fastboot boot` (RAM only). Normal image (`otg=3`)
reaches the OpenCore boot menu, runs `startup.sh` and reaches the shell on one Cortex-A73. Test
image (`usb=2`) also gives a CDC-ECM USB link with a live console log and a raw console shell.
Read `PLAN.md` for the phase definitions and `HARDWARE_INVENTORY.md` for the phone's facts.

## 1. One-line state

Workspace, stock + live data, loader, OpenCore and an ARMv8.0 kernel run on the phone via
`fastboot boot` (no storage write). Boot #6 reached the XNU user-space boot menu on the A73;
boot #7 showed dead timers (heartbeat stayed 1); boot #8 added the GICv3 Group 1 fix. Trace23/24
enable the real virtual timer PPI 19 from the device-tree property `virtual-timer-intid`, reach
the RAM disk (`md0`), load `/sbin/launchd`, run the OpenCore menu and `startup.sh`, and reach the
interactive shell. USB OTG host + SC6601 boost now work on the phone: an OTG USB keyboard types
at the shell, a USB mouse works, and USB debug lines stay off the screen in the normal image
(`otg=3` only). USB device mode (`usb=2`, test image) also works: DWC3 CDC-ECM `ue0` at
192.168.7.2/24, live kernel console over UDP to 192.168.7.1:5140, and a raw console shell on TCP
192.168.7.2:2323. This is an ADB-like console channel, not the Android ADB protocol. Next: the
remaining bring-up drivers; G2 (LSE/LDAPR user-space emulation) still needs a check against later
binaries.

## 1a. Phone runs (RAM only, `fastboot boot`)

Boot args: `-v cpus=1 console_screen=1 console_scale=2 launchd_unsecure_cache=1 thermal=0 bootcpu=4 otg=3`.
Test-only args (not in the normal image): `otg_debug=1` (USB log lines on screen),
`loader_return_after=N return_fast=1` (return to loader/Android after N seconds and save the
full kernel log to `rawdump`), and USB device mode: replace `otg=3` with `usb=2` (never both;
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
`logs/loader-build-zephyr.log`.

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

State after `tools/device.py add --from …` and `tools/boards.py check`:

- `tools/boards.py check` → **passes** ("3 boards, 3 SoCs: ok") with `backlight { type = "soft" }`.
- `tools/boards.py doctor zephyr` lists 5 things before the first boot (Mu-Silicium-route wording):
  the three clock offsets (for DCS backlight/display-scan), `uefi { }` + `firmware/zephyr/uefi/`
  (not used by our OpenCore route), `loader { }` (`fb-base`) and `io-base`/`io-size` in
  `platform { }`.
- `tools/boards.py status zephyr`: cpufreq-epss and buttons-pmic "can be listed"; everything else
  needs SoC/board sections or drivers that do not fit zephyr (see gap register).

Package facts and open bugs:

| Item | Value in draft | Status |
| --- | --- | --- |
| Source tree | `vendor_boot-dtb-07.dtb` + guessed overlay `dtbo-21.dtb` → `merged-draft.dts` | **draft**: live FDT may apply another overlay |
| Panel | `qcom,mdss_dsi_p19a_38_0e_0a_new_p10_video_dphy`, 1080×2396@120, DCS 5..4095 init 265 | draft; live `msm_drm.dsi_display0=` decides (also 1080×2392 "nt36532 COST" variant exists) |
| Backlight | `soft` for now | switch to `dcs` after the three khaje clock offsets |
| buttons | `pon = <0x008>`, `volume-up = <0x0c4>` (PM6125) | from draft overlay; confirm live |
| mic | `codec-reset = <92>` | from draft overlay; WCD937x, driver is WCD938x-only today |
| clocks | gcc 0x01400000, dispcc 0x05f00000; **missing** `gcc-disp-ahb-cbcr`, `dispcc-mdss-gdscr`, `dispcc-mdss-ahb-cbcr` | get from `aosp-untested-kernel/5.15.185/drivers/clk/qcom/{gcc,dispcc}-khaje.c` |
| display / tsens / cpufreq / spmi / pins / platform (gic, ufs) | from base DTB (see inventory §13) | addresses solid [DTB]; `platform` wrong for cores (below) |
| `platform { cores = 8; core-shift = 8; cores-per-cluster = 4; small-cores = 0x0f }` | **fixed in the package** (+ loader/tool support on branch `zephyr`, G3/G4) | generates `.cores_per_cluster = 4` in `platform_zephyr` (tested with a temporary `loader { }` section); not run on the phone yet |
| `loader { }`, `io-base/io-size`, `uefi { }`, `boot { }` | absent | `loader { fb-base }` after live capture; `io-base = 0x00400000`, `io-size = 0x3FC00000` candidate (covers all khaje blocks, 0x00400000–0x40000000); `uefi { }` not needed on the OpenCore route; `boot { fastboot-product = "zephyr"? }` from `fastboot getvar product` |
| `features` | `<>` (none) | on purpose |

## 5. What is verified vs. what waits for the phone

Verified (from stock images or host):

- HyperOS 4.0.4 boot/vendor_boot/dtbo structure and the Khaje base DTB contents (inventory, [DTB]).
- CPU regs `0x0..0x3`, `0x100..0x103` (also confirmed in the OSS kernel `khaje.dtsi`).
- GPU node is pre-GMU A6xx; WCN3950 is CNSS-style; DSI/DPU/cpufreq/TSENS/SPMI addresses.
- Draft panel geometries: 1080×2396 (family A) and 1080×2392 (family B), both 120 Hz video mode.

Waiting for the live phone (`firmware-extract/live/`):

- Panel variant and real resolution; actual overlay set; touch controller; RAM size and memory map;
  framebuffer; fastboot vars; PMIC list; firmware file names; MIDR/features; GPU speed bin;
  sensors' bus; charger/gauge; slot/layout; the phone's build fingerprint (vs the stock images we have).

## 6. Run log (newest first)

| Date | What | Command | Result |
| --- | --- | --- | --- |
| 2026-12-31 | USB device mode + live console/shell **verified on the phone** (test image, `usb=2`; normal config restored to `otg=3`) | `kernel/build.sh -j8`; `tools/opencore.sh validate/pack`; `fastboot boot`; host `workbench/usbdebug.sh` | CDC-ECM enumerated (`1209:0001`), `usbdev: ue0 192.168.7.2/24 up`, host ping 3/3; UDP log captured boot and shell; TCP 2323 returned `ls /`, `echo FINAL_SHELL_OK`, `ps`; quiet build had 0 per-event lines; `usbdev: host` / shell threads active; auto-return config kept for the test |
| 2026-12-31 | Published the work to GitHub (3 repos) | `gh repo create` / `gh repo fork`; `git push` | `uzbforce/hakios-zephyr` (`main`), `uzbforce/hakios-device-zephyr` (`main`, submodule of workspace), `uzbforce/hxnu-mainline-kernel` (fork, branch `zephyr` default). README/AI disclosure, CONTRIBUTING, AGENTS.md save rule, PR templates and CI added; host checks run locally (see workspace AGENTS.md) |
| 2026-12-31 | Upstream check (`oosexgang` org) + export of kernel edits to the HakiOS repo | `git fetch` / `git ls-remote`; clone `hxnu-modem-engine`; `kernel/export.sh ../xnu-12377-hakios` | `hxnu-mainline-kernel` `common` rewritten to `hxnu-12377.121.6` (no merge base with `af2c2899`; new layout; no zephyr board; no USB device mode); `hxnu-metal-engine` rewritten (A635 only, CPU fallback); new `hxnu-modem-engine` cloned; userland +1 commit; `xnu-uefi` unchanged. Kernel/USB/GIC/ARMv8.0/loader edits exported into the HakiOS repo (`kernel/overlay`, 7 patches, `arch/arm64/kernel`, 14 new `drivers/board/usb_*`); assembled tree clean at `e6804bf`; nothing committed or pushed yet |
| 2026-12-31 | USB host / OTG input **verified on the phone** (`logs/auto5.txt`) | `kernel/build.sh -j8`; `tools/opencore.sh validate/pack`; `fastboot boot` | SC6601 boost + VBUS ~5006 mV; keyboard `1a2c:4fe8` (SEMICO) types at the shell (`help`, commands) and RGB change works; mouse `1bcf:08b8` works (boot protocol, RGB button); fixed loader return stub `PAN`/`UAO` guards for ARMv8.0; auto-return saved the full log; removed periodic `GET_REPORT` diagnostic and test boot args from `config.plist` (normal args now `... bootcpu=4 otg=3`), so USB logs no longer print on screen; clean image rebuilt (kernel 19,483,880 B, `boot.img` 96 MiB) and booted |
| 2026-12-31 | USB host / OTG keyboard driver (zephyr) | `kernel/build.sh -j8`; `tools/opencore.sh validate/pack` | built and packed; new `bsd/dev/board/usb_host_zephyr.c` + `usb_lp_*.c/h` (libpayload xHCI/USB), boot-arg `otg=3`, NU6601 boost/TCPC, DWC3 host switch, HID keyboard to `cons_cinput()` |
| 2026-12-30 | LLVM check build (`make kernel-check`) | `XNU_WARNINGS=1` | **ok**, 18,460,472 B, no warning in HakiOS' files |
| 2026-12-30 | QEMU baseline with LLVM kernel | `QEMU_MEMORY=4G make qemu` | boots to shell; 3 failures as with cctools: second processor, 440 Hz tone, xattr ENOATTR; `qemu_kernel` scripts 2/3 not reached. Likely QEMU-version/host issue |
| 2026-12-30 | **G3/G4 loader core layout + tool** | edits on `zephyr` branch (uncommitted): `run.c`, `platform.h`, `boards.py`, `devicetree.py`, `_template/soc.dtsi`, `boards_test.py`; package `soc.dtsi` updated | host tests: `boards_test.py` 100 OK, `loader_boot_test.sh` 9 ok, `porting_test.sh` 48 ok, `make loader` OK; table shows `.cores_per_cluster = 4, .small_cores = 0xf`; **not run on a phone** |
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
| G3 | Loader builds core MPIDRs as `core << core_shift`; khaje needs cluster/core layout (`0x000-0x003`, `0x100-0x103`) | cannot start kernel on A73 (`bootcpu=4` → 0x400) or use SMP | optional `cores-per-cluster = <N>` in `platform { }`: MPIDR = `((c/N) << 8) | (c % N)`; helper `core_mpidr()` / `core_number()` in `run.c` used for `bootcpu=`, core list and `small-cores` | **implemented on branch `zephyr` (uncommitted), host tests pass; not run on a phone** |
| G4 | `tools/devicetree.py` computed `small-cores` by `mpidr >> core_shift`, giving `0x1` instead of `0x0f` for khaje | wrong cluster type for kernel scheduler | same change: `from_dts` detects the clustered layout, sets `cores_per_cluster` and computes `small-cores` by core index; package now `0x0f`; test `test_cores_numbered_in_clusters` added | **implemented (uncommitted), tests pass** |
| G5 | XNU arm64 uses 16K pages; Cortex-A53 lacks 16K, A73 has it | kernel cannot run on A53 | run kernel on A73 via loader `bootcpu=4` (`othercore.c` path); park A53s; verify on phone (topaz: gold-only 16K works) | **verified on phone**: kernel runs on core 0x100 (MPIDR 0x80000100), `cpus=1`, 16K pages OK |
| G6 | Current `gpu-a660` driver needs A660+ with GMU register set; Adreno 610 v2 (`0x6010001`) has no GMU/cx_misc/rscc, has kgsl-smmu `0x59a0000`, gpucc, `cx_dbgc` `0x5961000`, zap region | Metal/GPU acceleration not available; software rendering works without it | new A610v2 driver path (study `hakios-sapphire-a610`, `hakios-metal`, Linux msm a6xx); add `gpu { }` / `adreno { }` data + `Scale/features`; zap shader from stock firmware | open |
| G7 | Panel variant and DCS backlight clock offsets unknown | wrong panel values, no brightness control (soft dim works) | live cmdline + `gcc-khaje.c`/`dispcc-khaje.c` offsets; keep backlight `soft` meanwhile | partly open |
| G8 | Touch controller is FocalTech FT3683G (SPI) or Synaptics TCM (I2C); no matching HakiOS driver today | no touch without a driver | identify live, then adapt FTS SPI (`fts.c` FT3658U) or write TCM driver, or `touch-ft5x06` if it is an I2C FocalTech part | open |
| G9 | Radio is WCN3950 CNSS-style, not WCN6750 ath11k | no Wi-Fi/BT | later-phase port using topaz/sapphire integrated references; firmware from phone | open (later) |
| G10 | Darwin images need owner's Apple IPSW (`ios27`) + unpublished `darwin-renoir` tools | cannot build Darwin user space from public repo alone | investigate reproducible path; GSI has Darwin 27.2 pieces (do not redistribute Apple files) | open (large unknown) |
| G11 | Audio (WCD937x/Bolero + OCA72xxx/FS1815 amps) vs WCD938x/AW88261 drivers; sensors likely on SLPI; camera SM7325-specific; modem SM7325-tied | later features | one by one in Phase 6 | open (later) |
| G12 | Live-phone facts missing | everything phone-specific is provisional | `capture_device.sh`, `opencore dump --root` | blocked on phone |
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
| D10 | No storage writes while porting; `backlight = soft` until clock offsets are filled | safety + `boards.py check` requirement |
| D11 | Core layout: optional `cores-per-cluster = <N>` in `platform { }` (MPIDR = `((c/N)<<8) | (c%N)`), not an explicit MPIDR table | smallest change that keeps `core` numbers 0..cores-1 for `bootcpu=`, `cpumask`, `small-cores` and the kernel's `cpus=`; khaje is 2 × 4 |
| D12 | `make qemu` baseline: the LLVM-linked kernel (`make kernel-check`) behaves the same as the cctools kernel (boots, same 3 failed checks) | so the 3 failures are not the linker; leave them alone for now (note: after `make kernel-check`, `BUILD/obj/mach.development.bcm2837` is the LLVM-linked kernel — rerun `kernel/build.sh` with cctools for a phone image) |

## 9. Immediate next step

1. USB keyboard/mouse input (`otg=3`) and USB device debugging (`usb=2`: CDC-ECM `ue0`, UDP
   console log on 5140, raw TCP console shell on 2323) are verified. The normal boot config keeps
   `otg=3`; use `usb=2` in a test image and `workbench/usbdebug.sh` on the host. Reboot from the
   shell with `sysctl kern.hakios.restart_phone=1`; use `otg_debug=1` only when USB host logs are
   needed.
2. Next priority: the remaining bring-up drivers: display/backlight, touch, buttons, thermal/
   cpufreq, storage and radio. A real ADB protocol transport is optional later (G13).
3. Check later Darwin user binaries for LSE/LDAPR traps (G2) and the remaining gaps in §7.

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

Published repositories (2026-12-31): workspace
[`uzbforce/hakios-zephyr`](https://github.com/uzbforce/hakios-zephyr) (`main`; docs, workbench,
device package as submodule), device package
[`uzbforce/hakios-device-zephyr`](https://github.com/uzbforce/hakios-device-zephyr) (`main`), and
the kernel fork [`uzbforce/hxnu-mainline-kernel`](https://github.com/uzbforce/hxnu-mainline-kernel)
(branch `zephyr`, default branch of the fork; base `af2c2899`, do not merge the rewritten
`common`).
