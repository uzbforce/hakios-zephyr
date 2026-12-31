#!/bin/sh
# Host side of zephyr USB device mode (boot-arg usb=2): CDC-ECM Ethernet, live kernel log on
# UDP 5140, ADB-like console shell on TCP 2323. The phone is 192.168.7.2; this host is .1.
#
#   workbench/usbdebug.sh net            wait for the phone's USB Ethernet and set 192.168.7.1/24
#   workbench/usbdebug.sh log [FILE]     print the live console (UDP 5140), append to FILE if given
#   workbench/usbdebug.sh shell          connect to the console shell (TCP 2323)
#   workbench/usbdebug.sh status         show the interface, address and MAC
#
# Needs root for the address; run with sudo or have sudo ask. Set IFACE=... to skip the MAC wait.
# If a host firewall is on, allow incoming traffic on the USB interface first:
#   sudo iptables -I ufw-before-input 1 -i enx02005e77ee01 -j ACCEPT
set -eu
here=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
mac=02:00:5e:77:ee:01
if [ "$(id -u)" -eq 0 ]; then
	sudo=
else
	sudo=${SUDO:-sudo}
fi

find_iface() {
	if [ -n "${IFACE:-}" ]; then
		printf '%s\n' "$IFACE"
		return 0
	fi
	for d in /sys/class/net/*; do
		if [ "$(cat "$d/address" 2>/dev/null)" = "$mac" ]; then
			basename "$d"
			return 0
		fi
	done
	return 1
}

wait_iface() {
	ifname=$(find_iface || true)
	if [ -n "$ifname" ]; then
		printf '%s\n' "$ifname"
		return 0
	fi
	echo "waiting for the phone's USB Ethernet ($mac)..." >&2
	while :; do
		ifname=$(find_iface || true)
		[ -n "$ifname" ] && { printf '%s\n' "$ifname"; return 0; }
		sleep 1
	done
}

cmd=${1:-}
case "$cmd" in
net)
	ifname=$(wait_iface)
	nmcli dev set "$ifname" managed no 2>/dev/null || true
	$sudo ip addr replace 192.168.7.1/24 dev "$ifname"
	$sudo ip link set "$ifname" up
	echo "$ifname up: 192.168.7.1 <-> phone 192.168.7.2; log udp/5140, shell tcp/2323" >&2
	;;
log)
	wait_iface >/dev/null
	if [ $# -ge 2 ]; then
		exec python3 "$here/usbdebug.py" log "$2"
	else
		exec python3 "$here/usbdebug.py" log
	fi
	;;
shell)
	wait_iface >/dev/null
	echo "connecting to 192.168.7.2:2323 (Ctrl-C to leave; type 'exit' in the shell to end it)" >&2
	exec python3 "$here/usbdebug.py" shell 192.168.7.2
	;;
status)
	ifname=$(find_iface || true)
	if [ -z "$ifname" ]; then
		echo "no interface with MAC $mac"
		exit 1
	fi
	ip -d addr show dev "$ifname" | sed -n '1,8p'
	;;
*)
	sed -n '2,14p' "$0" | sed 's/^# \{0,1\}//'
	exit 1
	;;
esac
