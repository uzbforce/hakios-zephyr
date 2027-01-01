# AGENTS.md — instructions for AI sessions in this workspace

> **Made with AI.** This project is built with AI coding agents, with human direction and testing
> on the phone. Say in every commit and PR what you verified and what you did not. Never present
> a guess as a fact.

Read this file first, then `docs/PORTING_STATUS.md` (what is true now), `docs/PLAN.md` (order of
work), `docs/HARDWARE_INVENTORY.md` (the phone's facts and their evidence) and `CONTRIBUTING.md`.

## Mission

Native HakiOS port (XNU + Darwin user space) to the **Xiaomi Redmi Note 17 4G (`zephyr` / `p19a`,
SoC SM6225 "khaje", Adreno 610 v2, WCN3950)**. Work from the HakiOS `common` upstream with its
OpenCore/OpenDuet RAM boot (`fastboot boot`), **not** from the Android GSI. The agent is the main
worker: investigate, document, build, test, and report briefly.

The target phone has an unlocked bootloader and SukiSu root. It is not always connected — check
`adb devices` before planning phone steps. Never write personal data (passwords, serial numbers,
MAC, IMEI, dumps) into this repository.

## Repositories (published 2026-12-31; latest state 2027-01-01)

| Repository | Branch | What goes there |
| --- | --- | --- |
| [`uzbforce/hakios-zephyr`](https://github.com/uzbforce/hakios-zephyr) (this workspace) | `main` | Docs, status, plan, inventory, test matrix, source ledger, `workbench/` tools. `ports/hakios-device-zephyr` is a submodule. |
| [`uzbforce/hakios-device-zephyr`](https://github.com/uzbforce/hakios-device-zephyr) | `main` | Device package only: `board.dts`, `soc.dtsi`, `NOTES.md`, `BUILDING.md`. |
| [`uzbforce/hxnu-mainline-kernel`](https://github.com/uzbforce/hxnu-mainline-kernel) | `zephyr` (default branch of the fork) | Kernel, loader, OpenCore/OpenDuet, tools, drivers. Fork of `oosexgang/hxnu-mainline-kernel`. Base: `common` at `af2c2899`. |

Upstream later rewrote `common` (`hxnu-12377.121.6`, new layout) with **no merge base** with
`zephyr`. Do not merge or force-push `common` into `zephyr`. Port the work to the new layout as
a separate project later.

The local checkout `upstream/hakios-xnu-kernel` is on branch `zephyr`; its changes are exported
to the kernel repo (overlay/patches/top-level files and `drivers/board/usb_*`). The assembled
tree `upstream/xnu-12377-hakios` holds Apple's files and is never pushed; keep it clean after
`kernel/export.sh`.

## Hard rules

1. **Phone safety.** Only RAM boots: `fastboot boot`, `./bench run`, `tools/opencore.sh boot/run`.
   Never `fastboot flash`, `erase`, `-w`, `set_active`, format, or `ufs_write=1`, or the OpenCore
   `save` profile unless the user asks for that exact storage change. A hang comes back by
   holding Power ~15 s; Android boots again.
2. **No leaking.** Never commit or publish Apple files (IPSW content, `DeviceTree*.bin`,
   `identity.bin`, `ios27/`), vendor firmware, `firmware-extract/` (stock or live dumps),
   `*.dtb`/`*.dtbo`, device-tree dumps, serial numbers, MAC addresses, IMEI, `fastboot getvar`
   output, phone logs, keys or home-directory paths. Live captures go under
   `firmware-extract/live/` and are redacted before quoting in docs.
3. **Evidence tags.** In `docs/HARDWARE_INVENTORY.md` and package notes keep `[DTB]` (stock
   device trees we extracted), `[DOC]` (docs/other ports), `[LIVE]` (seen on the phone). Never
   turn a guess into a fact. `ro.board.platform=bengal` is a trap: the SoC is **khaje / SM6225**
   (`qcom,msm-id = 0x206`).
4. **Edit existing files before creating new ones; do what was asked, no unrelated churn.**
5. **Logs and dates.** Local build/run logs go to `logs/` (gitignored). Record every phone run
   with the sheet in `docs/TEST_MATRIX.md`. Quote only redacted log lines in docs.
6. **Reply briefly, simple English (ASD-STE100), in the user's language.** Ask when a decision
   would be expensive to undo or truly ambiguous; otherwise proceed and say what you chose.
7. **Keep docs current.** After a meaningful result update `docs/PORTING_STATUS.md` (date,
   command, log, outcome) and the package `NOTES.md` when phone facts change.

## Save every successful update

After a change builds and passes its checks:

- **If your GitHub account owns the repository** (has push access): commit the change and push it
  to the repository's branch (`main` for this workspace and the device package; `zephyr` for the
  kernel fork, or the branch you work on).
- **If your account does not own the repository** (you work from a fork): commit the change on a
  branch in your fork, push that branch, and open a pull request:
  - workspace: `uzbforce/hakios-zephyr`, base `main`
  - device package: `uzbforce/hakios-device-zephyr`, base `main`
  - kernel: `uzbforce/hxnu-mainline-kernel`, base **`zephyr`**

Also:

- Never push to another person's branch or to an upstream you do not own.
- One topic per commit. The subject says what changed; the body says why and how it was verified.
  End AI-written commits with the AI co-author footer.
- Never commit Apple files, vendor firmware, device dumps, logs/build output, passwords or
  personal data. `ports/hakios-device-zephyr` changes belong in its own repo (make the commit
  there, then update the submodule pointer here).
- After a kernel change from the assembled tree, run `kernel/export.sh` and `kernel/verify.sh`
  before committing.

## Workspace map

```
hakios-zephyr/
├── README.md, AGENTS.md, CONTRIBUTING.md, LICENSE
├── docs/            HARDWARE_INVENTORY, PORTING_STATUS, PLAN, TEST_MATRIX, BOOT_CHAIN, SOURCE_LEDGER, raw/
├── workbench/       env.sh, extract_stock.py, capture_device.sh, capture_fastboot.sh, backup_partitions.sh, usbdebug.sh, usbdebug.py
├── ports/hakios-device-zephyr/   submodule: device package repo
└── .github/         CI (workspace checks) and PR template

Local-only (gitignored): upstream/ (hakios-xnu-kernel, xnu-12377-hakios, xnu-12377-hakios-deps,
xnu-uefi, xnu-hackios-userland, hakios-metal, hakios-sapphire-a610, hxnu-modem-engine), reference/,
tools/ (theos, sdks), firmware-extract/, logs/, build/, pics/, workbench/ref-alioth-usb/.
```

## Environment setup (every new shell)

```sh
. workbench/env.sh
# sets HAKIOS, HAKIOS_WS, THEOS, DARWIN_SDK, XNU_SRC, XNUDEPS, PORT_REPO, LIVE_CAPTURE; cd $HAKIOS
```

Local host tools: `clang`/`lld`/`ld64.lld`, `dtc`, `fdtget`/`fdtput`, `qemu-system-aarch64`,
`qemu-aarch64`, `edk2-aarch64` firmware, `aarch64-linux-gnu-gcc`, `shellcheck`, `ruff`, Python 3,
theos cctools (`$THEOS/toolchain/linux/iphone/bin`), iPhoneOS 16.5 SDK (`$DARWIN_SDK`).
For a fresh clone use `Documentation/building.md` in the kernel repo for the Darwin toolchain.

## Baseline commands (2026-12-31)

| Task | Command |
| --- | --- |
| Board package | `tools/device.py add --from $PORT_REPO`, `tools/boards.py check`, `tools/boards.py status zephyr`, `tools/boards.py compare zephyr --dts $LIVE_CAPTURE/live.dts` |
| Loader | `make loader` → `arch/arm64/boot/loader.efi` |
| Loader UEFI boot in QEMU | `workbench/loader_boot_test.sh arch/arm64/boot/loader.efi` (9 checks) |
| Board/core tests | `python3 workbench/boards_test.py` (101 OK), `workbench/porting_test.sh` (48 checks) |
| Kernel (real link, cctools) | `XNU_CPU_FLAGS="-march=armv8-a -mtune=cortex-a73 -DHAKIOS_ARM_V80=1" kernel/build.sh -j8` → `$XNU_SRC/BUILD/obj/mach.development.bcm2837` (~19.5 MB) |
| Kernel (LLVM check) | `make kernel-check` (overwrites the cctools kernel; rebuild with cctools for a phone image) |
| Kernel in QEMU | `QEMU_MEMORY=4G make qemu` (boots to shell; 3 known upstream/QEMU check failures, see PORTING_STATUS §3) |
| OpenCore | `tools/opencore.sh validate`, `tools/opencore.sh pack boot/opencore/out/mivendor/EFI`, `tools/opencore.sh qemu <EFI> --duet` |
| Phone capture | `bash workbench/capture_device.sh` (Android+root), `bash workbench/capture_fastboot.sh` (bootloader) |

Known upstream failures at `af2c2899` (not caused by this workspace): `make check` stops at
`lint` (`tools/components.py check`: files removed upstream are still pinned), `docs-check`
(`Documentation/boot-args.md`), and a few stale tests in `make test` (`tools_test.py`,
`maintainers_test.py`, `mkimage26` helper, `bootargs_test.py`). Do not "fix" these unless the
task needs it.

### Phone boot path (verified 2027-01-01)

- RAM only: `adb reboot bootloader` → `fastboot boot boot/opencore/out/mivendor/boot.img`.
- Normal boot args: `-v cpus=1 console_screen=1 console_scale=2 launchd_unsecure_cache=1
  thermal=0 bootcpu=4 otg=3 touchscreen=1`. Test-only args: `otg_debug=1`, `otg_poll_us=N`,
  `loader_return_after=N return_fast=1`, `backlight=1/2`, `buttons=1`, `cpufreq=1`, `cpus=4`
  (tested: four A73s), `thermal=1/2`, `th_trip=N th_clear=N`, `touchscreen=-1` (look only),
  `fts_trace=1`, `fts_spi_hz=N`. USB device mode test boot: replace `otg=3` with `usb=2`
  (`usb=1` probe only; `usb=` and `otg=` together start neither); host helper
  `workbench/usbdebug.sh {net,log,shell,status}`. Reboot from the shell:
  `sysctl kern.hakios.restart_phone=1`.
- Loader log: last 8 MB of the `rawdump` partition (`LOG_PARTITION "rawdump"`,
  `LOG_PARTITION_OFFSET 0x12400000` in `arch/arm64/boot/src/conventions.h`):
  `adb exec-out "su -c 'dd if=/dev/block/by-name/rawdump bs=4096 skip=74752 count=512 2>/dev/null'"`.
- Build image steps: `kernel/build.sh` → copy `mach.development.bcm2837` to
  `boot/opencore/out/mivendor/EFI/OC/Kernel/kernel` → `tools/opencore.sh validate` →
  `tools/opencore.sh pack boot/opencore/out/mivendor/EFI`.

## Main open technical problems (see `docs/PORTING_STATUS.md` §7)

- **Next items — bring-up drivers:** WCN3950 CNSS radio (G9); GPU A610 v2 bring-up self-test is
  verified (`gpu=1`, firmware in `/fw/`), with Metal/window acceleration still to build. Audio/camera/sensors/modem later (G11), Darwin user-space images and
  tools (G10). Do not enable `display-scan` until `adreno.c` handles
  `dispcc-mdss-gdscr = 0`. Real ADB protocol / `adbd` is still open: the current USB device mode
  is CDC-ECM `ue0` + live UDP console log (5140) + raw TCP console shell (2323).
- **G2 ARMv8.0 user space:** Darwin 26/27 arm64e uses LSE atomics + `LDAPR`; `a64emu.c` lacks
  both. Prior art on branch `gsi` (`gsi/kernel/gsi_lse.c`, `gsi_atomics.s`, `gsi/stub/a64v80.h`)
  and in `reference/ios-topaz`, `reference/ios-sapphire`. Ramdisk tools run without traps so far.

Done and verified on the phone: live capture (2026-12-31) and live-derived package `a7cc28d`
(active panel `p19a_38_0e_0a_mp`, FT3683G SPI, 4 GB RAM, A610v2); FocalTech FT3683G SPI touch
(`touchscreen=1`, kernel `f4475521`, package `c173d22`: ID `0x5572`, firmware `0x33`, GENI SPI
9.6 MHz, five decoded touch-down events, no rejected reports; shell `input` not run); thermal
limiter (`thermal=1`: TSENS hottest 30.7–31.1 C, matching Android `cpu-1-3` 31.1 C; `thermal=2`
test held group 0 rows 6 -> 3 and restored 6; normal image keeps `thermal=0`); DCS backlight
(`backlight=1` DSI probe, `backlight=2` brightness sent/restore 265; no MDSS GDSC so kernel
`7d6266cb` skips the GDSC check when offset is 0; visible change not checked); `buttons-pmic`
(`buttons=1`: PMIC arbiter 0x50010000, PM6125 keys); `cpufreq-epss` (`cpufreq=1`: group 0
row 4 -> 6 at 1900 MHz, loop 34 -> 49); ARMv8.0 kernel build (G1); loader core layout
`cores-per-cluster` (G3/G4) and same-cluster SMP order (kernel `dad39370`: `cpus=4` starts
MPIDR `0x100-0x103`, all four A73s; the first test on `7d6266cb` picked A53 `0x3`); A73-only
16K pages with `bootcpu=4` (G5); GICv3 Group 1 + timer
INTID 19; cache coherency between loader and kernel cores; loader log in `rawdump` + ramoops;
auto-return; PAN/UAO guards; USB OTG host keyboard/mouse (`otg=3`, logs/auto5.txt); and USB
device mode (`usb=2` test boot: CDC-ECM `ue0` 192.168.7.2/24, UDP console log to
192.168.7.1:5140, raw TCP console shell on 2323; helper `workbench/usbdebug.sh`; not the ADB
protocol); UFS native reads (`ufs=2 ufs_native=1 ufs_native_check=1`: 37 spans,
481,501,184 bytes, 0 `NOT THE SAME`, 0 failed reads; `logs/ufs-run6-raw.txt`); and the Adreno
610 v2 GPU bring-up (`gpu-a610v2`, `gpu=1` with firmware in `/fw/`: power 300 MHz, zap shader
through TrustZone, SMMU translations, CP `ME_INIT` + `SET_SECURE_MODE 0` + fence word
`0xa6100001` through the SMMU, stopped again; `logs/gpu-a610-run5-raw.txt`; no Metal yet).

## Next steps

1. WCN3950 radio, GPU Metal/window service, and G2 when a later Darwin binary traps.
   Keep USB device mode off unless `usb=2` is
   set; `usb=` and `otg=` conflict and start neither. Normal image keeps `cpus=1` for now;
   `cpus=4` is verified in a test boot; touch is verified and stays on (`touchscreen=1`).
2. Save every successful update: commit/push per the rules above; keep normal boot args at
   `otg=3 touchscreen=1` (no test args) after each test.

## Style of work

- Batch tool calls; write docs as you learn.
- Never claim a phone behavior you did not see; distinguish "builds", "host test passes",
  "QEMU passes", "seen on the phone".
- When blocked on the phone, continue host-side work (loader tests, QEMU, board tooling, docs).
