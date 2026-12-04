# Temporary. It starts probe.sh from PowerShell in each way, and prints the records.
$ErrorActionPreference = 'Continue'
$edition = $PSVersionTable.PSEdition
$log = Join-Path $env:RUNNER_TEMP "probe-$edition.log"
$env:PROBE_OUT = $log -replace '\\', '/'
$probe = (Resolve-Path '.github/probe/probe.sh').Path
$probePosix = $probe -replace '\\', '/'
$gitBin = 'C:\Program Files\Git\bin\bash.exe'
$shortPath = 'C:\Windows\System32;C:\Windows;C:\Program Files\Git\cmd'

function Way($label, [scriptblock]$block) {
  Write-Host "::group::$edition, $label"
  $env:PROBE_LABEL = "$edition, $label"
  $global:LASTEXITCODE = $null
  try { & $block 2>&1 | Out-Host; Write-Host "exit code: $LASTEXITCODE" } catch { Write-Host "error: $_" }
  Write-Host '::endgroup::'
}

Write-Host "::group::$edition, facts"
$PSVersionTable | Out-Host
foreach ($name in 'bash', 'sh', 'curl', 'python', 'python3', 'py', 'winpty', 'git') {
  Write-Host "Get-Command $name"
  Get-Command $name -All -ErrorAction SilentlyContinue | ForEach-Object { Write-Host "  $($_.CommandType) $($_.Definition)" }
}
Write-Host "PATH=$env:PATH"
cmd /c assoc .sh 2>&1 | Out-Host
cmd /c ftype sh_auto_file 2>&1 | Out-Host
reg query 'HKCR\.sh' /s 2>&1 | Out-Host
reg query 'HKCR\sh_auto_file' /s 2>&1 | Out-Host
git --version | Out-Host
git ls-files --eol scripts/setup.sh .github/probe/probe.sh | Out-Host
git config --show-origin --get-all core.autocrlf 2>&1 | Out-Host
Get-ChildItem "$env:LOCALAPPDATA\Microsoft\WindowsApps" -ErrorAction SilentlyContinue | ForEach-Object { Write-Host "WindowsApps: $($_.Name)" }
Write-Host '::endgroup::'

Way 'bash FILE' { bash .github/probe/probe.sh }
Way 'sh FILE' { sh .github/probe/probe.sh }
Way 'Git bin bash.exe FILE' { & $gitBin .github/probe/probe.sh }
Way 'bash -i FILE' { bash -i .github/probe/probe.sh }
Way 'bash --login -i FILE' { bash --login -i $probePosix }
Way 'curl.exe file | sh' { curl.exe -fsSL "file:///$probePosix" | sh }
Way 'curl file | sh' { curl -fsSL "file:///$probePosix" | sh }
Way 'Get-Content -Raw | sh' { Get-Content -Raw $probe | sh }
Way 'Get-Content -Raw | Git bin bash.exe' { Get-Content -Raw $probe | & $gitBin }
Way 'cmd, usr bin bash.exe FILE, short PATH' {
  $old = $env:PATH
  $env:PATH = $shortPath
  cmd /c "`"C:/Program Files/Git/usr/bin/bash.exe`" `"$probePosix`""
  $env:PATH = $old
}
Way 'cmd, bin bash.exe FILE, short PATH' {
  $old = $env:PATH
  $env:PATH = $shortPath
  cmd /c "`"C:/Program Files/Git/bin/bash.exe`" `"$probePosix`""
  $env:PATH = $old
}
Way 'git-bash.exe --no-cd FILE' {
  $started = Start-Process 'C:\Program Files\Git\git-bash.exe' -ArgumentList '--no-cd', "`"$probe`"" -PassThru
  Start-Sleep -Seconds 20
  Write-Host "git-bash.exe ended: $($started.HasExited)"
  Get-Process mintty, bash -ErrorAction SilentlyContinue | ForEach-Object { Write-Host "process: $($_.Name) $($_.Id)" }
}
Way '.\FILE' {
  .\.github\probe\probe.sh
  Start-Sleep -Seconds 20
  Get-Process mintty, bash, OpenWith -ErrorAction SilentlyContinue | ForEach-Object { Write-Host "process: $($_.Name) $($_.Id)" }
}
# The script of this commit, started as a double click starts it, in a new home.
Way 'bash --login -i scripts/setup.sh' {
  $home2 = Join-Path $env:RUNNER_TEMP "home-$edition"
  New-Item -ItemType Directory -Force "$home2\.claude" | Out-Null
  $oldHome = $env:HOME; $oldProfile = $env:USERPROFILE
  $env:HOME = $home2 -replace '\\', '/'; $env:USERPROFILE = $home2
  $setup = (Resolve-Path 'scripts/setup.sh').Path -replace '\\', '/'
  bash --login -i $setup
  Write-Host "history file:"
  Get-Content "$home2\.bash_history" -ErrorAction SilentlyContinue | Select-Object -First 5 | Out-Host
  Get-ChildItem -Force $home2 | ForEach-Object { Write-Host "home: $($_.Name)" }
  & $gitBin $setup --uninstall
  $env:HOME = $oldHome; $env:USERPROFILE = $oldProfile
}

Write-Host "::group::$edition, records"
if (Test-Path $log) { Get-Content $log | Out-Host } else { Write-Host 'no record file' }
Write-Host '::endgroup::'
exit 0
