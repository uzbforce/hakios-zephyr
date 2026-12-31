# Hardware inventory — Xiaomi Redmi Note 17 4G (`zephyr` / `p19a`)

Last updated: 2026-12-30. Owner: workspace maintainer (see `../AGENTS.md`).

Every line has an evidence tag:

- **[DTB]** — read directly from the stock device trees extracted from HyperOS 4.0.4.0.XBUMIXM
  (`firmware-extract/hyperos4/`: `vendor_boot-dtb-07.dts` = Khaje base, msm-id `0x206`, board-id 0;
  and the `dtbo-*.dts` overlays). This is the strongest evidence we have until the phone is captured.
- **[DOC]** — from the Android device tree in `Documents/android/android_device_xiaomi_zephyr`
  (`docs/HARDWARE.md`, `README.md`, `BoardConfig.mk`) or from HakiOS/other-port documentation. May
  come from a HyperOS 3 dump or from a sibling device; check before trusting.
- **[LIVE]** — not yet confirmed; `workbench/capture_device.sh` collects it.
- **[?]** — unknown.

> Rule: **[DTB]** facts describe the *stock firmware we have*. The running phone has its own live
> device tree (base + the overlays its bootloader picked). Until `firmware-extract/live/live.dts`
> exists, anything phone-variant-specific (panel, touch, RAM, framebuffer, reserved memory) is
> provisional.

## 1. Identity and firmware baseline

| Item | Value | Tag |
| --- | --- | --- |
| Marketing name | Redmi Note 17 4G (some sources: "Redmi Note 17 5G"? no — 4G, codename `zephyr`, model `p19a`) | [DOC] |
| Codename / product | `zephyr`, `p19a`; SKUs `p19a`, `p19al` (no NFC), `p19ae`, `p19ap` (THN31 NFC) | [DOC] |
| Stock firmware | HyperOS 4.0.4.0.XBUMIXM, Android 13 (fingerprint `zephyr:13/OS4.0.4.0.XBUMIXM:user`), build date 2026? | [DTB] cmdline / [DOC] |
| Stock firmware files | `Documents/firmware/zephyr_global_images_OS4.0.4.0.XBUMIXM_17.0/images/` | — |
| Bootloader | unlocked (per user), root: SukiSu | user |
| SoC marketing | "Snapdragon 6s 4G Gen 2" | [DOC] |
| SoC real | Qualcomm **SM6225-AF**, code name **khaje**; `qcom,msm-id = <0x206 0x10000>` | [DTB] |
| `ro.board.platform` | `bengal` — **trap**: khaje shares the bengal family software, the DTB says khaje (`qcom,khaje-gcc`, `qcom,khaje-dispcc`, `qcom,khaje-gpucc`). Never alias khaje to SM6115/bengal. | [DOC]+[DTB] |
| Variant ID in DTB | `msm-id = <0x206 0x10000>` (khaje), board-id `0`; siblings: `0x231` khajep, `0x249` khajeg, `0x24a` (another variant) | [DTB] |
| Kernel | 5.15.194-android13 (stock prebuilt `Image` 47,647,232 B from HyperOS 4 `boot.img`, header v4, page 4096) — [HARDWARE.md](file) says 5.15.194 for HyperOS 3.0.310; verify `uname -r` live | [DTB]/[DOC]/[LIVE] |

## 2. CPU, topology and ISA

| Item | Value | Tag |
| --- | --- | --- |
| Cluster 0 | 4× Cortex-A53, `cpu@0..3`, `reg = <0x0 0x0>` … `<0x0 0x3>`, `capacity-dmips-mhz = 0x400`, `qcom,freq-domain = <&cpufreq_hw 0 7>`, MPIDR `0x000-0x003` | [DTB] |
| Cluster 1 | 4× Cortex-A73, `cpu@100..103`, `reg = <0x0 0x100>` … `<0x0 0x103>`, `capacity-dmips-mhz = 0x666`, `qcom,freq-domain = <&cpufreq_hw 1 7>`, MPIDR `0x100-0x103` | [DTB] |
| Enable method | `psci`, `arm,psci-1.0`, `method = "smc"` | [DTB] |
| MIDR / features | not yet read live (`/proc/cpuinfo`); expected Cortex-A53 r0p4 `0x410fd034`, Cortex-A73 r0p1 `0x410fd0a1` | [LIVE] |
| ISA level | **ARMv8.0-A only.** No LSE atomics (`LDADD/CAS/SWP`), no `LDAPR` (v8.3), no PAN (v8.1), no UAO (v8.2), no FP16 arithmetic (v8.2). A73/A53 do not implement LSE. | arch fact |
| 16K pages | Cortex-A73 supports the 16 KB translation granule; **Cortex-A53 does not** (it has 4K and 64K). XNU arm64 is 16K-only → the kernel must run on the four A73 cores (MPIDR `0x100-0x103`), A53s parked. `ios-topaz` does the same ("gold-only 16K"). | [DOC]+arch fact, confirm live |
| Cache / µarch notes | A73: 64K L1I? (2×32K? per core L2 256K shared? check TRM if needed); not needed for port data | — |

Implication: HakiOS `common` builds with
`XNU_CPU_FLAGS="-march=armv8.2-a -mtune=cortex-a78 -D__ARM_ARCH_8_2__=1"` and its user space
(Darwin 26/27, arm64e) uses v8.2+ instructions. Both need a v8.0 path; see `PORTING_STATUS.md`
(G1, G2, G5).

## 3. Memory

| Item | Value | Tag |
| --- | --- | --- |
| RAM type / size | LPDDR4X; 4/6/8 GB by SKU (DTB `/memory` is a placeholder filled by ABL (`ddr-regions`); [LIVE] `/proc/meminfo`, live `/memory`) | [DOC]/[LIVE] |
| Reserved memory | `/reserved-memory` node present in base DTB (starts near line 479); includes `wlan_msa_region@51900000` (see radio), `cont_splash_region` (framebuffer), `ramoops`, `adsp`/`cdsp`/`mpss` regions etc. Exact base/size per region: **[LIVE]** | [DTB]/[LIVE] |
| DDR / bandwidth | RPMh `MC0`/`SH0`/`ACV` names to be checked live; not yet parsed | [LIVE] |

## 4. Storage

| Item | Value | Tag |
| --- | --- | --- |
| UFS host | `ufshc@4804000`, compatible `qcom,ufshc`, `reg-name ufs_mem` at **0x04804000**; UFS 2.2 | [DTB]/[DOC] |
| Partitions | GPT via `/dev/block/by-name/*`; A/B (virtual A/B with `super`, separate `init_boot`); exact names live | [DOC]/[LIVE] |
| Stock layout | `boot` (v4 header, 4096 page, 100 MB), `init_boot` (ramdisk 2,573,932 B), `vendor_boot` (v4: dtb 6,445,176 B = 16 DTBs, vendor_ramdisk 16,205,663 B, dtb_addr 0x01F00000), `dtbo` (25 MB, 70 overlays), `super` (7.6 GB dynamic: system/vendor/product/odm/system_ext/vendor_dlkm), `userdata`, `logdump`? | [DTB] files / [DOC] |

## 5. Display and panels

| Item | Value | Tag |
| --- | --- | --- |
| DSI controller 0 | **0x05E94000** (`dsi_ctrl`); PHY/pll nodes in base DTB | [DTB] |
| MDP interface 1 | **0x05E6B800** (`mdp_intf_base`) — used by `display-scan` | [DTB] |
| DISPCC | **0x05F00000** (`qcom,khaje-dispcc`); MDSS GDSC/clocks offsets not yet read | [DTB] |
| Panel family A (p19a 0e 0a) | `qcom,mdss_dsi_p19a_38_0e_0a_new_p10_video_dphy` (also `new_p11`, `new_p20`, `_mp_`, plain, `_p11`, `_p20`), name `"p19a 0e 0a video dphy"`: **1080×2396 @ 120 Hz** (`0x438 × 0x95C`, fps `0x78`), `dsi_video_mode`, DCS backlight min 5, max 4095 (`0xFFF`), init 265 (`0x109`), `bl_ctrl_dcs`, no `bl-inverted-dbv`; hfp 0x70 hbp 0x50 hpw 0x20 vfp 0x0a vbp 0x18 vpw 0x02; reset sequence `<1 2 0 2 1 10>` ms | [DTB] dtbo-21 merged |
| Panel family B (p19a 41 02 0b) | `qcom,mdss_dsi_p19a_41_02_0b_video_dphy`, name `"p19a 41 02 0b dphy nt36532 COST"`: **1080×2392 @ 120 Hz**, same backlight range; hfp 0x6a hbp 0x4b hpw 0x14 vfp 0x8c vbp 0x1a vpw 0x02 | [DTB] dtbo-21 |
| Other panels in shared overlays | `sim` 640×480 (`qcom,mdss_dsi_sim_video`), `nt36672e` 1080×2408, `td4330_truly_v2` 1080×2280 @60 Hz — **not p19a**, ignore | [DTB] |
| Active panel | **[LIVE]**: `/proc/cmdline` → `msm_drm.dsi_display0=<node name>`; `dmesg | grep -i panel`; `/sys/class/graphics/fb0/virtual_size` | [LIVE] |
| Conflict to settle | repo README says 1080×2396; `HARDWARE.md` says 1080×2280 (the latter matches the td4330 panel, probably wrong for zephyr). The panel A/B nodes give 2396/2392. | [DOC] vs [DTB] |
| Brightness | DCS command 0x51 via DSI (needs DSI controller + DISPCC clocks); `backlight { type = "soft" }` works without it | [DTB] |
| Refresh | 120 Hz panel; DSI video mode timing above; frequencies for 90/60 may exist in DFPS list (`0x78 0x5a 0x3c` seen in a p19a node) | [DTB] |
| Framebuffer left by ABL | base/size/stride from the live DT `cont_splash_region` or `opencore dump --root`; likely 1080×2396×4 B | [LIVE] |

## 6. Touch and fingerprint

| Item | Value | Tag |
| --- | --- | --- |
| Touch options | Dual-sourced: (a) **Synaptics TCM** on I2C address 0x20 (`synaptics,tcm-i2c`, `qcom,i2c-touch-active = "synaptics,tcm-i2c"` in `dtbo-21`), (b) **FocalTech FT3683G** on SPI (per `HARDWARE.md`/`README.md`; `focaltech_fts.ko`/`ft3683g_spi` in modules; `dtbo-30` has focaltech nodes) | [DTB]+[DOC] |
| This unit's controller | **[LIVE]**: `/proc/bus/input/devices` (name of touch input device), live overlay, `getprop | grep -i touch`, dmesg | [LIVE] |
| HakiOS driver fit | `touch-ft3658u` is FocalTech FTS on a GENI SPI engine (FT3658U); `touch-goodix` is Goodix SPI; `touch-ft5x06` is FocalTech on I2C (FT5x06 family) — none is FT3683G or Synaptics TCM out of the box. A new driver or an adaptation is needed. Sapphire/topaz have SM6225 FTS work. | [DOC] |
| Fingerprint | Goodix FOD under display (`goodix_fod.so`, `xiaomi-fp` node in overlays `dtbo-28..33,40..43`); not used by HakiOS | [DTB]/[DOC] |

## 7. GPU

| Item | Value | Tag |
| --- | --- | --- |
| Node | `qcom,kgsl-3d0@5900000`, compatible `qcom,kgsl-3d0`, `qcom,kgsl-3d` | [DTB] |
| Chip ID / model | `qcom,chipid = <0x6010001>`, `qcom,gpu-model = "Adreno610v2"` — **Adreno 610 v2** (use the real chip data, not marketing names; the same chip ID `0x06010001` as sapphire's A610 work) | [DTB] |
| Registers | `kgsl_3d0_reg_memory` **0x05900000** (+0x90000); `cx_dbgc` **0x05961000** (+0x800); IRQ `<0 0xb1 4>` (SPI 177, level high) | [DTB] |
| Clocks (names) | `core_clk`, `rbbmtimer_clk`, `iface_clk`, `ahb_clk`, `mem_clk`, `gmu_clk`, `smmu_vote`, `apb_pclk`, `gpu_cc_ahb`, `gcc_gpu_memnoc_gfx`, `gpu_cc_hlos1_vote_gpu_smmu`, `gcc_gpu_snoc_dvm_gfx` | [DTB] |
| GPUCC | `qcom,khaje-gpucc` node exists (~0x05090000? confirm from DTS in live capture); `qcom,gpucc` phandle referenced | [DTB] |
| SMMU | `kgsl-smmu@0x59a0000` (GPU SMMU), `apps-smmu@0xc600000` | [DTB] |
| Zap shader | `zap-shader { memory-region = <0x146>; }` → reserved memory region phandle (find name in live DTS) | [DTB] |
| Power levels | `qcom,gpu-pwrlevel-bins`: bin0 8 levels 1260, 1115, 1025, 785, 600, 465, 320, 0 MHz; bin1/2 are shorter bins (1115…0, 1025…0). Verify active bin live (`gpu_available_frequencies`) | [DTB] |
| UBWC | `qcom,ubwc-mode = 1`; supplies `vdd`/`vddcx` | [DTB] |
| HakiOS fit | Current `gpu-a660` driver needs A660-family with GMU registers (`gpu`, `gmu`, `gpucc`, `cx_misc`, `rscc`, `smmu`, `pdc`, `qfprom`). Khaje's node has **no GMU / cx_misc / rscc** — it is the earlier A6xx register layout with kgsl-smmu + gpucc. The current driver is not a data-only fit; a new driver path is needed. Old `hakios-sapphire-a610` has A610 Metal code to study. | [DOC]+[DTB] |

## 8. Radio: Wi-Fi and Bluetooth

| Item | Value | Tag |
| --- | --- | --- |
| Chip | **Qualcomm WCN3950** combo (`ro.hardware.wlan.chip=wcn3950`, `ro.hardware.wlan.vendor=qcom`) — [HARDWARE.md] | [DOC] |
| Style | Integrated CNSS/ICNSS-family: `qcom,icnss@C800000` (base `0x0C800000`), `qcom,wlan-msa-fixed-region` with `wlan_msa_region@51900000`, `bt_wcn3990` node, `qcom,smp2p-modem` / `qcom,smp2p-wlan` | [DTB] |
| Firmware names | **[LIVE]** list `/vendor/firmware`, `/vendor/firmware_mnt/image`, `/vendor/firmware/wlan` (expect `bdwlan.*`, `wlanmdsp.mbn` or `wcnss.*`?? WCN3950 CNSS-style uses `bdwlan.bin`/`.elf`, `wlan_fw` image, `WCNSS_qcom_cfg.ini` symlink seen in proprietary-files) | [LIVE] |
| HakiOS fit | Current tree has `wifi-wcn6750` (ath11k on WPSS DSP, PCIe/SoC). WCN3950 is **not** WCN6750; the nearest references are the WCN3988 integrated work in `ios-topaz`/`ios-sapphire` and old HakiOS. Wi-Fi/BT is a later-phase project. | [DOC] |

## 9. Audio

| Item | Value | Tag |
| --- | --- | --- |
| Codec | **WCD937x** (WCD9370/WCD9375 family) on SoundWire, Bolero macros in base DTB: `rx-macro@a600000`, `va-macro@a730000`, `tx-macro@a620000`? (tx-macro present per alias `tx_swr_clk_sleep`), `bolero-codec` node, `swr0`/`swr1` aliases | [DTB] |
| Speaker amplifiers | OCA72xxx @ I2C 0x58 / FS1815 @ 0x34? (from earlier research) — confirm from live DTB/dmesg | [DOC]/[LIVE] |
| HakiOS fit | `mic-wcd938x` is WCD938x on SoundWire with LPASS `tx-macro`/`va-macro`/`swr`; khaje has WCD937x (same Bolero family, different codec) — driver work needed. `speaker-aw88261` is for AW88261 amps (not the same as OCA72xxx/FS1815). | [DOC] |

## 10. Power, PMIC, charging

| Item | Value | Tag |
| --- | --- | --- |
| PMICs | PM6125 (`qcom,pm6125@0`, `qcom,pm6125@1`? plus `pmi632`? check live), PM8008 on I2C @8/@9 (camera LDOs, `qcom,pm8008-regulator`) | [DTB] |
| Power-on block | `qcom,qpnp-power-on` at `reg = <0x800>` → SPMI peripheral **0x008** under `pm6125@0` (draft `buttons { pon = <0x008>; }`) | [DTB] |
| Volume-up key | `gpio_keys/vol_up`: `gpios = <phandle 5 1>` → GPIO 5 of PM6125 (draft `volume-up = <0x0c4>`); verify phandle target | [DTB] |
| Charger / gauge | `sc6601` / `bq25960` / `sc853x` (from earlier research; confirm live via dmesg and i2c nodes) | [DOC]/[LIVE] |
| HakiOS fit | `buttons-pmic` supports PMIC arbiter v1/v2/v3 (qcom,spmi-pmic-arb version? read `qcom,pmic-arb-version` from base DTB/live) — likely works as data once PMIC ids are confirmed. `battery-uefi` needs the loader's `uefi-charger` (Qualcomm charger protocols in ABL UEFI; zephyr may or may not have them — test). | [DOC] |

## 11. Sensors

From `HARDWARE.md` (HyperOS inventory) — all **[DOC]**, verify live (`dumpsys sensorservice`):

- Accelerometer / gyro: STK83xx / BMA5? (accelerometer), STK6A2X / SiP1328? (gyro?)
- Magnetometer: MMC56x3x / QMC630x
- SAR: SX937x
- Proximity/light: likely under the sensor DSP.

On Qualcomm Android these sensors usually sit behind the **SLPI/ADSP sensor DSP** (FastRPC), not on the AP's I2C
bus. HakiOS's `imu-lsm6dso`/`imu-bmi160` drivers talk to an IMU directly on AP I2C pins; that will not
work if the chip is on the sensor DSP. Check live (`i2c` nodes in the DTB, `/vendor/lib64/sensors.*.so`).

## 12. Clocks, CPU frequency, thermal

| Item | Value | Tag |
| --- | --- | --- |
| GCC | **0x01400000** (`qcom,khaje-gcc`, + syscon) | [DTB] |
| DISPCC | **0x05F00000** (`qcom,khaje-dispcc`) | [DTB] |
| GPUCC | `qcom,khaje-gpucc` (address to pull from live/base DTB) | [DTB] |
| CPU freq block | `qcom,cpufreq-hw` (OSM layout, `block = "osm"`), first domain **0x0F521000**, second **0x0F523000** (`freq-domain0`, `freq-domain1`), size 0x1000 each, 4 + 4 cores | [DTB] |
| TSENS | `tsens@c222000`, `qcom,tsens24xx`, `tsens_tm_physical` **0x04411000**, `tsens_srot_physical` (address to pull), 2 interrupts | [DTB] |
| Thermal zones | `/soc/thermal-zones` in base DTB (trips for pm6125, cdsp, cpu, etc.) | [DTB] |
| HakiOS feature | `cpufreq-epss` driver handles both EPSS and OSM layouts via `cpufreq { block }`; `thermal { tsens }` + `cpufreq` → `thermal=1/2`. Data mostly present; needs offsets for display clocks for backlight (`gcc-disp-ahb-cbcr`, `dispcc-mdss-gdscr`, `dispcc-mdss-ahb-cbcr`) from `aosp-untested-kernel/5.15.185/drivers/clk/qcom/{gcc,dispcc}-khaje.c`. | [DOC] |

## 13. System blocks and addresses (quick sheet)

| Block | Address | Tag |
| --- | --- | --- |
| GICv3 distributor | `0x0F200000` | [DTB] |
| GICv3 redistributor | `0x0F300000` | [DTB] |
| UFS host `ufs_mem` | `0x04804000` | [DTB] |
| GCC | `0x01400000` | [DTB] |
| DISPCC | `0x05F00000` | [DTB] |
| DSI0 ctrl | `0x05E94000` | [DTB] |
| MDP intf1 | `0x05E6B800` | [DTB] |
| TSENS TM | `0x04411000` | [DTB] |
| cpufreq-hw (OSM) domain 0/1 | `0x0F521000` / `0x0F523000` (size 0x1000) | [DTB] |
| TLMM pins | `0x0A7C0000` (GPIO n at +0x1000·n) | [DTB]/[DOC] |
| SPMI arbiter core / cnfg / obsrvr / chnls | `0x01C40000` / `0x01C0A000` / `0x03E00000` / `0x01E00000`, `qcom,ee = 0` | [DTB] |
| kgsl-3d0 | `0x05900000` (+0x90000), `cx_dbgc` `0x05961000` (+0x800), IRQ SPI 177 | [DTB] |
| kgsl-smmu | `0x059A0000` | [DTB] |
| apps-smmu | `0x0C600000` | [DTB] |
| icnss (WLAN/BT) | `0x0C800000` | [DTB] |
| wlan_msa_region | `0x51900000` (size from live DTS) | [DTB] |
| rx-macro / va-macro | `0x0A600000` / `0x0A730000` (Bolero) | [DTB] |
| geni serial hs (debug UART?) | `0x04A8C000` (+0x4000) | [DTB] |
| UART base for OpenDuet config | **[LIVE]**: only if a PL011-style debug UART is usable; the loader/kernel log goes through the loader's log, not a serial port | [LIVE] |
| ramoops | reserved-memory node; address/size in live DTS | [LIVE] |

## 14. Boot images and firmware partition layout (HyperOS 4.0.4)

Extracted by `workbench/extract_stock.py` into `firmware-extract/hyperos4/`:

- `boot.img`: header v4, page 4096, no ramdisk (ramdisk is in `init_boot`), kernel `Image`
  47,647,232 bytes.
- `vendor_boot.img`: header v4; cmdline includes
  `video=vfb:640x400,bpp=32,memsize=3072000 log_buf_len=2M mtdoops.fingerprint=zephyr:13/OS4.0.4.0.XBUMIXM:user ... bootconfig`;
  vendor_ramdisk 16,205,663 B; **dtb section 6,445,176 B = 16 base DTBs**; `dtb_addr = 0x01F00000`.
  - Base DTB index 7 = "Khaje SoC", msm-id `0x206`, board-id 0 → `vendor_boot-dtb-07.dtb`.
  - Other khaje variants: `-06` (Khaje 3Gb), `-08` (msm-id 0x24a), `-09` (Khajeg 0x249), `-10` (Khajep 0x231).
- `dtbo.img`: 70 overlays (25 MB). Overlays that mention p19a (`dtbo-19,21,22,26,27,28,30,32,33,36,39,40,43`),
  with msm-id `0x206`: `19` (board 0x21), `21` (0x10022), `27` (0x10122), `28` (0x1010b, also 0x24a),
  `30` (0x1000b, includes focaltech), `32` (0x2010b), `33` (0x1000b, also 0x24a), `-22` (0x10022, also 0x24a).
  Which overlay set the phone actually applies is decided by ABL and is visible in the live FDT.
- `init_boot.img`: ramdisk 2,573,932 B.

OpenCore notes for header v4: `OcConfigurationLib.py` says v3/v4 boot images take their device trees
from `vendor_boot` (ABL reads them there), and `DeviceTreeFrom = 'live'` needs `HeaderVersion >= 3`.
The zephyr manifest must therefore carry the right `HeaderVersion` (4) and the stock DTBs/overlays.

## 15. Android-side software identifiers (for the capture and for later firmware pull)

| Item | Value | Tag |
| --- | --- | --- |
| Platform | `ro.board.platform=bengal`; `ro.hardware=khaje`? (check live) | [DOC]/[LIVE] |
| WLAN | `ro.hardware.wlan.chip=wcn3950`, `ro.hardware.wlan.vendor=qcom` | [DOC] |
| Kernel modules (vendor_dlkm) | 268 modules incl. `msm_kgsl.ko`, `msm_drm.ko`, `synaptics_tcm_ts.ko`, `focaltech_fts.ko`, `wcd937x_dlkm.ko`, … | [DOC] |
| Kernel modules (system_dlkm) | 19 modules (5.15.194) | [DOC] |
| Touch firmware files | `focaltech_ts_fw_sanxing*.bin`, `goodix_cfg_group.bin`, `goodix_firmware.bin` in `proprietary-files.txt` | [DOC] |

## 16. Questions the live phone must answer (checklist)

1. `ro.product.device`, `ro.product.model`, SKU, build fingerprint, `uname -r`, `ro.boot.hardware`.
2. `/proc/cpuinfo`: MIDR of A53/A73, `Features` line (does it list `atomics`? should not), `Serial`
   (redacted by the script).
3. `/proc/meminfo`: total RAM; live `/memory` and `/reserved-memory` (bases/sizes).
4. `/proc/cmdline`: `msm_drm.dsi_display0=...` (active panel node), bootconfig args, slot.
5. Live FDT: which overlay nodes were applied (panel, touch, fingerprint, sensors, keys), `__symbols__`.
6. Framebuffer: `cont_splash_region` in live FDT, `/sys/class/graphics/fb0/*` (size, stride, bpp);
   what ABL left on screen (for `loader { fb-base = ... }` and OpenCore's config block).
7. GPU: `/sys/class/kgsl/kgsl-3d0/gpu_model`, `gpu_available_frequencies`, devfreq governor/cur_freq.
8. Touch input device name (`/proc/bus/input/devices`) → FocalTech or Synaptics; which driver module
   is loaded (`lsmod`/`/sys/module`).
9. Wi-Fi/BT: firmware file list under `/vendor/firmware*`; `dmesg | grep -i icnss|cnss|wlan`; MACs
   redacted.
10. PMICs on SPMI: `/sys/bus/spmi/devices` or `dmesg | grep -i spmi`, charger/gauge names.
11. Sensors: `dumpsys sensorservice` list, whether anything is on AP I2C or all on SLPI.
12. `fastboot getvar all` (while in bootloader): slot, `current-slot`, `hw-revision`, `unlocked`,
    partition sizes, `fastboot boot` support (tested in Phase 3).
13. `vendor_boot` / `dtbo` on the phone vs the copies in `Documents/firmware` (same build? check
    `ro.build.display.id`).
