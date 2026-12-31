# Boot chain — how HakiOS starts on zephyr (and what is phone-specific)

Sources: `upstream/hakios-xnu-kernel/boot/opencore/Platform/OpenDuet/OpenDuet.c`,
`boot/opencore/Docs/Install.md`, `Documentation/opencore.md`, `Documentation/porting.md`,
`upstream/xnu-uefi/README.md` and `boot/opencore/Docs/AddingYourPhone.md`.

```
fastboot boot boot.img
  → ABL (Xiaomi bootloader, unlocked)
      loads boot.img (header v4, 4096-byte pages) + the device trees ABL selects
      from vendor_boot / dtbo for this phone; leaves the splash screen lit
  → OpenDuet  (freestanding UEFI, built from boot/opencore, packed behind the payload)
      reads the DTB ABL passes (memory, reserved-memory, PSCI, UART if any)
      maps free RAM 1:1 (cached), screen uncached; reserved memory is never mapped
      copies the XNUP payload to payload_base (default 0xF0000000, up to 64 MB)
      builds just enough UEFI: memory map, GOP (the framebuffer ABL left lit), timer,
      console text, PSCI reset
      paints progress stripes at the top of the screen (white, blue, green, yellow; red = fault)
      loads loader.efi as a PE32+ image
  → loader.efi (arch/arm64/boot, clang+lld, base 0xA1000000)
      makes the Apple device tree for XNU from the board data (build/boards/platforms.h):
      /chosen/darwin-board, /cpus (boot core + cores the firmware reports off), /arm-io,
      GICv3, memory, framebuffer, boot args, panic log region
      with "bootcpu=N": wakes core N through PSCI and runs the kernel there while UEFI
      stays on the boot core (needed when the boot core cannot run the kernel)
  → XNU (mach.development.bcm2837, HakiOS patched)
      logs come back through the loader (UEFI runtime stays resident) and are read by
      `./bench log` / `opencore log` (logdump)
  → Darwin user space (launchd → SpringBoard) when built from a personal IPSW
```

## The OpenCore config block (OpenDuet.S, offset 0x40)

OpenCore writes `struct duet_config` into the image; OpenDuet reads it:

| Field | Meaning |
| --- | --- |
| `magic` / `version` | `"ODCF"` |
| `payload_offset`, `payload_base`, `payload_max` | where the XNUP payload sits in the boot image and where the loader looks for it (`0xF0000000`, 64 MB by default; change together with `LOADER_CFLAGS=-DPAYLOAD_BASE=...`) |
| `fb_base`, `fb_width`, `fb_height`, `fb_stride`, `fb_bpp` | **the framebuffer the phone's bootloader left lit**; must be discovered on the phone (`opencore dump --root` reads it) |
| `uart_base` | a PL011, or 0; for QEMU |
| `epoch` | pack time (seconds) |

If `fb_base` is 0 or the format is not 32 bpp, OpenDuet has no screen (and no stripes): the
OpenCore dump/build step must fill these values for zephyr.

## Why OpenCore/OpenDuet instead of a per-phone UEFI (Mu-Silicium)

HakiOS `common` now ships **OpenCore/OpenDuet**: a freestanding AArch64 UEFI that ABL starts like any
Android boot image, reading the phone's own DTB (memory, reserved regions, PSCI) — no per-phone EDK2
port, no Mu-Silicium. `xnu-uefi` is the newer kit that generates the UEFI on the phone in TWRP
("You do not port it to a phone") and also supports the OpenCore flow. For zephyr we use the
`upstream/hakios-xnu-kernel` OpenCore path (fits the `common` kernel build we already have).

## What zephyr adds to the problem

1. **Boot header v4.** Stock `boot.img` is v4 with a separate `vendor_boot` (v4) and `dtbo`. ABL on
   header v3/v4 takes the device tree from `vendor_boot` (per `OcConfigurationLib.py`), and OpenCore's
   `DeviceTreeFrom = 'live'` needs `HeaderVersion >= 3`. The zephyr device manifest
   (`device/xiaomi/zephyr/product.json` + `board.mk` or `tools/image.py` flow) must carry
   `HeaderVersion = 4`, 4096 page size, the stock DTB/DTBO set, and the AVB footer handling from the
   stock boot image. `opencore dump --root` captures these from the phone; then
   `opencore build <dump> --add-board` fills the EFI.
2. **Boot CPU is a Cortex-A53 (core 0) and the kernel needs a Cortex-A73.** OpenDuet/loader code is
   generic AArch64 (should run on v8.0), but XNU needs 16K pages, which A53 lacks. So the loader must
   start the kernel on MPIDR `0x100` (core 4) with `bootcpu=4` (its `othercore.c` path exists for
   exactly this: firmware stays on the boot core, kernel runs on another core). This is untested on a
   non-ARMv8.2 phone and is a key Phase 4 item.
3. **Core numbering.** The loader computes core MPIDRs as `core << core_shift`
   (`arch/arm64/boot/src/run.c:216,656-700`), which assumes MPIDRs `0x000, 0x100, ..., 0x700`
   (`cores=8, core-shift=8`) or `0..7`. Khaje has `0x000-0x003` and `0x100-0x103`. With the current
   code `bootcpu=4` would target `0x400` (no such core). The loader and `tools/boards.py` need a
   cluster-aware layout (proposal: optional `cores-per-cluster = <4>` in `platform { }`; MPIDR =
   `(core / cpc) << 8 | (core % cpc)`; `small-cores` bits by core index `0x0f`).
   Workaround for a 1-core first boot with zero loader changes: `cores = <2>`, `core-shift = <8>`,
   `bootcpu = <1>` → kernels starts on `0x100` (A73 core 0); `cpus=1` keeps it single-core. Not for SMP.
4. **No serial console.** Phone logs come back through the loader/OpenCore logdump; OpenDuet shows
   progress stripes and faults on screen. A red screen with text = OpenDuet fault (reason printed).
5. **ARMv8.0.** OpenDuet/loader are compiled for the generic AArch64 target; check on the phone that
   nothing uses v8.1+ instructions (first suspect if OpenDuet faults on the A53 before the stripes).
6. **Framebuffer source.** ABL keeps the panel lit after `fastboot boot` (continuous splash), so
   OpenDuet's GOP can use the left-over framebuffer without any DSI driver. This is what gives
   HakiOS its first picture. Confirm the framebuffer base and layout in the live DT/dump.

## QEMU rehearsal (no phone needed)

`boot/opencore/opencore qemu EFI --duet` boots OpenDuet as ABL would, then the loader, then the
kernel, on QEMU's `virt` machine — the closest host-side rehearsal of the chain. `make qemu` boots
the built kernel under a regular UEFI. Both need `qemu-system-aarch64` and an EDK2 firmware blob
(`build.config.qemu` lists where it looks). Use these in Phase 2 to validate tools, the loader and
the kernel before touching the phone.

## Safety

- Everything above runs from **RAM** (`fastboot boot`). Nothing is flashed; holding Power ~15 s
  brings Android back. Never run `fastboot flash` unless a phase explicitly says so (it does not in
  this plan).
- Never pass `ufs_write=1` / the `save` profile while testing.
- `opencore log` reads the log the boot chain leaves in the `logdump` partition; that is the only
  persistent trace and is expected.
