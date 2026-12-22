# Removes the skill, the PATH entry, this computer's settings and downloaded tools. Footage, projects and exports stay.
$root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
& "$root\video-editor.cmd" stop; & "$root\video-editor.cmd" skill uninstall
$p = [Environment]::GetEnvironmentVariable('Path', 'User'); [Environment]::SetEnvironmentVariable('Path', (($p -split ';' | Where-Object { $_ -and $_ -ne $root }) -join ';'), 'User')
foreach ($d in "$root\runtime", "$root\node_modules", "$root\models", "$HOME\.video-editor") { if (Test-Path $d) { Remove-Item $d -Recurse -Force } }
Write-Host "Removed. Your videos are still in $root (RAW, projects, EXPORTS). Delete that folder when you no longer need them."
