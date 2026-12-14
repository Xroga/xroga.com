# What each listed capability is in Xroga, 2026-12-14

States: **Yes** built; **Part** some of it; **No** not built, with the reason. "Untried" means never run on a real
stick or second computer.

## Windows USB and deployment

| Capability (from) | State |
|---|---|
| Download Windows from Microsoft, checksum (Rufus, OSD) | Yes, run for real |
| Make a bootable Windows stick (Rufus, WoeUSB, OSD) | Yes, untried |
| Home and Pro on one stick, licence picks (Setup behaviour) | Yes, untried |
| Storage, network, Intel Wi-Fi drivers on the stick (MDT, OSD, Foundry catalogue) | Yes, downloaded and unpacked; untried |
| Maker's driver pack by model (OSD, Foundry) | Yes |
| Updates, drivers, apps, settings after install (OSD, MDT, WinUtil) | Yes, check-only run |
| Linux and rescue images (Ventoy, WoeUSB) | Yes (raw write, read back), tested on a file; untried |
| Several images on one stick with a boot menu (Ventoy) | No: needs Ventoy's GPL boot loader shipped to the user |
| Windows stick made from a Mac or Linux computer (WoeUSB-ng) | No: the tool is Windows PowerShell |
| Copy files off a broken computer (deployment toolkits) | Yes, tested on a stand-in drive; untried in Setup |
| Custom WinPE with its own tools (WinPEBuilder, ArkDeploy, BitOSDT) | No: needs the Windows ADK installed |
| Offline updates inside the image (MDT) | No: updates install at first sign-in |

## Drivers, repair and hardware

| Capability | State |
|---|---|
| Find and install drivers by hardware id from Windows Update (OpenDriverUpdater) | Yes (PC Doctor) |
| Old driver cleanup (Driver Store Explorer) | Yes (PC Doctor) |
| Offline driver packs for every device (Snappy) | No: tens of gigabytes, GPL |
| Disk health (smartmontools) | Part: Windows' own health and error counters, not full SMART tables |
| Temperatures, fans, clocks (LibreHardwareMonitor) | No: needs a kernel driver |
| Patches, software, services, event logs, inventory (Tactical RMM, OpenRMM, PowerShell, psutil) | Yes through commands and PC Doctor |
| Install and update programs (WinGet) | Yes |
| Reversible tuning and rollback (WinUtil, Sophia, Winhance) | Yes, a small chosen set; the rest of their tweaks are not included |

## USB devices

| Capability | State |
|---|---|
| Know what is plugged in: ids, class (libusb, USB monitors) | Yes through Windows' device list |
| Wait for a drive to be plugged in or pulled out | Yes (Windows), untried with a stick |
| Phone files over MTP | Part: playbook, untried |
| Attach a USB device to WSL (usbipd-win) | Part: through commands, needs usbipd installed |
| Raw protocol access to a device (libusb) | No: each device needs its own driver |

## Controlling a computer

| Capability | State |
|---|---|
| Screenshot, mouse, keys, UI Automation, OCR, stop (win-computer-use, Windows-Use, pywinauto) | Yes |
| Image matching | No: the model looks at the screenshot itself |
| Clipboard, files between own computers (RustDesk) | Yes (`clipboard`, `transfer`, `share`) |
| Live remote desktop and terminal to a second computer (RustDesk, MeshCentral, RMM agents) | No: needs a relay and a second trust boundary, see RFC-TWO-COMPUTERS.md. The USB install needs none of it |
