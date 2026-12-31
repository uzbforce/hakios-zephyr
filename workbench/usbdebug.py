#!/usr/bin/env python3
"""Host I/O for zephyr USB debugging: UDP console log (5140) and TCP console shell (2323).

Called by workbench/usbdebug.sh; no third-party modules are needed.
"""
import os
import select
import socket
import sys


def log(path):
    out = open(path, "ab", buffering=0) if path else None
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    sock.bind(("0.0.0.0", 5140))
    stdout = sys.stdout.buffer
    try:
        while True:
            data, _ = sock.recvfrom(65535)
            stdout.write(data)
            stdout.flush()
            if out is not None:
                out.write(data)
    except KeyboardInterrupt:
        pass
    finally:
        sock.close()
        if out is not None:
            out.close()


def shell(host):
    sock = socket.create_connection((host, 2323))
    sock.setblocking(False)
    stdin = sys.stdin.fileno()
    stdout = sys.stdout.buffer
    try:
        while True:
            readable, _, _ = select.select([stdin, sock], [], [])
            if sock in readable:
                data = sock.recv(65536)
                if not data:
                    break
                stdout.write(data)
                stdout.flush()
            if stdin in readable:
                data = os.read(stdin, 4096)
                if not data:
                    break
                sock.sendall(data)
    except (KeyboardInterrupt, ConnectionError, OSError):
        pass
    finally:
        sock.close()


def main():
    if len(sys.argv) < 2 or sys.argv[1] not in ("log", "shell"):
        sys.exit("usage: usbdebug.py log [FILE] | shell [HOST]")
    if sys.argv[1] == "log":
        log(sys.argv[2] if len(sys.argv) > 2 else None)
    else:
        shell(sys.argv[2] if len(sys.argv) > 2 else "192.168.7.2")


if __name__ == "__main__":
    main()
