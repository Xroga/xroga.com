# Computer agent: the 30 repositories, what they do, and what Xroga has, 2026-12-14

**How far this goes.** Each repository was cloned (except Snappy Driver Installer Origin: the given address is an
organisation and its source was not found there), its licence file read, and its modules and public commands listed by
script, with key parts read. This is **not** a line-by-line reading, and no repository code was run or copied. So the
columns below are an inventory, not a proof that nothing else is inside.

**How Xroga gets a capability.** One agent, no per-repo tools:
- **Script**: built into a Xroga script (`winusb.ps1`, `pcdoctor.ps1`, `remote.ps1`, `fix-windows.cmd`,
  `windows-image.cmd`, `save-my-files.cmd`, `after-install.ps1`) or the local helper's tools.
- **Model**: the model does it with the system's own commands or a program it installs; playbooks help. Never tested
  with the live model.
- **No**: not there, with the reason.

## Licences and reuse

| Repository | Licence | Use in Xroga |
|---|---|---|
| RustDesk | AGPL-3.0 | Run their release on the person's computer; copy nothing |
| MeshCentral | Apache-2.0 | May adapt with notices; nothing copied |
| Tactical RMM | Tactical RMM Licence 1.0 (own terms) | Ideas only; legal review before any reuse |
| OpenRMM | AGPL-3.0 | Ideas only |
| win-computer-use | MIT | May adapt with notice |
| pywinauto | BSD-3 | May use as a dependency |
| WinGet CLI, PowerShell | MIT | Use the installed programs |
| usbipd-win | GPL-3.0 | Install their release; copy nothing |
| libusb, pyudev | LGPL-2.1 | Only as separate libraries; not used |
| USB-Inspector, USB-device-monitor | MIT | Same facts come from Windows; nothing needed |
| psutil | BSD-3 | May use; not needed on Windows |
| OSD (OSDCloud), RecastOSDCloud | GPL-3.0 | Ideas only; written again from Microsoft documentation |
| Foundry OSD | MIT | Its published driver catalogue is read at run time |
| WinPEBuilder | **no licence file** | Ideas only |
| ArkDeploy Toolkit | MIT | Nothing to reuse: documentation and images |
| MDT Zero-Touch | MIT for the repo | Ideas only; it contains activation scripts Xroga will not use |
| Ventoy | GPL-3.0 | Fetch their release on the person's computer |
| Rufus, WoeUSB-ng | GPL-3.0 | Ideas only; written again |
| OpenDriverUpdater | MIT | May adapt with notice |
| Driver Store Explorer | GPL-2.0 | Ideas only; `pnputil` does the same |
| LibreHardwareMonitor | MPL-2.0 | Its release is downloaded and loaded as a library |
| smartmontools | GPL-2.0 | Install their release |
| OpenHardwareMonitor (HardwareMonitor fork) | **non-commercial only** (stated in its README) unless the author permits in writing | Not used, and must not be bundled |
| Windows Diagnostic Suite | MIT | May adapt with notice |

Patents, trademarks and any distribution of GPL or AGPL programs need a lawyer's view; this table is not one.

## Capabilities

| Repository | What it can do (from its modules) | In Xroga |
|---|---|---|
| RustDesk | screen, keyboard, mouse, audio, clipboard, file transfer, LAN discovery, two-factor login, relay server | Script: on the same network, any tool with `on` works on the other computer, screen included. Over the internet: RustDesk. Own relay: No |
| MeshCentral | agent, terminal, desktop relay, file transfer, device inventory, groups, mail/SMS alerts, Intel AMT, Wi-Fi scan | Script: shell, files, inventory, wake on a second computer (`remote.ps1`). AMT, SMS, own server: No |
| Tactical RMM | agents, checks, alerts, scheduled tasks, scripts, software, Windows update policy | Script: audit, updates, local watch. Several computers: Model, one step per computer with `on` |
| OpenRMM | Go agent, server, AI and MCP tools, patches, scheduler, remote desktop, approvals | Already Xroga's own shape (helper, approvals, log). Fleet server: No |
| win-computer-use | screenshot, mouse, keyboard, UI tree, OCR words, image matching, record/replay, emergency stop | Script: see, ocr, mouse, window, record, stop. `findimage.ps1` finds a picture on screen |
| pywinauto | Win32 and UI Automation control trees, menus, dialogs, taskbar, waits | Script: screen, click, type, table, window. Deep per-control patterns: Part |
| WinGet | search, show, install, upgrade, uninstall, repair, pin, export/import, hash, configure (DSC), fonts | Model |
| PowerShell | processes, services, registry, events, tasks, network, CIM, remoting, security | Model, through `run`; `processes`, `registry` tools |
| usbipd-win | list, bind, attach, detach USB over IP, into WSL | Model (install and run it) |
| libusb | enumerate, descriptors, claim interfaces, bulk/interrupt/control transfers, hotplug | Script: ids and driver (`winusb.ps1 -Mode Devices`). Raw transfers: only by code the model writes with a suitable driver |
| USB-Inspector, USB-device-monitor | list devices with ids, watch plug and unplug | Script: `-Mode Devices`, helper `wait {usb:true}` |
| pyudev | Linux device tree and hotplug events | Model (`udevadm`, `lsblk`) |
| psutil | CPU, memory, disks, network, sensors, processes | Script: Audit, Slow, `processes`; Model elsewhere |
| OSD / OSDCloud | 200 commands: ISO and USB, WinPE, Dell/HP/Lenovo/Surface catalogues, BIOS updates, Win11 readiness, setup-complete steps, Autopilot | Script: stick, driver packs, post-install, `-Mode Ready`. BIOS and Autopilot: Model, `firmware-updates` and `many-computers` playbooks |
| Foundry OSD | WinPE, deployment app, drivers, post-install, Autopilot | Script: driver packs from its catalogue. Its own deployment app: No |
| RecastOSDCloud | WinPE startup, Wi-Fi, device info, boot menu, deploy | Script: Intel Wi-Fi drivers on the stick. Network boot: Model, `many-computers` playbook |
| WinPEBuilder | build WinPE with drivers, scripts, packages | Model: `windows-images` playbook (needs Microsoft's ADK) |
| ArkDeploy | guide to capture and apply a WIM | Script: `windows-image.cmd save/restore` |
| MDT Zero-Touch | OEM driver export/inject, recovery partition, first-run scripts, disk selection | Script: driver export and inject, after-install. PXE, domain-wide: No |
| Ventoy | multi-image boot (ISO, WIM, IMG, VHD), UEFI and BIOS, Secure Boot, persistence, plugins | Script: `-Mode Multi`. Plugins and persistence: Model, by editing its files |
| Rufus | format, partition schemes, write images, Windows setup options, bad-block test, checksums, To Go | Script: Write, Image, TestDrive, Backup, ToGo, Restore with FAT32/exFAT/NTFS, Eject |
| WoeUSB-ng | Windows stick from Linux | Script: `winusb.sh` (Mac and Linux) |
| OpenDriverUpdater | hardware ids, candidates, signature and hash checks, pnputil install | Script: FindDriver, GetDriver, InstallInf, HardwareDrivers |
| Snappy (SDIO) | offline driver packs and index | Script: `-Mode HardwareDrivers` from Microsoft's catalogue. A full offline index: No |
| Driver Store Explorer | list, export, delete, force delete packages | Script: OldDrivers, RemoveOld; Model: `pnputil` |
| LibreHardwareMonitor, OpenHardwareMonitor | CPU, GPU, board, fan, memory, storage, battery, PSU, network sensors | Script: `-Mode Sensors` (administrator and often PawnIO for processor and fans) |
| smartmontools | SMART, NVMe logs, self-tests | Script: NVMe health log read by Xroga itself, Windows counters; Model: `smartctl` |
| Windows Diagnostic Suite | crash, boot, disk, driver, events, latency, memory, registry, security, services, startup checks, PDF report | Script: Audit, Slow, Threats. PDF report: Model |

## Combinations in use

- Device in, identified, driven: `wait {usb}` + `-Mode Devices` + PC Doctor driver steps.
- Broken second computer: `-Mode Write` + driver packs + `save-my-files.cmd` + `fix-windows.cmd` + `windows-image.cmd` + after-install.
- Second computer that runs: `remote.ps1` for commands and files, RustDesk for its screen.
- Slow or hot computer: Audit + Sensors + Slow + Watch.

## Checked, and not checked

Run on the founder's computer without changing it: Devices, Eject refusal on the system drive, Ready, Sensors,
`windows-image.cmd` refusals. Earlier: Microsoft download, driver downloads, Ventoy download, stand-in drive tests.

Never run: writing a real stick, formatting, a real Windows install, image save or restore, a second computer, RustDesk
set-up, the Mac and Linux stick steps, any of this driven by the live model.

## Still not built

No own relay: the founder chose free tools, so computers on different networks use Tailscale (`on` over its address,
not yet tried) or RustDesk. The fleet dashboard is a
page written from one computer, not an always-on server. The network-boot server (`netboot.ps1`, UEFI only) has been
tested for its offer and file transfer on one computer; no real computer has been booted from it and its start menu
(`-Mode Prepare`) has not been run. Drivers for offline computers are collected per model and part id, not every driver
that exists.

## Checked against outside research, 2026-12-14

Confirmed: OpenHardwareMonitor's fork bars commercial use; MDT Zero-Touch carries a remote-access password in its
scripts (nothing of it is used). Not borne out: usbipd-win is GPL-3.0-only (its source header), not Apache-2.0; the
ArkDeploy repository holds only documentation and images, so the scripts and features described for it were not there
to check. Not inspected by anyone here: the separate MeshAgent, Tactical RMM agent, web and community-script
repositories, and Snappy's source on SourceForge.

## Added after the outside research (2026-12-14)

- Whole-disk images: `windows-image.cmd disks | save-disk | restore-disk` with `.ffu` files (ArkDeploy's and MDT's
  idea, Microsoft's DISM). Tried with stand-in diskpart and dism only; no real disk was captured or written.
- Waiting for any device by name, or for whatever is plugged in next (`wait {device}` in `windows.ps1`), the event
  side of USB-Inspector and USB-device-monitor. Its logic was run on this computer.

Written as Xroga's own, not copied: `winusb.sh` (what WoeUSB-ng does) and the NVMe health reader in `pcdoctor.ps1`
(what smartmontools does for NVMe drives). The stick script was run in Ubuntu on a virtual disk: normal and split
Windows file, refusal of a non-Windows image and of the system disk. Never run on a Mac or a real stick. The health
reader was run on the founder's NVMe drive without administrator rights. SATA drives still need administrator tools.
