#!/bin/sh
# Xroga: makes a Windows installation stick on a Mac or Linux computer, from a Windows .iso you already have.
#   sh winusb.sh list
#   sudo sh winusb.sh write /dev/sdX Windows.iso --erase        (Mac: /dev/diskN)
# The stick starts computers with UEFI (every computer sold with Windows 8 or later). Everything on it is erased.
set -eu

die() { echo "REFUSED: $*" >&2; exit 1; }
need() { command -v "$1" >/dev/null 2>&1 || die "'$1' is missing. Install it: $2"; }
OS=$(uname -s)
# Files of this size or more do not fit on the stick's file system and are split.
SPLIT_FROM=${XROGA_SPLIT_FROM:-4294967295}
PART_MB=${XROGA_PART_MB:-3800}

list() {
  if [ "$OS" = Darwin ]; then diskutil list external physical
  else lsblk -d -p -o NAME,SIZE,MODEL,TRAN,RM | awk 'NR==1 || / usb +[01]$/ || / 1$/'; fi
}

[ "${1:-}" = list ] && { list; exit 0; }
[ "${1:-}" = write ] || die "say: list, or write <disk> <Windows.iso> --erase"
DISK=${2:-}; ISO=${3:-}
[ -n "$DISK" ] && [ -b "$DISK" ] || [ "$OS" = Darwin ] || die "no such disk: ${DISK:-none}. See: sh winusb.sh list"
[ -f "$ISO" ] || die "no such .iso file: ${ISO:-none}"
[ "${4:-}" = --erase ] || die "this erases all of $DISK. Add --erase once that is agreed."
[ "$(id -u)" = 0 ] || die "run it with sudo"

need wimlib-imagex "brew install wimlib, or the package wimtools"

WORK=$(mktemp -d)
ISODIR=$WORK/iso; USB=$WORK/usb
mkdir -p "$ISODIR" "$USB"
cleanup() {
  if [ "$OS" = Darwin ]; then hdiutil detach "$ISODIR" >/dev/null 2>&1 || true
  else umount "$ISODIR" 2>/dev/null || true; umount "$USB" 2>/dev/null || true; fi
  rmdir "$ISODIR" "$USB" "$WORK" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

if [ "$OS" = Darwin ]; then
  info=$(diskutil info "$DISK") || die "no such disk: $DISK"
  echo "$info" | grep -Eq 'Device Location: +External|Removable Media: +(Removable|Yes)' || die "$DISK is not an external or removable disk"
  echo "$info" | grep -q 'Whole: *Yes' || die "give the whole disk, such as /dev/disk4, not a part of it"
  hdiutil attach -nobrowse -readonly -mountpoint "$ISODIR" "$ISO" >/dev/null
else
  need parted "the package parted"; need mkfs.vfat "the package dosfstools"; need wipefs "the package util-linux"
  [ "$(lsblk -dno TYPE "$DISK")" != part ] || die "give the whole disk, not a part of it"
  if ! { [ "$(lsblk -dno RM "$DISK" | tr -d ' ')" = 1 ] || [ "$(lsblk -dno TRAN "$DISK" | tr -d ' ')" = usb ]; }; then
    # A loop device is only accepted by the script's own test.
    { [ "${XROGA_TEST:-}" = 1 ] && [ "$(lsblk -dno TYPE "$DISK")" = loop ]; } || die "$DISK is not a USB or removable disk"
  fi
  if lsblk -no MOUNTPOINTS "$DISK" 2>/dev/null | grep -Eqx '/|/boot|/boot/efi|/home|\[SWAP\]'; then die "$DISK holds this computer's own system"; fi
  mount -o loop,ro "$ISO" "$ISODIR"
fi

# Look before erasing: a file that is not a Windows installer must leave the stick as it was.
WIM=$(find "$ISODIR/sources" -maxdepth 1 -iname 'install.wim' -o -maxdepth 1 -iname 'install.esd' 2>/dev/null | head -1)
[ -n "$WIM" ] || die "this .iso has no sources/install.wim or install.esd: it is not a Windows installer"

echo "Erasing $DISK ..."
if [ "$OS" = Darwin ]; then
  diskutil eraseDisk MS-DOS XROGAUSB GPT "$DISK" >/dev/null
  USB=/Volumes/XROGAUSB
else
  for p in $(lsblk -lnpo NAME "$DISK" | tail -n +2); do umount "$p" 2>/dev/null || true; done
  wipefs -a "$DISK" >/dev/null
  parted -s "$DISK" mklabel gpt mkpart XROGAUSB fat32 1MiB 100% set 1 msftdata on
  command -v partprobe >/dev/null 2>&1 && partprobe "$DISK"
  sleep 2
  PART=$(lsblk -lnpo NAME "$DISK" | sed -n 2p)
  [ -n "$PART" ] || die "the new partition did not appear; unplug the stick, plug it in again and retry"
  mkfs.vfat -F32 -n XROGAUSB "$PART" >/dev/null
  mount "$PART" "$USB"
fi

size=$(wc -c < "$WIM" | tr -d ' ')
name=$(basename "$WIM")
echo "Copying Windows ..."
if [ "$size" -ge "$SPLIT_FROM" ]; then
  case $name in *[Ee][Ss][Dd]) die "this .iso has an install.esd too large for the stick; use an .iso with install.wim";; esac
  (cd "$ISODIR" && find . -type d -exec mkdir -p "$USB/{}" \;)
  (cd "$ISODIR" && find . -type f ! -iname 'install.wim' -exec cp {} "$USB/{}" \;)
  wimlib-imagex split "$WIM" "$USB/sources/install.swm" "$PART_MB" >/dev/null
else
  cp -R "$ISODIR/." "$USB/"
fi

echo "Checking what was written ..."
sync
(cd "$ISODIR" && find . -type f ! -iname "$name") | while IFS= read -r f; do
  cmp -s "$ISODIR/$f" "$USB/$f" || { echo "DIFFERENT: $f" >&2; exit 1; }
done
if [ "$size" -ge "$SPLIT_FROM" ]; then wimlib-imagex verify "$USB/sources/install.swm" --ref="$USB/sources/install*.swm" >/dev/null
else cmp -s "$WIM" "$USB/sources/$name" || die "the Windows file did not copy correctly"; fi

# The rescue scripts, when there is internet: saving files from a broken computer and repairing it.
for f in save-my-files.cmd fix-windows.cmd windows-image.cmd; do
  curl -fsSL "https://xroga.com/connect/$f" -o "$USB/$f" 2>/dev/null || true
done

sync
if [ "$OS" = Darwin ]; then diskutil eject "$DISK" >/dev/null; else umount "$USB"; fi
echo "BOOTABLE: $DISK holds the Windows installer (UEFI)."
echo "DONE: put it in the other computer and pick it in the boot menu (often F12, F9 or Esc)."
