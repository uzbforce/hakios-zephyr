# Contributing to the zephyr port workspace

Thanks for helping bring HakiOS to the Redmi Note 17 4G (`zephyr` / `p19a`). You do not need the
phone to contribute: many useful tasks are docs, board data, loader code, kernel code and host
tests.

> **Made with AI.** This project is built with AI coding agents and human direction. AI help is
> welcome, but say in the pull request what AI wrote and how you checked it.

## Where does my change go?

| The change | Repository | Branch |
| --- | --- | --- |
| Porting status, plan, inventory, test matrix, source ledger, capture/extract tools | `uzbforce/hakios-zephyr` (this repo) | `main` |
| Device values for this phone: `board.dts`, `soc.dtsi`, `NOTES.md` | `uzbforce/hakios-device-zephyr` | `main` |
| Loader, kernel, OpenCore/OpenDuet, drivers, board tools | `uzbforce/hxnu-mainline-kernel` | `zephyr` |

The kernel's upstream rewrote `common` (`hxnu-12377.121.6`, new layout) with no merge base with
`zephyr`. Do not merge upstream `common` into `zephyr`.

## Workflow

1. Fork the repository you want to change on GitHub.
2. Clone your fork and make a branch:

   ```sh
   # workspace
   git clone --recurse-submodules https://github.com/<you>/hakios-zephyr.git
   cd hakios-zephyr
   git checkout -b docs/fix-typo

   # kernel (for loader/kernel changes)
   git clone -b zephyr https://github.com/<you>/hxnu-mainline-kernel.git
   cd hxnu-mainline-kernel
   git checkout -b fix/timer-note
   ```

   For the kernel repository, put it at `upstream/hakios-xnu-kernel` inside the workspace so
   `workbench/env.sh` and the docs paths work:

   ```sh
   git clone -b zephyr https://github.com/<you>/hxnu-mainline-kernel.git upstream/hakios-xnu-kernel
   ```

3. Make your change in the smallest useful size.
4. Run the checks that cover it (below).
5. Commit with one topic per commit. The subject says what changed; the body says why and how it
   was verified. End AI-written commits with the AI co-author footer.
6. Push your branch to your fork and open a pull request against the upstream repository
   (`uzbforce/hakios-zephyr` `main`, `uzbforce/hakios-device-zephyr` `main`, or
   `uzbforce/hxnu-mainline-kernel` `zephyr`). Fill in the PR template.

If your GitHub account owns the repository (has push access), commit and push directly to the
branch instead of opening a PR, as `AGENTS.md` says.

## Checks (no phone needed)

For the device package (from a kernel branch `zephyr` checkout):

```sh
tools/device.py add --from ../../ports/hakios-device-zephyr
tools/boards.py check
```

For the loader and board tools (in the kernel checkout):

```sh
make boards-check kconfig-check
make loader
python3 workbench/boards_test.py
workbench/porting_test.sh
workbench/loader_boot_test.sh arch/arm64/boot/loader.efi
tools/check-publishable.sh
kernel/verify.sh
```

For this workspace, CI checks shell/Python syntax, brings in the device package and runs
`tools/boards.py check` against the kernel branch `zephyr`.

At the kernel base `af2c2899`, `make check` as a whole fails on stale upstream checks (`lint`,
`docs-check`, a few tests); that is not your change. See `AGENTS.md` for the full list.

Building the phone kernel needs the Darwin toolchain (theos cctools + iPhoneOS 16.5 SDK) and an
assembled XNU tree; see the kernel `Documentation/building.md` and `workbench/env.sh`. Build
the zephyr kernel with:

```sh
XNU_CPU_FLAGS="-march=armv8-a -mtune=cortex-a73 -DHAKIOS_ARM_V80=1" kernel/build.sh -j8
```

Do not commit build output, logs or the assembled tree (it holds Apple's files).

## What makes a good change

- **Evidence, not guesses.** "Compiles", "passes the host tests", "runs in QEMU" and "seen on
  the phone" are different claims. Say which one applies. In `docs/HARDWARE_INVENTORY.md` and
  the device package keep the evidence tags (`[DTB]`, `[DOC]`, `[LIVE]`).
- **One topic per commit.** Small, focused PRs are faster to review and test.
- **Device data stays out of driver code.** Addresses, pins and ranges that differ between
  phones belong in the device package.
- **Keep the port RAM-only.** Phone tests use `fastboot boot` (or `./bench run` /
  `tools/opencore.sh boot/run`). Never `fastboot flash`, `erase`, `-w`, `set_active`, format, or
  pass `ufs_write=1` / the OpenCore `save` profile.
- **Record phone runs.** Use the record sheet in `docs/TEST_MATRIX.md`; keep the log local in
  `logs/` and quote only redacted lines in docs.

## What must never be committed

- Apple files: IPSW contents, `DeviceTree*.bin`, `identity.bin`, Apple system images or shaders.
- Vendor firmware and device-tree dumps: `*.dtb`, `*.dtbo`, `phone.dts`, `firmware-extract/`,
  `fastboot getvar` output, phone logs.
- Personal data: serial numbers, MAC addresses, IMEI, passwords, keys, home-directory paths.
- Local-only trees: `upstream/`, `reference/`, `tools/`, `firmware-extract/`, `logs/`, `build/`,
  `workbench/ref-alioth-usb/`.

Values read from a vendor's device tree or driver (an address, a range, a panel name) are facts
and are fine, with the source named in a comment. The dumps themselves are not.

## Licence

By sending a change you agree that it is licensed under the repository's licence: MIT for this
workspace and the device package (see `LICENSE`). Kernel changes keep the upstream licence terms
in the kernel's `NOTICE.md` (APSL-2.0 for kernel/loader work, MIT for tools/docs, BSD-3 for the
libpayload USB files).
