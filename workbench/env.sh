#!/bin/bash
# shellcheck shell=bash
# source this from bash:  . workbench/env.sh
# Sets the tool paths used by the workspace. Nothing here depends on ~/.bashrc.
HAKIOS_WS="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export HAKIOS_WS
export HAKIOS="$HAKIOS_WS/upstream/hakios-xnu-kernel"
export HAKIOS_XNU_UEFI="$HAKIOS_WS/upstream/xnu-uefi"
export THEOS="$HAKIOS_WS/tools/theos"
export DARWIN_SDK="$HAKIOS_WS/tools/sdks/iPhoneOS16.5.sdk"
export XNU_SRC="$HAKIOS_WS/upstream/xnu-12377-hakios"
export XNUDEPS="$XNU_SRC-deps"
export PORT_REPO="$HAKIOS_WS/ports/hakios-device-zephyr"
export LIVE_CAPTURE="$HAKIOS_WS/firmware-extract/live"
# the HakiOS checkout is the working tree: run its tools from it
cd "$HAKIOS" || return 1
