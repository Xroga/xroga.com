@echo off
rem Xroga: copies people's files off a computer whose Windows no longer starts, before it is reinstalled.
rem Start the computer from this USB, press Shift+F10 on the first Setup screen, then type this file's name,
rem for example D:\save-my-files.cmd . Files go to this USB, or to the drive given: D:\save-my-files.cmd E:
setlocal
set "TO=%~1"
if "%TO%"=="" set "TO=%~d0"
if not defined LETTERS set "LETTERS=C D E F G H I J K L M N O P Q R S T U V W Y Z"
set "FOUND="
set "FAILED="
for %%d in (%LETTERS%) do if /i not "%%d:"=="%TO:~0,2%" if exist "%%d:\Users\" for /d %%u in ("%%d:\Users\*") do call :save "%%u" "%%~nxu"
if not defined FOUND (
  echo No personal files were found on any drive. A disk locked by BitLocker shows none: unlock it first with
  echo    manage-bde -unlock C: -RecoveryPassword YOUR-48-DIGIT-KEY
  echo The key is at aka.ms/myrecoverykey for a Microsoft account.
  exit /b 1
)
if defined FAILED (
  echo SOME FILES WERE NOT COPIED. The target may be full. Run it again with a larger drive: %~nx0 E:
  exit /b 2
)
echo DONE: the files are in %TO%\Saved-Files . Check them before installing Windows.
exit /b 0

:save
for %%s in ("Default" "Default User" "All Users") do if /i "%~2"=="%%~s" goto :eof
for %%f in (Desktop Documents Pictures Downloads Videos Music OneDrive) do if exist "%~1\%%f\" call :copy "%~1\%%f" "%TO%\Saved-Files\%~2\%%f"
goto :eof

:copy
set "FOUND=1"
echo Copying %~1
robocopy "%~1" "%~2" /E /XJ /XA:O /R:1 /W:1 /MAX:4294967295 /NP /NDL /NFL /NJH /NJS
if errorlevel 8 set "FAILED=1"
goto :eof
