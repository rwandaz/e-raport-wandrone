$ErrorActionPreference = "Stop"

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot = Split-Path -Parent $ScriptDir
$NodeExe = (Get-Command node.exe).Source

if (-not $NodeExe) {
  Write-Error "Node.js tidak ditemukan. Pasang Node.js v24+ terlebih dahulu."
}

if (-not (Test-Path (Join-Path $ScriptDir "node_modules\electron"))) {
  Write-Host "Memasang komponen jendela desktop (Electron)..."
  npm install --prefix $ScriptDir
}

$Principal = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel Limited
$Settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Hours 0)

# 1. Jalankan Backup Server saat masuk Windows
$DaemonAction = New-ScheduledTaskAction -Execute $NodeExe -Argument "`"$ScriptDir\server.mjs`"" -WorkingDirectory $RepoRoot
$LogonTrigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
Register-ScheduledTask -TaskName "ERaport-Backup-Server" -Action $DaemonAction -Trigger $LogonTrigger -Principal $Principal -Settings $Settings -Force | Out-Null

# 2. Backup otomatis saat laptop dinyalakan (logon)
$StartupAction = New-ScheduledTaskAction -Execute $NodeExe -Argument "`"$ScriptDir\cli.mjs`" --startup" -WorkingDirectory $RepoRoot
Register-ScheduledTask -TaskName "ERaport-Backup-Startup" -Action $StartupAction -Trigger $LogonTrigger -Principal $Principal -Settings $Settings -Force | Out-Null

# 3. Backup otomatis saat proses mematikan Windows (Event ID 1074 / 4647)
$ShutdownXml = @"
<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <Triggers>
    <EventTrigger>
      <Enabled>true</Enabled>
      <Subscription>&lt;QueryList&gt;&lt;Query Id="0" Path="System"&gt;&lt;Select Path="System"&gt;*[System[(EventID=1074)]]&lt;/Select&gt;&lt;/Query&gt;&lt;/QueryList&gt;</Subscription>
    </EventTrigger>
  </Triggers>
  <Actions Context="Author">
    <Exec>
      <Command>$NodeExe</Command>
      <Arguments>"$ScriptDir\cli.mjs" --shutdown</Arguments>
      <WorkingDirectory>$RepoRoot</WorkingDirectory>
    </Exec>
  </Actions>
  <Settings>
    <ExecutionTimeLimit>PT22S</ExecutionTimeLimit>
    <AllowStartIfOnBatteries>true</AllowStartIfOnBatteries>
    <DontStopIfGoingOnBatteries>true</DontStopIfGoingOnBatteries>
  </Settings>
</Task>
"@
Register-ScheduledTask -TaskName "ERaport-Backup-Shutdown" -Xml $ShutdownXml -Force | Out-Null

# Pintasan Desktop
$WshShell = New-Object -ComObject WScript.Shell
$ShortcutPath = Join-Path ([Environment]::GetFolderPath("Desktop")) "E-Raport WanDrone APP Database Backup Server.lnk"
$Shortcut = $WshShell.CreateShortcut($ShortcutPath)
$Shortcut.TargetPath = Join-Path $ScriptDir "start-backup-server.bat"
$Shortcut.WorkingDirectory = $RepoRoot
$Shortcut.IconLocation = (Join-Path $RepoRoot "public\favicon.ico") + ",0"
$Shortcut.Save()

Write-Host "Berhasil memasang E-Raport WanDrone APP Database Backup Server di Windows."
Write-Host "Pintasan Desktop dan jadwal otomatis nyala/mati telah dibuat."
