# Source ledger — what is in the workspace, where it came from

Last updated: 2026-12-31. Paths are relative to the workspace root.
The workspace is published as https://github.com/uzbforce/hakios-zephyr, the device package as
https://github.com/uzbforce/hakios-device-zephyr, and the kernel work as branch `zephyr` of
https://github.com/uzbforce/hxnu-mainline-kernel. Local-only trees (`upstream/`, `reference/`,
`tools/`, `firmware-extract/`, `logs/`, `build/`, `workbench/ref-alioth-usb/`) stay out of git.
This ledger exists so a later session can see exactly what was used and at which commit.

## 1. Upstream HakiOS repositories (cloned)

| Local path | Remote | Branch | HEAD | Date | Size | Role |
| --- | --- | --- | --- | --- | --- | --- |
| `upstream/hakios-xnu-kernel` | fork: https://github.com/uzbforce/hxnu-mainline-kernel.git (upstream: https://github.com/oosexgang/hxnu-mainline-kernel.git) | local `zephyr` from `common` `af2c2899`; published as fork branch `zephyr` | `af2c28996adea7dabcc63fe323a8170e1e8b9dd3` + port work commits through `dad39370` (2026-12-31) | 2026-12-19 | 250M | **Main kernel tree.** XNU 12377.121.6 overlay/patches, loader (`arch/arm64/boot`), OpenCore/OpenDuet (`boot/opencore`), tools, docs, boot configs. Port work on `zephyr`: loader core layout (`cores-per-cluster`), `rawdump`/ramoops logs, cache clean/invalidate, pan/UAO guards, ARMv8.0 gating, GICv3 Group 1 + timer INTID 19, restart sysctl, USB OTG host + libpayload xHCI/USB stack, USB device mode CDC-ECM + live console/shell bridge (`drivers/board/usb_device_zephyr.c`, `workbench/usbdebug.sh|py` in the workspace), DCS backlight without MDSS GDSC (`drivers/board/backlight.c`), same-cluster loader core order for `cpus=4` (`arch/arm64/boot/src/run.c`). |
| `upstream/xnu-uefi` | https://github.com/oosexgang/xnu-uefi.git | `main` | `7fc7967` | 2026-12-20 | 6.9M | Newer OpenCore/TWRP kit (`Darwin-OpenCore-TWRP.zip` route; generates UEFI on the phone). Docs: `boot/opencore/Docs/{Adapting,AddingYourPhone,TWRP}.md`. Reference for OpenDuet behaviour and dump fields. |
| `upstream/xnu-hackios-userland` | https://github.com/oosexgang/xnu-hackios-userland.git | `main` | `9354a60` | 2026-12-29 | 8.1M | User-space side (older split repo; `common` now carries `userland/` itself). Reference only. |
| `upstream/hakios-metal` | https://github.com/oosexgang/hakios-metal.git | `main` | `d36f329` | 2026-11-05 | 11M | Metal device/plugin reference. |
| `upstream/hakios-sapphire-a610` | https://github.com/Angelpro09xd/hakios-xnu-kernel.git | `sapphire-a610` | `9db9c7d` | 2026-11-30 | 228M | Old HakiOS generation (xnu-8796, Mu-Silicium) with **Adreno 610 Metal** code (`hakios-metal`, `CHAKIOS_CHIP_A610`, chip id `0x06010001`). Reference for GPU user space; never copy board values. |

**Update 2026-12-31 (fetched refs only; local branches/worktrees unchanged):** the org renamed and
rewrote its repos. `hakios-xnu-kernel` is now `hxnu-mainline-kernel` (https://github.com/oosexgang/hxnu-mainline-kernel.git);
its `common` was force-pushed to `94eea727` (`hxnu-12377.121.6`, new layout with `boot/loader`,
`pexpert/boards`, `makedefs/build.sh`, and submodules `gpu/`, `userland/`, `modem-engine/`; no merge
base with our `zephyr` base `af2c2899`). `hakios-metal` is now `hxnu-metal-engine` (`0781ac6`, rewritten;
A635 only). `xnu-hackios-userland` `main` is now `6457693`. `xnu-uefi` is unchanged (`7fc7967`).
New repo `upstream/hxnu-modem-engine` (https://github.com/oosexgang/hxnu-modem-engine.git, `82001e0`)
cloned for reference. Workspace local `zephyr` work stays on the old base; see `PORTING_STATUS.md` §10.

## 2. Reference ports (other SM6225/SM6115/SM6375 phones)

| Local path | Remote | Branch | HEAD | Date | Size | Why kept |
| --- | --- | --- | --- | --- | --- | --- |
| `reference/ios-topaz` | https://github.com/MakrSas/ios-topaz.git | `topaz` | `e477291` | 2026-10-22 | 5.2M | **Closest technical reference**: Redmi Note 12? (SM6225 khaje, Adreno 610). `tools/mkadt.py` has GICD 0xf200000, GICR 0xf300000, UFS 0x4804000, timebase 19.2 MHz, VTIMER INTID 19, FB 0x5c000000, **gold-only 16K**, GOP shim, ARMv8.0 patches. |
| `reference/ios-spes` | https://github.com/AdyaGMD/ios-spes.git | `spes` | `bdc2682` | 2026-10-28 | 7.0M | Another SM6225 port (Redmi Note 11 4G). |
| `reference/ios-sapphire` | https://github.com/Angelpro09xd/ios-sapphire.git | `sapphire` | `c912df6` | 2026-11-30 | 29M | SM6225 (Redmi Note 13?) modern iOS port claims. Its `sweet_usb.c` patches (HakiOS lineage) are the basis of `drivers/board/usb_device_zephyr.c`. |
| `reference/hakios-device-sapphiren` | https://github.com/DEV-AdriBOT/hakios-device-sapphiren.git | `main` | `71fea18` | 2026-11-17 | 360K | Sapphiren device package + `PROGRESS.md` (what worked/failed on SM6225 in HakiOS). |

Other ports seen on the HakiOS website (not cloned): `sapphire` (Angelpro09xd, old HakiOS, claims
all working), `citrus` (SM6115), `malmo` (SM6375, newer). Website data is saved under `docs/raw/`.

### USB device driver attribution

`drivers/board/usb_device_zephyr.c` adapts the SM6225 DWC3 CDC-ECM gadget from
`reference/ios-sapphire`'s `sweet_usb.c` patch series (patches 0072-0076, 0142, 0159, 0162, 0224,
0284, 0289-0291; `bsd/dev/sweet_usb.c`), which is HakiOS-derived work (APSL-2.0 lineage). Clock
and DWC3 register offsets for zephyr follow the kernel's own `drivers/board/usb_host_zephyr.c`.
The local alioth reference under `workbench/ref-alioth-usb/` was used for background only (not
committed, not copied). The host helper `workbench/usbdebug.sh` and `workbench/usbdebug.py` are
original to this workspace (MIT), with no third-party code.

## 3. Local project sources (user's own)

| Path | What |
| --- | --- |
| `Documents/android/android_device_xiaomi_zephyr/` | Android 16/17 device tree (LineageOS 24.0 style). `docs/HARDWARE.md` (older HyperOS 3.0.310 inventory; some values are now known wrong for this unit, e.g. 1080×2280 panel and Synaptics/dual-source), `BoardConfig.mk` (ZEPHYR_USE_PREBUILT_KERNEL=true default; UFS, header layout, DTB offset 0x01f00000, etc.), `proprietary-files.txt`. |
| `Documents/android/android_vendor_xiaomi_zephyr/` | Vendor tree (Android 16/17 blobs). |
| `Documents/android/aosp-untested-kernel/5.15.185/` | MiCoders OSS kernel source (untested; `PLEASE_READ!!!.txt` says so). Useful for: `drivers/clk/qcom/{gcc,dispcc,gpucc}-khaje.c` (register offsets: `gcc_disp_ahb_clk` 0x1700c, `disp_cc_mdss_ahb_clk` 0x104c, no MDSS GDSC), `arch/arm64/boot/dts/vendor/qcom/khaje.dtsi` + `bengal.dtsi` (CPU regs confirmed), and a compiled `scripts/dtc/{dtc,fdtoverlay}` (DTC 1.6.0) used for extraction. Prebuilt stock kernel is the working one. |
| `Documents/android/zephyr-oss-kernel/` | Built OSS kernel output (dtbo images etc.). |
| `Documents/firmware/zephyr_global_images_OS4.0.4.0.XBUMIXM_17.0/images/` | Stock HyperOS 4.0.4 images: `boot.img` (100 MB), `vendor_boot.img`, `dtbo.img` (25 MB), `init_boot.img`, `super.img` (7.6 GB), etc. |
| `Documents/Documents/hakios_zephyr_native_port_research.txt` | User's research dossier (full text in the conversation history). |
| `Documents/hackios/` | HakiOS GSI work area (`HackiOS-GSI-iOS27.2-arm64.img` decompressed into `firmware-extract/`). **Not** the target of this port; the GSI sources on branch `gsi` are useful prior art for ARMv8.0 (`gsi/kernel/gsi_lse.c`, `gsi_atomics.s`, `stub/a64v80.h`, `gsi/host/a53fix.c`). |

## 4. Extracted / downloaded data in this workspace

| Path | Origin | Notes |
| --- | --- | --- |
| `firmware-extract/hyperos4/` (72 MB) | HyperOS 4.0.4 images via `workbench/extract_stock.py` | `boot.img` header, `boot-kernel.Image` (47,647,232 B), `vendor_boot` header + cmdline + bootconfig, 16 base DTBs (`vendor_boot-dtb-00..15.{dtb,dts}`), 70 overlays (`dtbo-00..69.{dtb,dts}`), `init_boot` ramdisk info. Log: `logs/stock-extract.log`. |
| `firmware-extract/hyperos4/merged-draft.{dtb,dts}` | `fdtoverlay` of `vendor_boot-dtb-07.dtb` + `dtbo-21.dtb` | Draft only; the overlay is a guess. Used for `boards.py new --soc sm6225 --dts`. |
| `firmware-extract/HackiOS-GSI-iOS27.2-arm64.img` (2.6 GB, ext4) | GSI work (`gsi` branch sources, `darwin-*` binaries) | Not committed; reference / prior art. |
| `firmware-extract/live/` | **captured 2026-12-31** with `workbench/capture_device.sh` (+ fastboot vars via `capture_fastboot.sh`) | Holds `live.dts` (17,598 lines), `device-report.txt`, `fdt.dtb`; gitignored, contains possible identifiers → never commit. Only redacted facts go in docs/package. |
| `docs/raw/` | https://hakios-developers.com/ (`app.js`, `api_ports.json`, `api_forks.json`, `api_meta.json`, `hakios_feed.xml`, HTML) | Website data: 116 ports, forks list, star lists of `uzbforce/android_*` SM6225 trees. |

## 5. Host tools installed for the workspace

| Tool | Where | Source | Notes |
| --- | --- | --- | --- |
| `dtc`, `fdtget`/`fdtput` | `/usr/bin/dtc` | Arch `dtc` (pacman) | Also DTC 1.6.0 at `Documents/android/aosp-untested-kernel/5.15.185/out/oss-kernel/scripts/dtc/` (`dtc`, `fdtoverlay`). |
| `qemu-system-aarch64`, `qemu-user` (`qemu-aarch64`) | `/usr/bin` | Arch `qemu-system-aarch64`, `qemu-user` | Needed by `make qemu`, `opencore qemu --duet`, `make test` aarch64 tests. |
| `aarch64-linux-gnu-gcc` | `/usr/bin` | Arch | For arm64 driver tests. |
| `shellcheck`, `ruff` | `/usr/bin` | Arch | `make lint` optional tools. |
| `clang`, `lld`, `ld64.lld`, LLVM tools | `/usr/bin` (clang 23.1.5, LLD 23.1.5) | Arch | Loader build, kernel check, OpenDuet. `clang >= 19` required. |
| theos | `tools/theos/` | git clone https://github.com/theos/theos.git + toolchain from https://github.com/L1ghtmann/llvm-project/releases (iOSToolchain-x86_64.tar.xz) | Provides cctools `ld64` etc. under `tools/theos/toolchain/linux/iphone/bin`. Real bootable kernel links need cctools, not `ld64.lld`. |
| iPhoneOS 16.5 SDK | `tools/sdks/iPhoneOS16.5.sdk` (271 MB) | sparse clone of https://github.com/theos/sdks | Headers for kernel and user-space. Set `DARWIN_SDK`. |
| Kernel source tree | `upstream/xnu-12377-hakios/` | Made by `kernel/assemble.sh` from https://github.com/apple-oss-distributions/xnu.git tag `xnu-12377.121.6` + overlays/patches | Tag `upstream` = Apple, branch `hakios` = assembled. Not in git of HakiOS. |
| Kernel deps + host tools | `upstream/xnu-12377-hakios-deps/` | `kernel/deps/stage1.sh`: Apple open sources (AvailabilityVersions, libdispatch, libpthread, bootstrap_cmds), tcsh, unifdef, MacOSX13.3.sdk, macOS 26.5 DriverKit headers | Built `mig`, `migcom`, `tcsh`, `unifdef`, `unzbm`; SDK links in `sdk/iPhoneOS16.5.xnu.sdk`. |

## 6. What must never be published (from HakiOS docs + common sense)

- Apple files: IPSW contents, `DeviceTree*.bin`/`identity.bin` made from them, `ios27/` tree.
- The phone's vendor firmware, `vendor_boot`/`dtbo`/device-tree dumps, `firmware-extract/live/`,
  `fastboot getvar` output, serial numbers/MAC/IMEI.
- `docs/raw/` website data is public, fine to keep.

## 7. Licences (as stated by HakiOS NOTICE.md)

- HakiOS kernel overlay/patches: APSL-2.0 (Apple XNU derived); `userland/`, `arch/arm64/boot/`, `kernel/deps/`: APSL-2.0; `tools/`, `workbench/`, `arch/arm64/boot/dts/`, docs: MIT; `components/metal`: mixed. Check `upstream/hakios-xnu-kernel/NOTICE.md` before redistributing anything.
- Reference ports (`ios-topaz`, `ios-spes`, `ios-sapphire`, `hakios-device-sapphiren`, `hakios-sapphire-a610`): each has its own licence; read before copying code. The USB gadget adaptation from `ios-sapphire` stays under HakiOS/APSL-2.0; the host helper scripts are MIT.
