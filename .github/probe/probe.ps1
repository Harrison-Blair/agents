# Temporary. Facts for the start ./scripts/setup.sh from PowerShell.
$ErrorActionPreference = 'Continue'
$edition = $PSVersionTable.PSEdition
$repo = (Get-Location).Path
$git = 'C:\Program Files\Git'
$setup = Join-Path $repo 'scripts\setup.sh'

Write-Host "::group::$edition, file type of .sh"
cmd /c assoc .sh 2>&1 | Out-Host
cmd /c ftype 2>&1 | Select-String -Pattern 'sh_auto|bash|Git' | Out-Host
foreach ($key in 'HKCR\.sh', 'HKCR\sh_auto_file', 'HKCU\Software\Classes\.sh', 'HKCU\Software\Classes\sh_auto_file', 'HKLM\Software\Classes\.sh', 'HKLM\Software\Classes\sh_auto_file', 'HKCU\Software\Microsoft\Windows\CurrentVersion\Explorer\FileExts\.sh') {
  Write-Host "key $key"
  reg query $key /s 2>&1 | Out-Host
}
Write-Host '::endgroup::'

Write-Host "::group::$edition, the path of the file with backslashes"
bash .github/probe/probe.sh 2>&1 | Out-Host
bash .\.github\probe\probe.sh 2>&1 | Out-Host
bash (Join-Path $repo '.github\probe\probe.sh') 2>&1 | Out-Host
Write-Host '::endgroup::'

# Start the script of this commit in a terminal of Git Bash, in a new home.
# Wait for the prompt of the key wait in the log of the terminal.
function Terminal($label, $name, $exe, $arguments, $config) {
  Write-Host "::group::$edition, $label"
  $home2 = Join-Path $env:RUNNER_TEMP "$name-$edition"
  New-Item -ItemType Directory -Force "$home2\.claude" | Out-Null
  $log = (Join-Path $env:RUNNER_TEMP "$name-$edition.log") -replace '\\', '/'
  if ($config) { Set-Content -Path "$home2\.minttyrc" -Value "Log=$log" -Encoding ascii }
  $arguments = $arguments | ForEach-Object { $_ -replace 'LOGFILE', $log }
  $oldHome = $env:HOME; $oldProfile = $env:USERPROFILE
  $env:HOME = $home2 -replace '\\', '/'; $env:USERPROFILE = $home2
  $started = Start-Process $exe -ArgumentList $arguments -PassThru
  $found = $false
  foreach ($turn in 1..45) {
    Start-Sleep -Seconds 2
    if ((Test-Path $log) -and (Select-String -Path $log -Pattern 'Press any button' -Quiet)) { $found = $true; break }
  }
  Start-Sleep -Seconds 3
  Write-Host "prompt in the log: $found"
  Write-Host "started process ended: $($started.HasExited)"
  Get-CimInstance Win32_Process | Where-Object { $_.Name -match '^(mintty|bash|git-bash|sh|dd|stty)\.exe$' } | ForEach-Object { Write-Host "process $($_.ProcessId) parent $($_.ParentProcessId): $($_.CommandLine)" }
  Write-Host "lock there: $(Test-Path (Join-Path $repo '.sync.lock'))"
  Write-Host 'terminal log:'
  if (Test-Path $log) { Get-Content $log | Out-Host } else { Write-Host 'no log file' }
  Get-ChildItem -Force $home2 | ForEach-Object { Write-Host "home: $($_.Name)" }
  if (Test-Path "$home2\.claude\settings.json") { Get-Content "$home2\.claude\settings.json" | Out-Host }
  Get-Process mintty -ErrorAction SilentlyContinue | Stop-Process -Force
  Start-Sleep -Seconds 2
  Get-CimInstance Win32_Process | Where-Object { $_.Name -match '^(mintty|bash|git-bash|sh|dd|stty)\.exe$' } | ForEach-Object { Write-Host "left: $($_.ProcessId) $($_.CommandLine)" }
  $env:HOME = $oldHome; $env:USERPROFILE = $oldProfile
  Write-Host '::endgroup::'
}

Terminal 'git-bash.exe --no-cd FILE, log from .minttyrc' 'home-config' "$git\git-bash.exe" @('--no-cd', "`"$setup`"") $true
$env:MSYSTEM = 'MINGW64'
$env:CHERE_INVOKING = '1'
Terminal 'mintty --log, bash --login -i FILE' 'home-option' "$git\usr\bin\mintty.exe" @('--log', 'LOGFILE', '--exec', '/usr/bin/bash', '--login', '-i', "`"$setup`"") $false
exit 0
