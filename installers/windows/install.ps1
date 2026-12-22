# Video editor installer for Windows 10/11. No administrator rights needed.
#   powershell -ExecutionPolicy Bypass -File installers\windows\install.ps1 [-NoPath] [-SkipSkill] [-WithStems]
# On a computer with nothing installed:
#   irm https://raw.githubusercontent.com/teams-hash/Video-Editing/main/installers/windows/install.ps1 | iex
param([string]$Dir = "$env:USERPROFILE\Video-Editing", [switch]$NoPath, [switch]$SkipSkill, [switch]$WithStems)
$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
function Get-Download($Url, $Out) { for ($i = 1; ; $i++) { try { Invoke-WebRequest -UseBasicParsing -Uri $Url -OutFile $Out; return } catch { if ($i -ge 3) { throw "Could not download $Url. $($_.Exception.Message)" }; Start-Sleep 2 } } }

$root = $null
if ($PSScriptRoot) { $r = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent; if (Test-Path "$r\bin\video-editor.mjs") { $root = $r } }
if (-not $root) {
  $root = $Dir
  # Run again to update: program files are replaced; RAW, projects and EXPORTS are never in the download. A git copy updates with git pull.
  if (-not (Test-Path "$root\.git")) {
    Write-Host "Downloading the video editor to $root"
    $tmp = Join-Path $env:TEMP ("ve-" + [guid]::NewGuid().ToString('N')); New-Item -ItemType Directory $tmp | Out-Null
    Get-Download 'https://github.com/teams-hash/Video-Editing/archive/refs/heads/main.zip' "$tmp\ve.zip"
    Expand-Archive "$tmp\ve.zip" $tmp; New-Item -ItemType Directory -Force $root | Out-Null
    Copy-Item "$tmp\Video-Editing-main\*" $root -Recurse -Force; Remove-Item $tmp -Recurse -Force
  }
}
if ($root.Length -gt 120) { Write-Warning "This folder has a long path. If a step fails, move the folder somewhere shorter, such as C:\Video-Editing." }

$min = [version]'22.19.0'; $node = $null
$found = Get-Command node -ErrorAction SilentlyContinue
foreach ($c in @("$root\runtime\node\node.exe", $(if ($found) { $found.Source }))) {
  if ($c -and (Test-Path $c) -and -not $node) { try { if ([version]((& $c -p 'process.versions.node') -replace '-.*') -ge $min) { $node = $c } } catch {} }
}
if ($node) { Write-Host "Node.js: using $node" } else {
  $arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64' -or $env:PROCESSOR_ARCHITEW6432 -eq 'ARM64') { 'arm64' } else { 'x64' }
  $base = 'https://nodejs.org/dist/latest-v24.x'; $tmp = Join-Path $env:TEMP ("ve-" + [guid]::NewGuid().ToString('N')); New-Item -ItemType Directory $tmp | Out-Null
  Get-Download "$base/SHASUMS256.txt" "$tmp\sums.txt"
  $line = (Get-Content "$tmp\sums.txt" | Where-Object { $_ -match "node-v[\d.]+-win-$arch\.zip$" } | Select-Object -First 1); $sum, $file = $line -split '\s+'
  Write-Host "Node.js: installing $file for the editor only"
  Get-Download "$base/$file" "$tmp\node.zip"
  if ((Get-FileHash "$tmp\node.zip" -Algorithm SHA256).Hash -ne $sum) { throw 'The Node.js download is damaged. Run the installer again.' }
  New-Item -ItemType Directory -Force "$root\runtime" | Out-Null
  & "$env:SystemRoot\System32\tar.exe" -xf "$tmp\node.zip" -C $tmp; if ($LASTEXITCODE) { throw 'Could not unpack Node.js' }
  if (Test-Path "$root\runtime\node") { Remove-Item "$root\runtime\node" -Recurse -Force }
  Move-Item "$tmp\$($file -replace '\.zip$')" "$root\runtime\node"; Remove-Item $tmp -Recurse -Force
  $node = "$root\runtime\node\node.exe"
}
$a = @("$root\bin\video-editor.mjs", 'setup'); if ($SkipSkill) { $a += '--skip-skill' }; if ($WithStems) { $a += '--with-stems' }
& $node @a; $code = $LASTEXITCODE
if (-not $NoPath) {
  # Edit the raw value, so entries like %USERPROFILE%\bin stay as they are. Setting a variable to nothing tells Windows to reload.
  $k = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey('Environment'); $p = [string]$k.GetValue('Path', '', 'DoNotExpandEnvironmentNames')
  if (($p -split ';') -notcontains $root) { $k.SetValue('Path', ((@($p.TrimEnd(';'), $root) | Where-Object { $_ }) -join ';'), 'ExpandString'); [Environment]::SetEnvironmentVariable('VE_RELOAD', $null, 'User'); Write-Host 'Added "video-editor" to your PATH. It works in new windows.' }
}
if ($code) { Write-Host 'Setup did not finish. See the lines marked FAILED above, then run this again.' -ForegroundColor Yellow; if ($PSScriptRoot) { exit $code } }
