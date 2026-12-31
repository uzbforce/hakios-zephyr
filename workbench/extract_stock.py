#!/usr/bin/env python3
"""Read-only extractor for zephyr (p19a) stock Android images.

Parses Android boot images (header v0-v4), vendor_boot (v3/v4), and dtbo tables
without any Android tooling.  Writes extracted blobs and (when dtc is found)
decompiled DTS next to them.

Usage: extract_stock.py IMAGES_DIR OUT_DIR [--dtc PATH]
"""
from __future__ import annotations

import argparse
import os
import struct
import subprocess
import sys
from pathlib import Path

BOOT_MAGIC = b"ANDROID!"
VNDR_MAGIC = b"VNDRBOOT"
DTBO_MAGIC = 0xD7B7AB1E
DTB_MAGIC = 0xD00DFEED


def pages(n: int, page: int = 4096) -> int:
    return (n + page - 1) // page * page


def parse_boot(data: bytes) -> dict:
    magic = data[:8]
    if magic != BOOT_MAGIC:
        raise ValueError("not an Android boot image")
    ver = struct.unpack_from("<I", data, 40)[0]
    ksize, rsize = struct.unpack_from("<II", data, 8)
    out = {"header_version": ver, "kernel_size": ksize, "ramdisk_size": rsize}
    if ver >= 3:
        # v3/v4: no page-size field (always 4096); kernel and ramdisk are 4096-aligned.
        # layout: magic, kernel_size, ramdisk_size, os_version, header_size, reserved[4],
        #         header_version@40, cmdline[1536]@44, signature_size@1580
        page = 4096
        out["page_size"] = page
        out["os_version"] = struct.unpack_from("<I", data, 16)[0]
        out["header_size"] = struct.unpack_from("<I", data, 20)[0]
        out["cmdline"] = data[44:44 + 1536].split(b"\0", 1)[0].decode("utf-8", "replace")
        out["signature_size"] = struct.unpack_from("<I", data, 1580)[0]
        off = page
        out["kernel"] = data[off:off + ksize]; off += pages(ksize, page)
        out["ramdisk"] = data[off:off + rsize]; off += pages(rsize, page)
        out["second_size"] = 0
        out["dtb_size"] = 0
    else:
        kaddr, raddr, ssize, saddr, tags, page = struct.unpack_from("<6I", data, 12)
        out.update({"page_size": page, "kernel_addr": kaddr, "ramdisk_addr": raddr,
                    "second_size": ssize, "os_version": struct.unpack_from("<I", data, 16)[0] ^ struct.unpack_from("<I", data, 16)[0]})
        off = page
        out["kernel"] = data[off:off + ksize]; off += pages(ksize, page)
        out["ramdisk"] = data[off:off + rsize]; off += pages(rsize, page)
        out["second"] = data[off:off + ssize]; off += pages(ssize, page)
        if ver == 2:
            out["dtb_size"] = struct.unpack_from("<I", data, 1648)[0]
            out["dtb"] = data[off:off + out["dtb_size"]]
        elif len(data) > 1636:
            # v0/v1: recovery_dtbo @ 1632, dtb @ 1648
            rd_size = struct.unpack_from("<I", data, 1632)[0]
            dtb_size = struct.unpack_from("<I", data, 1648)[0]
            out["dtb_size"] = dtb_size
            out["dtb"] = data[off + pages(rd_size, page):off + pages(rd_size, page) + dtb_size]
    return out


def parse_vendor_boot(data: bytes) -> dict:
    if data[:8] != VNDR_MAGIC:
        raise ValueError("not a vendor_boot image")
    # v3/v4: magic, header_version, page_size, kernel_addr, ramdisk_addr, vendor_ramdisk_size,
    #        cmdline[2048]@28, tags_addr@2076, dtb_size@2080, dtb_addr@2084 (u64),
    #        v4 only: vendor_ramdisk_table_size@2092, entry_num@2096, entry_size@2100, bootconfig_size@2104
    ver, page, kaddr, raddr, vsize = struct.unpack_from("<5I", data, 8)
    # zephyr's HyperOS 4 vendor_boot (v4): after the 2048-byte cmdline at 28,
    # tags_addr @2076, header_size @2096 (=2128), dtb_size @2100, dtb_addr @2104,
    # vendor_ramdisk_table_size @2112, entry_num @2116, entry_size @2120, bootconfig_size @2124.
    out = {"header_version": ver, "page_size": page, "vendor_ramdisk_size": vsize,
           "cmdline": data[28:28 + 2048].split(b"\0", 1)[0].decode("utf-8", "replace"),
           "tags_addr": struct.unpack_from("<I", data, 2076)[0],
           "header_size": struct.unpack_from("<I", data, 2096)[0],
           "dtb_size": struct.unpack_from("<I", data, 2100)[0],
           "dtb_addr": struct.unpack_from("<I", data, 2104)[0]}
    off = page
    out["vendor_ramdisk"] = data[off:off + vsize]; off += pages(vsize, page)
    dsize = out["dtb_size"]
    out["dtb"] = data[off:off + dsize]; off += pages(dsize, page)
    if ver >= 4:
        vrt_size, vrt_num, vrt_entry, bc_size = struct.unpack_from("<4I", data, 2112)
        out["ramdisk_table"] = data[off:off + vrt_size]; off += pages(vrt_size, page)
        out["bootconfig"] = data[off:off + bc_size]
    return out


def split_dtbs(blob: bytes) -> list[bytes]:
    """Split concatenated FDT blobs (dtb / dtbo table payload)."""
    out, off = [], 0
    while off + 40 <= len(blob):
        if struct.unpack_from(">I", blob, off)[0] != DTB_MAGIC:
            # skip zero/other padding until the next DTB magic
            nxt = blob.find(b"\xd0\x0d\xfe\xed", off + 1)
            if nxt < 0:
                break
            off = nxt
            continue
        size = struct.unpack_from(">I", blob, off + 4)[0]
        if size < 40 or off + size > len(blob):
            break
        out.append(blob[off:off + size])
        off += size + (-size % 4)
    return out


def parse_dtbo(data: bytes) -> list[dict]:
    if struct.unpack_from(">I", data, 0)[0] != DTBO_MAGIC:
        raise ValueError("not a dtbo table")
    total, hsz, entry_size, entry_count, entry_off, page, ver = struct.unpack_from(">7I", data, 4)
    out = []
    for i in range(entry_count):
        sz, off, idv, rev, custom = struct.unpack_from(">5I", data, entry_off + i * entry_size)
        out.append({"size": sz, "offset": off, "id": idv, "rev": rev, "custom": custom,
                    "blob": data[off:off + sz]})
    return out


def decompile(dtc: str, blob: bytes, dest: Path):
    dtb = dest.with_suffix(".dtb")
    dtb.write_bytes(blob)
    dts = dest.with_suffix(".dts")
    r = subprocess.run([dtc, "-I", "dtb", "-O", "dts", "-q", str(dtb)], capture_output=True)
    if r.returncode == 0:
        dts.write_bytes(r.stdout)
        return True
    return False


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("images")
    ap.add_argument("out")
    ap.add_argument("--dtc", default=None)
    args = ap.parse_args()
    img = Path(args.images)
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    dtc = args.dtc
    if dtc is None:
        for cand in (os.environ.get("DTC"), "/usr/bin/dtc", "/usr/local/bin/dtc"):
            if cand and Path(cand).exists():
                dtc = cand
                break

    # boot.img
    b = parse_boot((img / "boot.img").read_bytes())
    print(f"boot.img: header v{b['header_version']}, page {b['page_size']}, kernel {len(b['kernel'])} B, "
          f"ramdisk {len(b['ramdisk'])} B, os_version {b['os_version']:#x}, cmdline {b.get('cmdline','')!r}")
    (out / "boot-kernel.Image").write_bytes(b["kernel"])
    if b.get("dtb_size"):
        for i, d in enumerate(split_dtbs(b.get("dtb", b""))):
            decompile(dtc, d, out / f"boot-dtb-{i:02d}")

    # vendor_boot.img
    v = parse_vendor_boot((img / "vendor_boot.img").read_bytes())
    print(f"vendor_boot.img: header v{v['header_version']}, page {v['page_size']}, ramdisk {len(v['vendor_ramdisk'])} B, "
          f"dtb {v['dtb_size']} B, cmdline {v['cmdline']!r}")
    if v.get("bootconfig"):
        (out / "vendor_boot.bootconfig").write_bytes(v["bootconfig"])
    dtbs = split_dtbs(v["dtb"])
    print(f"  base DTBs: {len(dtbs)}")
    for i, d in enumerate(dtbs):
        decompile(dtc, d, out / f"vendor_boot-dtb-{i:02d}")

    # dtbo.img
    for i, e in enumerate(parse_dtbo((img / "dtbo.img").read_bytes())):
        ok = decompile(dtc, e["blob"], out / f"dtbo-{i:02d}")
        print(f"dtbo[{i:02d}]: {e['size']} B id={e['id']:#x} rev={e['rev']:#x} custom={e['custom']} dts={'ok' if ok else 'FAIL'}")

    # init_boot.img (ramdisk)
    ib = parse_boot((img / "init_boot.img").read_bytes())
    print(f"init_boot.img: header v{ib['header_version']}, ramdisk {len(ib['ramdisk'])} B")
    (out / "init_boot-ramdisk").write_bytes(ib["ramdisk"])


if __name__ == "__main__":
    main()
