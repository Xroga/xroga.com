# USB, Windows deployment and driver repos, 2026-12-14

"Code" means the relevant source files were read. "Listed" means only file names or a search were looked at.
No repo was read line by line in full. GPL code was used for ideas only.

| Repo | Licence | Read | Taken into Xroga | Not taken |
|---|---|---|---|---|
| RecastSoftware/RecastOSDCloud, OSDeploy/OSD | GPL-3.0 | code (post-install, setup-complete steps), listed (rest) | idea: finish updates and drivers after install; carry the Wi-Fi network over | WinPE task sequences, BitLocker, Autopilot, team-server pieces |
| ChrisTitusTech/winutil | MIT | code (USB writer, answer file) | earlier USB fixes; confirms the first-sign-in script approach | debloat and registry tweaks (nobody asked for them) |
| foundry-osd/foundry | MIT | code (USB provisioning), listed (driver services) | driver pack catalogue (earlier) | three-partition WinPE stick, Autopilot |
| lostindark/DriverStoreExplorer | GPL-2.0 | code (old-driver rules) | nothing new: PC Doctor already removes superseded packages after exporting them | boot-critical flag |
| OpenDriverUpdater | MIT | code | nothing: its catalogue search returns a hard-coded sample file | |
| SteffMet/BitOSDT | none found | code (USB writer, answer file) | nothing: the Windows writer is a stub | |
| cmartineztech/WinPEBuilder | none found | code (start) | nothing | custom WinPE needs the Windows ADK |
| ArkDeployToolkit | MIT | listed: the repo holds documents only | nothing | |
| WoeUSB, WoeUSB-ng | GPL-3.0 | code (workarounds) | already covered (active partition, splitting large files) | Linux-side writing, Windows 7 boot |
| openrmm, amidaware/rmmagent | GPL / own terms | listed (function names) | nothing new | fleet console, remote desktop |
| pywinauto, winget-cli | BSD-3, MIT | read in earlier batches | see COMPUTER-AGENT-20261213.md | |
| Ventoy, rufus | GPL-3.0 | earlier (rufus answer file) | nothing new | Ventoy boot loader is not needed: the FAT32 stick boots with Secure Boot |
| rustdesk, MeshAgent | AGPL, Apache-2.0 | not read | nothing | controlling a second computer needs RFC-TWO-COMPUTERS |
| LibreHardwareMonitor, smartmontools, libusb, usbipd-win, psutil | mixed | not read | nothing; USB device classes and phone copying added from Windows' own APIs | sensor drivers need a kernel driver |

## Windows setup and tuning repos

| Repo | Licence | Read | Taken | Not taken |
|---|---|---|---|---|
| ChrisTitusTech/winutil | MIT | code (tweak definitions, presets) | reversible settings for PC Doctor `Tune` | removing Edge/OneDrive/AI, disabling services, telemetry blocking |
| farag2/Sophia-Script-for-Windows | MIT | listed (119 functions) | cross-check of setting names | the rest of its functions |
| memstechtips/Winhance | PolyForm Shield | licence only, ideas from the owner's description | named profiles, a record of changes | no code |

PC Doctor now has `Tune -Profile` (balanced, performance, gaming, developer, lowspec, battery; preview unless
`-Apply`), `TuneUndo`, and `Verify`, a short finished-or-not checklist. The USB can carry both to the new computer.

Cracks, activators and key bypasses are not included: they are software piracy.

## What the USB flow does now

1. Downloads Windows from Microsoft and checks it against Microsoft's checksum.
2. Fetches the maker's driver pack for the other computer's model.
3. Writes a bootable stick, after naming the drive and getting a yes to erase it.
4. After install: first sign-in script installs waiting updates and drivers, the asked-for apps, joins the carried
   Wi-Fi (only when asked), restarts as needed and lists what is still missing in `Xroga setup.txt` on the desktop.

## Proved on 2026-12-14

`winusb.ps1 -Mode Download` fetched the real Windows 11 en-us x64 file (4.4 GB, build 26100.4349) from Microsoft,
resumed twice after being stopped, and passed Microsoft's checksum. Its image list matches what `Write` expects:
setup media, two start-up images, `Windows 11 Home` and `Windows 11 Pro`.

## Not proved

- Write and the whole install on a real second computer: no USB stick was connected and this session had no
  administrator rights.
- The first sign-in script was run here in check-only mode: it found two waiting updates, checked app ids and
  listed one broken device. It has not installed anything.
- `Tune -Apply` was tested against a throwaway registry key, not real settings. No speed gain was measured.
- Copying from a phone: no phone was connected.

## Second pass, 2026-12-14 (source downloaded, code searched and read where it bears on Xroga)

Still not line by line: these are large projects. No code was copied.

| Repo | Looked at this time | Result |
|---|---|---|
| amidaware/rmmagent, tacticalrmm | update install, restart-needed, checks | nothing new: PC Doctor and after-install already do these |
| openrmm | patch management design, AI tool list, guardrail headings | idea held: record each update's result (after-install already does) |
| MeshAgent, MeshCentral, rustdesk | module lists, BitLocker volume reader, file-job interface | led to the BitLocker recovery-key notice; remote desktop needs the two-computer design |
| rufus | answer-file generator | confirmed BypassNRO; it can also switch off device encryption, which Xroga does not do |
| Ventoy | drive preparation and its diskpart fallback | diskpart fallback when a drive refuses to be erased |
| OSD | Wi-Fi during setup | led to adding the carried network before first sign-in |
| Windows-Use, win-computer-use | tool list, wait tool, safety and input lock | nothing new: blocking the user's mouse is not wanted |
| libusb, usbipd-win, smartmontools, LibreHardwareMonitor, OpenHardwareMonitor, psutil, pyudev, PowerShell | downloaded, file lists and READMEs | nothing taken: Windows' own APIs already cover what the USB and repair tasks need; sensor reading needs a kernel driver |

Not found: "USB-Inspector", "USB-device-monitor" and "Windows Diagnostic Suite" (no repository matches those names);
Snappy Driver Installer Origin is published outside GitHub and was not downloaded.

## Faults found and fixed in the second pass

- The drive held Windows Pro only, so a laptop licensed for Home would not activate. It now holds Home and Pro.
- A stick with no serial number could not be written.
- On battery the after-restart task would not run, and the laptop could sleep halfway.
- A missing Wi-Fi driver could leave setup stuck at the network screen; a carried network was added too late.
- A waiting step asked the model again every 25 seconds (about 35 calls in one real task on 13 December).
- Setup on many newer Intel laptops shows no disk without Intel's storage driver (seen in the MDT zero-touch repo). Every x64 drive now carries Dell's signed start-up driver pack (storage and network, 36 MB, checksum checked). Downloaded and unpacked here: 76 drivers including iaStorVD; not yet tried on a real laptop.
