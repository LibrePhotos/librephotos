#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif
#ifndef DistDir
  #error Pass /DDistDir=<the librephotos folder of the build>
#endif
#ifndef TextsFile
  #error Pass /DTextsFile=<the texts build_installer.py writes>
#endif
#ifndef OutputDir
  #define OutputDir "."
#endif
#ifndef OutputName
  #define OutputName "LibrePhotos-Setup-" + AppVersion
#endif
#ifndef Compression
  #define Compression "lzma2/max"
#endif
#define AppId "26C84F48-38D6-462C-8222-E61176B1CF84"
#define AppIdSetup "{{" + AppId + "}"
#define UninstallKey "Software\Microsoft\Windows\CurrentVersion\Uninstall\{" + AppId + "}_is1"
#define RunKey "Software\Microsoft\Windows\CurrentVersion\Run"
#define ApprovedKey "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run"
#define ClosingMutex "LibrePhotosClosing"
#define ProgramExe "{app}\librephotos\librephotos.exe"

[Setup]
AppId={#AppIdSetup}
AppName=LibrePhotos
AppVersion={#AppVersion}
AppVerName=LibrePhotos {#AppVersion}
AppPublisher=LibrePhotos
AppPublisherURL=https://docs.librephotos.com/
AppSupportURL=https://github.com/LibrePhotos/librephotos/issues
AppUpdatesURL=https://github.com/LibrePhotos/librephotos/releases
AppCopyright=LibrePhotos contributors
VersionInfoVersion={#AppVersion}
VersionInfoProductName=LibrePhotos
VersionInfoDescription=LibrePhotos Setup
PrivilegesRequired=lowest
DefaultDirName={userpf}\LibrePhotos
DisableDirPage=yes
UsePreviousAppDir=yes
UsePreviousTasks=no
UsePreviousLanguage=no
ShowLanguageDialog=no
DefaultGroupName=LibrePhotos
DisableProgramGroupPage=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
WizardStyle=modern
SetupIconFile=librephotos.ico
UninstallDisplayIcon={#ProgramExe}
UninstallDisplayName=LibrePhotos
OutputDir={#OutputDir}
OutputBaseFilename={#OutputName}
Compression={#Compression}
SolidCompression=yes
LZMAUseSeparateProcess=yes
LZMANumBlockThreads=4
CloseApplications=no
RestartApplications=no
SetupLogging=yes
#ifdef SignToolName
SignTool={#SignToolName}
SignedUninstaller=yes
#endif

#include TextsFile

[Tasks]
Name: "desktopicon"; Description: "{cm:task_desktop_icon}"
Name: "autostart"; Description: "{cm:task_start_with_computer}"; Flags: unchecked

[Files]
Source: "{#DistDir}\*"; DestDir: "{app}\librephotos"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\LibrePhotos"; Filename: "{#ProgramExe}"; Parameters: "{code:LaunchParameters}"; WorkingDir: "{app}"; Comment: "{cm:about}"
Name: "{autodesktop}\LibrePhotos"; Filename: "{#ProgramExe}"; Parameters: "{code:LaunchParameters}"; WorkingDir: "{app}"; Comment: "{cm:about}"; Check: WantsDesktopIcon

[Registry]
Root: HKCU; Subkey: "{#RunKey}"; ValueType: string; ValueName: "LibrePhotos"; ValueData: """{#ProgramExe}"" {code:AutostartParameters}"; Check: WantsAutostart
Root: HKCU; Subkey: "{#ApprovedKey}"; ValueType: none; ValueName: "LibrePhotos"; Flags: deletevalue dontcreatekey; Check: ChoseAutostart
Root: HKCU; Subkey: "{#RunKey}"; ValueType: none; ValueName: "LibrePhotos"; Flags: deletevalue; Check: not WantsAutostart

[Run]
Filename: "{#ProgramExe}"; Parameters: "{code:LaunchParameters}"; WorkingDir: "{app}"; Description: "{cm:open_now}"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
Type: filesandordirs; Name: "{app}\librephotos"
Type: filesandordirs; Name: "{app}\librephotos-*"

[Code]
var
  DataDirValue: String;
  PhotosValue: String;
  WhereRead: Boolean;
  Upgrade: Boolean;
  HadDesktopIcon: Boolean;
  HadAutostart: Boolean;
  SwitchedOff: Boolean;
  OfferedAutostart: Boolean;
  ClosingPage: TOutputMarqueeProgressWizardPage;

function InitializeSetup: Boolean;
var
  Approval: AnsiString;
begin
  Upgrade := RegKeyExists(HKCU, '{#UninstallKey}');
  HadDesktopIcon := FileExists(ExpandConstant('{autodesktop}\LibrePhotos.lnk'));
  HadAutostart := RegValueExists(HKCU, '{#RunKey}', 'LibrePhotos');
  SwitchedOff := RegQueryBinaryValue(HKCU, '{#ApprovedKey}', 'LibrePhotos', Approval) and (Length(Approval) > 0) and (Ord(Approval[1]) mod 2 = 1);
  Result := True;
end;

procedure InitializeWizard;
begin
  ClosingPage := CreateOutputMarqueeProgressPage(CustomMessage('closing_title'), CustomMessage('closing_text'));
end;

function TasksGiven: Boolean;
begin
  Result := (ExpandConstant('{param:TASKS|?}') <> '?') or (ExpandConstant('{param:MERGETASKS|?}') <> '?');
end;

function WantsDesktopIcon: Boolean;
begin
  if Upgrade and not TasksGiven then
    Result := HadDesktopIcon
  else
    Result := WizardIsTaskSelected('desktopicon');
end;

function WantsAutostart: Boolean;
begin
  if (Upgrade or WizardSilent) and not TasksGiven then
    Result := HadAutostart
  else
    Result := WizardIsTaskSelected('autostart');
end;

function ChoseAutostart: Boolean;
begin
  Result := WantsAutostart and (TasksGiven or not (Upgrade or WizardSilent));
end;

function ShouldSkipPage(PageID: Integer): Boolean;
begin
  Result := ((PageID = wpSelectTasks) and Upgrade) or ((PageID = wpReady) and not Upgrade);
end;

function UpdateReadyMemo(Space, NewLine, MemoUserInfoInfo, MemoDirInfo, MemoTypeInfo, MemoComponentsInfo, MemoGroupInfo, MemoTasksInfo: String): String;
begin
  Result := '';
end;

procedure CurPageChanged(CurPageID: Integer);
begin
  if CurPageID = wpSelectTasks then
  begin
    WizardForm.NextButton.Caption := SetupMessage(msgButtonInstall);
    if HadAutostart and not SwitchedOff and not OfferedAutostart and not TasksGiven then
      WizardSelectTasks('autostart');
    OfferedAutostart := True;
  end;
  if CurPageID = wpFinished then
  begin
    if FileExists(ExpandConstant('{autodesktop}\LibrePhotos.lnk')) then
      WizardForm.FinishedLabel.Caption := CustomMessage('done_desktop_icon')
    else
      WizardForm.FinishedLabel.Caption := CustomMessage('done_start_menu');
    WizardForm.FinishedLabel.AdjustHeight;
    WizardForm.RunList.Top := WizardForm.FinishedLabel.Top + WizardForm.FinishedLabel.Height + ScaleY(12);
  end;
end;

function HasSwitch(const Name: String): Boolean;
var
  I: Integer;
begin
  Result := False;
  for I := 1 to ParamCount do
    if CompareText(ParamStr(I), Name) = 0 then
      Result := True;
end;

procedure ReadWhere;
begin
  if WhereRead then
    exit;
  DataDirValue := ExpandConstant('{param:DATADIR}');
  if DataDirValue = '' then
    DataDirValue := GetPreviousData('DataDir', '');
  PhotosValue := ExpandConstant('{param:PHOTOS}');
  if PhotosValue = '' then
    PhotosValue := GetPreviousData('Photos', '');
  WhereRead := True;
end;

function Quoted(const Value: String): String;
var
  Inner: String;
begin
  Inner := Value;
  if (Length(Inner) > 0) and (Inner[Length(Inner)] = '\') then
    Inner := Inner + '\';
  Result := '"' + Inner + '"';
end;

function WhereParameters: String;
begin
  ReadWhere;
  Result := '';
  if DataDirValue <> '' then
    Result := Result + ' --data-dir ' + Quoted(DataDirValue);
  if PhotosValue <> '' then
    Result := Result + ' --photos ' + Quoted(PhotosValue);
  Result := Trim(Result);
end;

function LaunchParameters(Param: String): String;
begin
  Result := WhereParameters;
end;

function AutostartParameters(Param: String): String;
begin
  Result := Trim(WhereParameters + ' run --no-browser');
end;

procedure RegisterPreviousData(PreviousDataKey: Integer);
begin
  ReadWhere;
  SetPreviousData(PreviousDataKey, 'DataDir', DataDirValue);
  SetPreviousData(PreviousDataKey, 'Photos', PhotosValue);
end;

function LibrePhotosRunningIn(const Folder: String): Boolean;
var
  Locator, Service, Found, Process: Variant;
  I, Pid: Integer;
  Path, Prefix: String;
begin
  Result := False;
  Prefix := Lowercase(AddBackslash(Folder));
  try
    Locator := CreateOleObject('WbemScripting.SWbemLocator');
    Service := Locator.ConnectServer('.', 'root\CIMV2');
    Found := Service.ExecQuery('SELECT ProcessId, ExecutablePath FROM Win32_Process WHERE ' +
      'Name = ''librephotos.exe'' OR Name = ''librephotos-jobs.exe'' OR Name = ''librephotos-worker.exe'' OR Name = ''librephotos-thumbnails.exe'' OR ' +
      'Name = ''librephotos-metadata.exe'' OR Name = ''librephotos-faces.exe'' OR Name = ''librephotos-similarity.exe'' OR Name = ''librephotos-captions.exe'' OR ' +
      'Name = ''librephotos-tags.exe'' OR Name = ''librephotos-ocr.exe'' OR Name = ''librephotos-nature.exe''');
    for I := 0 to Found.Count - 1 do
    begin
      Process := Found.ItemIndex(I);
      Path := '';
      if not VarIsNull(Process.ExecutablePath) then
        Path := Process.ExecutablePath;
      Path := Lowercase(Path);
      Pid := Process.ProcessId;
      if (Folder = '') or (Pos(Prefix, Path) = 1) then
      begin
        Log('LibrePhotos runs: process ' + IntToStr(Pid) + ' ' + Path);
        Result := True;
      end;
    end;
  except
    Log('Could not list the running processes: ' + GetExceptionMessage);
    Result := False;
  end;
end;

procedure WaitASecond;
var
  I: Integer;
begin
  for I := 1 to 10 do
  begin
    if not IsUninstaller then
      ClosingPage.Animate;
    Sleep(100);
  end;
end;

function StaysOpenIn(const Folder: String): Boolean;
var
  Seconds: Integer;
begin
  Seconds := 0;
  Result := LibrePhotosRunningIn(Folder);
  if not Result or not CheckForMutexes('{#ClosingMutex}') then
    exit;
  Log('LibrePhotos is closing');
  if not IsUninstaller then
    ClosingPage.Show;
  try
    while Result and (Seconds < 60) do
    begin
      WaitASecond;
      Seconds := Seconds + 1;
      Result := LibrePhotosRunningIn(Folder);
    end;
  finally
    if not IsUninstaller then
      ClosingPage.Hide;
  end;
end;

function IsRelease(const Folder: String): Boolean;
begin
  Result := FileExists(AddBackslash(Folder) + 'librephotos.exe') and FileExists(AddBackslash(Folder) + 'build_info.json');
end;

function KeepPreviousRelease: String;
var
  ProgramDir, Rollback: String;
begin
  Result := '';
  ProgramDir := ExpandConstant('{app}\librephotos');
  Rollback := ExpandConstant('{app}\librephotos-old');
  if not DirExists(ProgramDir) then
    exit;
  if DirExists(Rollback) then
  begin
    if IsRelease(Rollback) then
      DelTree(Rollback, True, True, True)
    else
      RenameFile(Rollback, Rollback + '.superseded-' + GetDateTimeString('yyyymmddhhnnss', #0, #0));
  end;
  if DirExists(Rollback) or not RenameFile(ProgramDir, Rollback) then
    Result := FmtMessage(CustomMessage('keep_failed'), [ProgramDir]);
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  Result := '';
  if (not HasSwitch('/SKIPRUNNINGCHECK')) and StaysOpenIn('') then
    Result := CustomMessage('still_open')
  else
    Result := KeepPreviousRelease;
end;

var
  CustomDataDir: String;

function InitializeUninstall: Boolean;
begin
  Result := True;
  if not RegQueryStringValue(HKCU, '{#UninstallKey}', 'Inno Setup CodeFile: DataDir', CustomDataDir) then
    CustomDataDir := '';
  if StaysOpenIn(ExpandConstant('{app}')) then
  begin
    SuppressibleMsgBox(CustomMessage('still_open_uninstall'), mbError, MB_OK, IDOK);
    Result := False;
  end;
end;

procedure RemoveAutostart;
var
  Command: String;
begin
  if not RegQueryStringValue(HKCU, '{#RunKey}', 'LibrePhotos', Command) then
    exit;
  if Pos('"' + Lowercase(AddBackslash(ExpandConstant('{app}'))), Lowercase(Command)) <> 1 then
    exit;
  RegDeleteValue(HKCU, '{#RunKey}', 'LibrePhotos');
  RegDeleteValue(HKCU, '{#ApprovedKey}', 'LibrePhotos');
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  DataDir: String;
begin
  if CurUninstallStep = usUninstall then
    RemoveAutostart;
  if (CurUninstallStep <> usPostUninstall) or UninstallSilent or (CustomDataDir <> '') then
    exit;
  DataDir := ExpandConstant('{localappdata}\LibrePhotos');
  if not DirExists(DataDir) then
    exit;
  if MsgBox(FmtMessage(CustomMessage('delete_data'), [DataDir]), mbConfirmation, MB_YESNO or MB_DEFBUTTON2) = IDYES then
    DelTree(DataDir, True, True, True);
end;
