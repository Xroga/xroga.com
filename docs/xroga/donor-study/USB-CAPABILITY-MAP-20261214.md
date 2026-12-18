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

## Added later the same day

| Capability (from) | State |
|---|---|
| Several images on one stick with a boot menu (Ventoy) | Yes: `-Mode Multi` fetches Ventoy's own release, checked. Download run; writing untried |
| Fake or failing stick test (Rufus) | Yes: `-Mode TestDrive`, tested on a fake stand-in |
| Whole stick to a file and back (Rufus) | Yes: `-Mode Backup`, untried on a real stick |
| Windows that runs from the drive (Rufus, Windows To Go) | Yes: `-Mode ToGo`, untried |
| Drivers for another computer by part id, for offline install (Snappy's job) | Yes: `-Mode HardwareDrivers`, run for real (Microsoft catalogue) |
| Repair a Windows that will not start | Yes: `fix-windows.cmd` on the stick, untried in Setup |
| Temperatures, fans, wear (LibreHardwareMonitor, smartmontools) | Yes: `-Mode Sensors`; processor and fans need administrator and often PawnIO |
| Scheduled checks and alerts (Tactical RMM) | Yes: `-Mode Watch`, a local notice; no email or SMS |
| Shell, files, wake on a second computer (MeshCentral, Tactical RMM) | Yes: `remote.ps1` over Windows' OpenSSH, untried with a second computer |
| See and click a second computer's screen | No: Quick Assist or Remote Desktop do it; building our own needs a relay |

These rows replace the "No" or "Part" given for the same capability further down.

## Surface read of every listed repository, 2026-12-14

30 repositories cloned, 11,548 source files. What was read: every command, function, module or setting name the code
defines, listed by script; full source only for the parts Xroga copies. Not every line of every file.

| Found in the code | In Xroga |
|---|---|
| Remote shell, files, services, processes, event log, registry, software, updates, power, wake (Tactical RMM, rmmagent, MeshCentral, MeshAgent) | This computer: commands. Second computer: `remote.ps1` over OpenSSH |
| Screen sharing, audio, chat, relay server, 2FA, accounts (RustDesk, MeshCentral, OpenRMM) | No: that is a remote-desktop product with its own server |
| App catalogue, app removal, DNS presets, tweaks, preferences (winutil, Sophia, Winhance) | Through commands and winget; a small reversible set in `-Mode Tune` |
| Maker catalogues, firmware, driver packs, pre-OOBE steps (OSD, Foundry, RecastOSDCloud) | Driver packs, catalogue drivers, after-install; firmware through Windows Update |
| Domain join, Autopilot, network deployment (Foundry, OSD) | No: company tenant features, not asked for |
| Skip privacy questions, same region, no automatic encryption (Rufus) | Added: `-SkipPrivacy -SameRegion -NoDiskEncryption` |
| Persistence, unattended and themed boot menu (Ventoy plugins) | No: the menu is written without plugins |
| Image matching, click record and replay (win-computer-use) | No: the model looks at the screen; repeat work is a script |
| SMART tests (smartmontools) | Through commands |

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
