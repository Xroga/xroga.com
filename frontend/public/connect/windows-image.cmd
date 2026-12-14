@echo off
rem Xroga: saves a whole Windows (programs, settings and files) into one image file, or puts it back.
rem Start from this USB, press Shift+F10 on the first Setup screen, then type this file's name:
rem    D:\windows-image.cmd save E:\my-pc.wim        (E: is an external drive with enough room)
rem    D:\windows-image.cmd restore E:\my-pc.wim     (writes it over the Windows on the computer)
rem    D:\windows-image.cmd disks                           (which disk number is which)
rem    D:\windows-image.cmd save-disk 0 E:\my-disk.ffu      (every partition of disk 0, start-up files included)
rem    D:\windows-image.cmd restore-disk 0 E:\my-disk.ffu   (writes it over ALL of disk 0)
setlocal
if /i "%~1"=="disks" goto disks
if /i "%~1"=="save-disk" goto wholedisk
if /i "%~1"=="restore-disk" goto wholedisk
if "%~2"=="" (
  echo Type:  %~nx0 save E:\my-pc.wim   or   %~nx0 restore E:\my-pc.wim
  echo        %~nx0 disks   then   %~nx0 save-disk 0 E:\my-disk.ffu   or   %~nx0 restore-disk 0 E:\my-disk.ffu
  exit /b 1
)
set "WIN="
for %%d in (C D E F G H I J K L M N O P Q R S T U V W Y Z) do if not defined WIN if exist "%%d:\Windows\System32\config\SYSTEM" set "WIN=%%d:"
if not defined WIN (
  echo No Windows was found. If the disk is locked by BitLocker, unlock it first:
  echo    manage-bde -unlock C: -RecoveryPassword YOUR-48-DIGIT-KEY
  exit /b 1
)
if /i "%~d2"=="%WIN%" (
  echo The image must be on a different drive from Windows.
  exit /b 1
)
if /i "%~1"=="save" (
  if exist "%~2" (
    echo That file already exists.
    exit /b 1
  )
  dism /capture-image /imagefile:"%~2" /capturedir:%WIN%\ /name:"Saved by Xroga" /compress:fast /checkintegrity /verify
  if errorlevel 1 exit /b 2
  echo DONE: %WIN% is saved in %~2
  exit /b 0
)
if /i "%~1"=="restore" (
  if not exist "%~2" (
    echo No such image: %~2
    exit /b 1
  )
  echo This replaces EVERYTHING on %WIN% with the saved image. Files added since then are lost.
  choice /c YN /m "Continue"
  if errorlevel 2 exit /b 1
  dism /get-imageinfo /imagefile:"%~2" /index:1 >nul || (echo The image file is damaged. Nothing was changed. & exit /b 2)
  format %WIN% /fs:ntfs /q /y
  dism /apply-image /imagefile:"%~2" /index:1 /applydir:%WIN%\ /checkintegrity /verify
  if errorlevel 1 exit /b 2
  bcdboot %WIN%\Windows
  if errorlevel 1 exit /b 2
  echo DONE: take the USB out and restart.
  exit /b 0
)
echo The first word is save, restore, disks, save-disk or restore-disk.
exit /b 1

:disks
(echo list disk& echo list volume) > "%TEMP%\xroga-disks.txt"
diskpart /s "%TEMP%\xroga-disks.txt"
exit /b 0

:wholedisk
if "%~3"=="" (
  echo Type:  %~nx0 %~1 0 E:\my-disk.ffu     ^(the number comes from: %~nx0 disks^)
  exit /b 1
)
set "N=%~2"
for /f "delims=0123456789" %%x in ("%N%") do (
  echo The disk is a number, such as 0. See: %~nx0 disks
  exit /b 1
)
set "DRIVE=%~d3"
if "%DRIVE%"=="" (
  echo Give the file with its drive letter, such as E:\my-disk.ffu
  exit /b 1
)
rem The image must not live on the disk being copied or written over.
(echo select volume %DRIVE:~0,1%& echo detail volume) > "%TEMP%\xroga-volume.txt"
diskpart /s "%TEMP%\xroga-volume.txt" > "%TEMP%\xroga-volume.out"
findstr /r /c:"Disk [0-9]" "%TEMP%\xroga-volume.out" >nul || (
  echo Could not tell which disk %DRIVE% is on. Nothing was changed.
  exit /b 1
)
findstr /r /c:"Disk %N% " "%TEMP%\xroga-volume.out" >nul && (
  echo %DRIVE% is on disk %N%. The image must be on a different disk.
  exit /b 1
)
if /i "%~1"=="save-disk" (
  if exist "%~3" (
    echo That file already exists.
    exit /b 1
  )
  dism /capture-ffu /imagefile:"%~3" /capturedrive:\\.\PhysicalDrive%N% /name:"Saved by Xroga"
  if errorlevel 1 exit /b 2
  echo DONE: disk %N% is saved in %~3
  exit /b 0
)
if not exist "%~3" (
  echo No such image: %~3
  exit /b 1
)
dism /get-imageinfo /imagefile:"%~3" >nul || (echo The image file is damaged. Nothing was changed. & exit /b 2)
(echo list disk) > "%TEMP%\xroga-disks.txt"
diskpart /s "%TEMP%\xroga-disks.txt"
echo This replaces EVERY partition and file on disk %N% with the saved disk.
choice /c YN /m "Continue"
if errorlevel 2 exit /b 1
dism /apply-ffu /imagefile:"%~3" /applydrive:\\.\PhysicalDrive%N%
if errorlevel 1 exit /b 2
echo DONE: take the USB out and restart.
exit /b 0
