# HakiOS on Redmi Note 17 4G (`zephyr` / `p19a`) — workspace

> **Made with AI.** This project is built with AI coding agents, with human direction and testing
> on the phone. AI writes most of the code, documentation and commits. A person reviews the work
> and runs the phone tests. Do not trust a claim until a build, a test or a phone log shows it.

This is the workspace and documentation repository for a **native HakiOS (XNU + Darwin user
space) port** to the Xiaomi Redmi Note 17 4G (`zephyr` / `p19a`): SoC **SM6225 "khaje"**
(marketed "Snapdragon 6s 4G Gen 2"), **Adreno 610 v2**, **WCN3950** Wi-Fi/BT. The target is a real
port booted from RAM via OpenCore/OpenDuet (`fastboot boot`) — **not** the Android GSI.

Started 2026-12-30. Current phase: RAM boot reaches the XNU shell on one Cortex-A73; USB OTG host
keyboard/mouse works; DWC3 device mode gives a USB Ethernet live log and a raw console shell.
Live capture (2026-12-31) fixed the phone data, and test boots verified DCS backlight, PM6125
buttons, EPSS cpufreq, four-core SMP, the FocalTech FT3683G touch driver, the thermal limiter and
native UFS reads. RAM test boot verified the Adreno 610 v2 GPU bring-up (power, zap shader, SMMU, CP self-test; GPU stopped again). Next: WCN3950 radio (G9).

## The three repositories

| Repository | What it holds | Branch |
| --- | --- | --- |
| [`uzbforce/hakios-zephyr`](https://github.com/uzbforce/hakios-zephyr) (this repo) | Workspace docs: status, plan, hardware inventory, boot chain, test matrix, source ledger; `workbench/` capture and extraction tools; the device package as the submodule `ports/hakios-device-zephyr` | `main` |
| [`uzbforce/hakios-device-zephyr`](https://github.com/uzbforce/hakios-device-zephyr) | Device package for this phone: `board.dts`, `soc.dtsi`, `NOTES.md`, `BUILDING.md`; CI that validates the package with the kernel tools | `main` |
| [`uzbforce/hxnu-mainline-kernel`](https://github.com/uzbforce/hxnu-mainline-kernel/tree/zephyr) | Fork of [`oosexgang/hxnu-mainline-kernel`](https://github.com/oosexgang/hxnu-mainline-kernel): kernel, loader, OpenCore/OpenDuet, tools and drivers. The port work is on branch `zephyr` (default branch of the fork), based on upstream `common` at `af2c2899` | `zephyr` |

How they fit: the kernel repo builds the loader and kernel from its own source plus the device
package; the workspace repo records what is true on the phone and how to test it. The kernel's
upstream later rewrote `common` (`hxnu-12377.121.6`, new layout) with no merge base with
`zephyr`; do not merge it into `zephyr`.

## Current state (2027-01-01)

Verified on the phone with RAM-only `fastboot boot`:

- The loader starts the kernel on the first Cortex-A73 (core 4, MPIDR `0x100`) with 16K pages.
  The A53 cores stay parked (they lack 16K pages).
- The kernel reaches XNU, loads `/sbin/launchd`, shows the OpenCore boot menu, runs `startup.sh`
  and reaches the console shell prompt `#`.
- Timers work: GICv3 Group 1 fix and virtual timer INTID 19 from the loader
  (`virtual-timer-intid` property).
- Loader log comes back through the last 8 MB of `rawdump` and ramoops; auto-return to Android
  saves the full kernel log. `sysctl kern.hakios.restart_phone=1` reboots the phone from the
  shell.
- USB OTG host works with `otg=3`: SC6601/NU6601 boost and TCPC come up (VBUS ~5006 mV), an OTG
  keyboard types at the shell, a USB mouse works.
- USB device mode works with `usb=2` (test boot; replace `otg=3`, never set both): DWC3 CDC-ECM
  gives `ue0` at 192.168.7.2/24, the kernel console streams as UDP datagrams to 192.168.7.1:5140,
  and a raw console shell listens on TCP 192.168.7.2:2323. Host helper: `workbench/usbdebug.sh`.
  This is an ADB-like console debugging channel, not the Android ADB protocol.
- Live device package (2026-12-31 capture): active panel `qcom,mdss_dsi_p19a_38_0e_0a_mp_video_dphy`
  (1080x2396@120), FocalTech FT3683G touch on SPI SE2 (`fts_ts`), Adreno 610 v2 (1260…320 MHz),
  4 GB RAM, 1080x2396 framebuffer at 0x5c000000.
- DCS backlight works with `backlight=1` (DSI 0x5e94000 version 2.4, on, video) and `backlight=2`
  (sent brightness 5..4095, restored 265 at run end; the visible brightness change was not
  checked). SM6225 has no MDSS GDSC, so the package sets `dispcc-mdss-gdscr = 0` and the kernel
  skips that check when it is 0.
- `buttons-pmic` and `cpufreq-epss` work with `buttons=1 cpufreq=1`: PMIC arbiter `0x50010000`
  reads the PM6125 power/volume keys; cpufreq group 0 moved row 4 -> 6 at 1900 MHz (loop 34 -> 49).
- SMP works with `cpus=4` (test boot; loader `dad39370` and kernel `7d6266cb`): all four Cortex-A73
  cores (`MPIDR 0x100..0x103`) run. The first test picked an A53 core, which led to the loader's
  same-cluster ordering fix; the normal image still uses `cpus=1`.
- FocalTech FT3683G touch works with `touchscreen=1` (now in the normal boot args): GENI SPI SE2
  at 9.6 MHz, GPIO-switched IOVDD 111 and AVDD 35, ID `0x5572`, firmware `0x33`. The final RAM
  test boot decoded five touch-down events with no rejected reports and posts to
  `/dev/hakios-touch`; the shell's `input` program reads that device (the program was not run in
  this test).
- Thermal limiter works with `thermal=1` and `thermal=2`: TSENS at `0x04411000` read
  `30.7–31.1 C`, matching Android's hottest zone `cpu-1-3` (`31.1 C`) just before the test;
  with `cpufreq=1` and a temporary 25 °C trip point, `thermal=2` held group 0 row 6 -> 3 and
  restored row 6 at run end. Normal image keeps `thermal=0` (no periodic log on screen).
- UFS native reads work: a RAM test boot with `ufs=2 ufs_native=1 ufs_native_check=1` checked
  37 spans (481,501,184 bytes) through the loader and the kernel's own UFS driver with 0
  `NOT THE SAME` bytes and 0 failed reads; the native driver did 1,854 reads with 0 errors.
  Fixes: map UEFI's command descriptor page separately (`ufshc.c`), and give the loader's live
  log read-back its own buffer (`logstore.c`); normal boot args keep UFS off.
- GPU Adreno 610 v2 bring-up works with `gpu=1` and the phone's firmware in the RAM disk's
  `/fw/`: `powered: RBBM_STATUS 0x1, gfx3d 300 MHz`, zap shader loaded through TrustZone,
  SMMU stage-1 tables mapped the SQE, ring and fence page, and the CP ran `ME_INIT`,
  `SET_SECURE_MODE 0` and wrote `0xa6100001` through the SMMU; the driver then stopped the GPU
  again. No Metal/window acceleration yet; normal boot args keep `gpu` off.
- Normal boot args: `-v cpus=1 console_screen=1 console_scale=2 launchd_unsecure_cache=1
  thermal=0 bootcpu=4 otg=3 touchscreen=1` (test args are removed after each test).

Not done yet: real ADB protocol / `adbd` (the device mode above is CDC-ECM plus a raw console
shell), GPU acceleration/Metal (the A610 v2 driver only runs the bring-up self-test), radio,
audio, camera, sensors, modem, and
LSE/LDAPR emulation for later Darwin user binaries. See `docs/PORTING_STATUS.md` §7 for the gap
register.

## What is in this repository

```
hakios-zephyr/
├── README.md, AGENTS.md, CONTRIBUTING.md, LICENSE
├── docs/
│   ├── PORTING_STATUS.md     where we are: boot table, checks, gap register, upstream watch
│   ├── PLAN.md               phases 0–7 with commands, exit criteria and risks
│   ├── HARDWARE_INVENTORY.md the phone's hardware, value by value, with evidence tags
│   ├── BOOT_CHAIN.md         how OpenDuet → loader → XNU starts and what zephyr adds
│   ├── TEST_MATRIX.md        host checks, ./bench defconfigs, boot args, phone-run record sheet
│   ├── SOURCE_LEDGER.md      every repo/file/tool and where it came from
│   └── raw/                  saved public HakiOS website data (ports, forks, feed)
├── workbench/
│   ├── env.sh                source me: sets THEOS, DARWIN_SDK, XNU_SRC, HAKIOS, PORT_REPO paths
│   ├── capture_device.sh     READ-ONLY ADB capture of the live phone (report + FDT + live.dts)
│   ├── capture_fastboot.sh   read-only `fastboot getvar` capture
│   ├── backup_partitions.sh  read-only backup of boot-critical partitions
│   ├── extract_stock.py      stock boot/vendor_boot/dtbo extractor
│   ├── usbdebug.sh           host side of USB device mode: net, log, shell, status
│   └── usbdebug.py           UDP log and TCP console helpers used by usbdebug.sh
├── ports/hakios-device-zephyr/   git submodule: device package (separate repo)
└── .github/                  CI and pull request template
```

Local-only trees (gitignored; never pushed): `upstream/` (kernel and reference checkouts),
`reference/` (other ports), `tools/` (theos cctools and iPhoneOS SDK), `firmware-extract/`
(stock and live dumps), `logs/`, `build/`, `pics/`, `workbench/ref-alioth-usb/` (third-party
USB reference files kept locally).

**Never commit:** Apple files (IPSW content, `DeviceTree*.bin`, `identity.bin`), vendor firmware,
`*.dtb`/`*.dtbo` dumps, `firmware-extract/live/`, serial numbers, MAC addresses, IMEI,
`fastboot getvar` output or phone logs.

## Read first

| File | What it tells you |
| --- | --- |
| [`AGENTS.md`](AGENTS.md) | Rules for AI sessions and humans: safety, paths, current state, when to push or open a PR |
| [`docs/PORTING_STATUS.md`](docs/PORTING_STATUS.md) | Where we are: boot results, checks, gap register, next step |
| [`docs/PLAN.md`](docs/PLAN.md) | Phases 0–7 with commands, exit criteria and risks |
| [`docs/HARDWARE_INVENTORY.md`](docs/HARDWARE_INVENTORY.md) | The phone's hardware, value by value, with evidence tags |
| [`docs/BOOT_CHAIN.md`](docs/BOOT_CHAIN.md) | How OpenDuet → loader → XNU starts and what zephyr adds |
| [`docs/TEST_MATRIX.md`](docs/TEST_MATRIX.md) | Host checks, `./bench` defconfigs, boot args, phone-run record sheet |
| [`docs/SOURCE_LEDGER.md`](docs/SOURCE_LEDGER.md) | Every repo/file/tool and where it came from |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | How to help, where a change goes, and how to test it |

## Working on it

You do not need the phone for many tasks (loader and kernel changes, board data, docs, tests).
Clone this workspace with the device package submodule and the kernel branch:

```sh
git clone --recurse-submodules https://github.com/uzbforce/hakios-zephyr.git
cd hakios-zephyr
git clone -b zephyr https://github.com/uzbforce/hxnu-mainline-kernel.git upstream/hakios-xnu-kernel
```

Host checks that need no phone and no Darwin toolchain:

```sh
cd upstream/hakios-xnu-kernel
tools/device.py add --from ../../ports/hakios-device-zephyr
tools/boards.py check                     # validate the device package
make boards-check kconfig-check           # board files and generated tables
make loader                               # build the loader (clang/lld)
python3 workbench/boards_test.py          # board/loader/core layout tests
workbench/porting_test.sh                 # porting guide walk-through
workbench/loader_boot_test.sh arch/arm64/boot/loader.efi   # loader in QEMU under UEFI
tools/check-publishable.sh                # no Apple/vendor/built files
```

Building a phone kernel needs the Darwin toolchain (theos cctools + iPhoneOS 16.5 SDK) and an
assembled XNU tree; `workbench/env.sh` points to them (`THEOS`, `DARWIN_SDK`, `XNU_SRC`,
`HAKIOS`). The kernel build for zephyr uses ARMv8.0 flags:

```sh
. workbench/env.sh
export XNU_CPU_FLAGS="-march=armv8-a -mtune=cortex-a73 -DHAKIOS_ARM_V80=1"
kernel/build.sh -j8
```

Full build, packing and RAM-only boot commands are in `docs/PORTING_STATUS.md` §1a and
`docs/TEST_MATRIX.md`. **Phone safety:** RAM-only `fastboot boot`; never `fastboot flash`,
`erase`, `-w`, `set_active`, format, or `ufs_write=1`.

## USB device debugging (test boot)

For the test image, replace `otg=3` with `usb=2` in the boot args (`usb=1` only probes the
controller; `usb=` and `otg=` together start neither mode). The phone enumerates as a CDC-ECM
USB Ethernet device; with the phone at 192.168.7.2 and the host at 192.168.7.1:

```sh
sudo workbench/usbdebug.sh net          # wait for the USB interface and set 192.168.7.1/24
workbench/usbdebug.sh log logs/usb.log  # live console over UDP 5140 (Ctrl-C to stop)
workbench/usbdebug.sh shell             # raw console shell over TCP 2323
```

Allow the host firewall on the USB interface first (for example
`sudo iptables -I ufw-before-input 1 -i <usb-iface> -j ACCEPT`, remove it after the test).
Options: `usblog=0` disables the UDP log, `usbshell=0` disables the TCP shell, `usb_debug=1`
adds per-event driver logs. The interface is console-level only; it does not speak the ADB
protocol. See `docs/TEST_MATRIX.md` for the test steps.

## How to contribute

1. Pick the repository where the change belongs (table above; details in
   [`CONTRIBUTING.md`](CONTRIBUTING.md)).
2. Fork it, create a branch, make the smallest change, and run the checks.
3. Commit with one topic per commit. Say what you verified and what you did not.
4. **If your account owns the repository:** commit and push directly to its main branch
   (`main` for workspace/device, `zephyr` for the kernel fork).
   **If your account does not own it:** commit, push your fork branch, and open a pull request to
   the upstream repository (`main` for workspace/device, `zephyr` for the kernel fork).
5. AI help is welcome. Say in the commit/PR what AI wrote and how you checked it.

Never commit Apple files, vendor firmware, device-tree dumps, serials, MAC, IMEI or phone logs.

## Key facts about the phone (details in the inventory)

- **SoC:** SM6225-AF / khaje, `qcom,msm-id = <0x206 0x10000>`; `ro.board.platform=bengal` is a trap.
  CPUs: 4× Cortex-A53 (`cpu@0-3`, MPIDR `0x0-0x3`) + 4× Cortex-A73 (`cpu@100-103`, MPIDR `0x100-0x103`),
  PSCI 1.0 SMC, **ARMv8.0-A only** (no LSE/PAN/UAO/FP16; A53 has no 16K pages → kernel runs on A73s).
- **GPU:** `qcom,kgsl-3d0@5900000`, chip ID `0x6010001`, `"Adreno610v2"`, pre-GMU layout
  (kgsl-smmu `0x59a0000`, no GMU node) — the current `gpu-a660` driver does not fit.
- **Display:** DSI0 `0x5e94000`, intf1 `0x5e6b800`, DISPCC `0x5f00000`; live panel
  `p19a_38_0e_0a_mp_video_dphy`, 1080×2396 @120/90/60, video mode, DCS brightness 5..4095
  (init 265, inverted DBV); no MDSS GDSC on SM6225.
- **Touch:** FocalTech FT3683G on SPI SE2 (`spi@4a88000`, 9.6 MHz, node `touch@0`), input `fts_ts`;
  Synaptics I2C node disabled. Reset GPIO 60, IRQ 102, IOVDD 111, AVDD 35. HakiOS driver
  `touch-ft3683g` works; reports use the vendor `pv2` layout (4-byte header, 8-byte records,
  16-bit 1/16-pixel coordinates).
- **Radio:** WCN3950 CNSS-style (`icnss@C800000`, `wlan_msa_region@51900000`, `bt_wcn3990`).
- **Boot:** header v4, 4096 page, separate vendor_boot (v4, DTB set + overlays) and dtbo;
  OpenCore/OpenDuet works from RAM with `fastboot boot`.

## Licence

The workspace documentation, `workbench/` tools and tests written here are MIT (see `LICENSE`).
The device package is MIT (`ports/hakios-device-zephyr/LICENSE`). The kernel fork keeps the
upstream HakiOS licences: APSL-2.0 for kernel/loader work derived from XNU/HakiOS, MIT for
tools/dts/docs, BSD-3 for the libpayload USB stack (see the kernel's `NOTICE.md`). The USB
device driver adapts the CDC-ECM gadget from the `ios-sapphire` HakiOS patch series
(APSL-2.0 lineage); see `docs/SOURCE_LEDGER.md`.
`docs/raw/` holds public data saved from the HakiOS website.
