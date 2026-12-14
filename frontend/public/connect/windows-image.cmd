@echo off
rem Xroga: saves a whole Windows (programs, settings and files) into one image file, or puts it back.
rem Start from this USB, press Shift+F10 on the first Setup screen, then type this file's name:
rem    D:\windows-image.cmd save E:\my-pc.wim        (E: is an external drive with enough room)
rem    D:\windows-image.cmd restore E:\my-pc.wim     (writes it over the Windows on the computer)
setlocal
if "%~2"=="" (
  echo Type:  %~nx0 save E:\my-pc.wim   or   %~nx0 restore E:\my-pc.wim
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
echo The first word is save or restore.
exit /b 1
