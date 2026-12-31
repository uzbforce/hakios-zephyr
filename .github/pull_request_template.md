## What changes

<!-- What the change does and why. Name the files. -->

## Built with AI?

- [ ] Yes, AI helped write this change. What it wrote and how it was checked:
- [ ] No

## How it was verified

- [ ] Docs only (read through; say what was not checked)
- [ ] `bash -n workbench/*.sh` and `python3 -m py_compile workbench/*.py` pass
- [ ] Device package check: `tools/device.py add --from ../../ports/hakios-device-zephyr` and `tools/boards.py check` pass
- [ ] A phone run is recorded with the sheet in `docs/TEST_MATRIX.md` (say which boot args and log)
- [ ] Not tested — what is missing:

## Checklist

- [ ] Target branch is `main` on `uzbforce/hakios-zephyr`
- [ ] Device values are in `uzbforce/hakios-device-zephyr`, kernel/loader code in `uzbforce/hxnu-mainline-kernel` (`zephyr`)
- [ ] No Apple files, vendor firmware, `*.dtb`/`*.dtbo`, `fastboot getvar` output, phone logs, serials, MAC, IMEI or passwords
- [ ] Evidence tags kept honest (`[DTB]`, `[DOC]`, `[LIVE]`); builds/host/QEMU/phone claims kept distinct
- [ ] `docs/PORTING_STATUS.md` updated if a result or gap changed
- [ ] One topic per commit; the message says what was verified and what was not
