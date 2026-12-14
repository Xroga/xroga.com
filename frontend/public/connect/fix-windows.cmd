@echo off
rem Xroga: repairs a Windows that no longer starts, without reinstalling and without deleting files.
rem Start the computer from this USB, press Shift+F10 on the first Setup screen, then type this file's name,
rem for example D:\fix-windows.cmd . "D:\fix-windows.cmd ids" only notes the computer's parts on the USB.
setlocal
set "HERE=%~dp0"
reg query HKLM\SYSTEM\CurrentControlSet\Enum\PCI > "%HERE%hardware-ids.txt" 2>nul
reg query HKLM\SYSTEM\CurrentControlSet\Enum\USB >> "%HERE%hardware-ids.txt" 2>nul
echo The computer's parts are noted in %HERE%hardware-ids.txt
if /i "%~1"=="ids" exit /b 0
set "WIN="
for %%d in (C D E F G H I J K L M N O P Q R S T U V W Y Z) do if not defined WIN if exist "%%d:\Windows\System32\config\SYSTEM" set "WIN=%%d:"
if not defined WIN (
  echo No Windows was found. If the disk is locked by BitLocker, unlock it first:
  echo    manage-bde -unlock C: -RecoveryPassword YOUR-48-DIGIT-KEY
  exit /b 1
)
echo Windows is on %WIN%
echo 1 of 4: checking the disk
chkdsk %WIN% /f /x
echo 2 of 4: undoing an update that stopped halfway
dism /image:%WIN%\ /cleanup-image /revertpendingactions
echo 3 of 4: repairing Windows files
sfc /scannow /offbootdir=%WIN%\ /offwindir=%WIN%\Windows
if exist "%HERE%drivers" (
  echo Adding the drivers in %HERE%drivers to that Windows
  dism /image:%WIN%\ /add-driver /driver:"%HERE%drivers" /recurse
)
echo 4 of 4: rebuilding the start files
bcdboot %WIN%\Windows
if errorlevel 1 (
  echo The start files could not be rebuilt. Use "Startup Repair" on the Repair your computer screen.
  exit /b 2
)
echo DONE: take the USB out and restart. If it still does not start, run save-my-files.cmd before reinstalling.
exit /b 0
