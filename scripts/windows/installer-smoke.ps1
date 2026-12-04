param([string]$Installer = 'release/Desktop Cat Setup 0.1.0.exe')
$ErrorActionPreference = 'Stop'
$project = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$installerPath = (Resolve-Path -LiteralPath (Join-Path $project $Installer)).Path
$target = Join-Path $project ('work/install-test-' + [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())
$expected = Join-Path $target 'Desktop Cat.exe'
$evidence = Join-Path $project 'docs/windows/installer.json'
$startupKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
$roots = @(
  'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall',
  'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall'
)
function Find-Registration {
  Get-ChildItem -LiteralPath $roots -ErrorAction SilentlyContinue | ForEach-Object {
    Get-ItemProperty -LiteralPath $_.PSPath
  } | Where-Object { $_.DisplayName -match '^Desktop Cat( [0-9].*)?$' }
}
function Find-Startup {
  [Microsoft.Win32.Registry]::GetValue('HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Run','DesktopCatCompanion',$null)
}
if (Find-Registration) { throw 'An existing Desktop Cat installation was found. This test requires a fresh install.' }
if (Find-Startup) { throw 'An existing Desktop Cat startup entry was found.' }
$report = [ordered]@{ installed = $false; packagedSmoke = $false; removed = $false; registrationRemoved = $false; startupRegistered = $false; startupRemoved = $false }
try {
  $setup = Start-Process -FilePath $installerPath -ArgumentList "/S /D=$target" -WindowStyle Hidden -PassThru
  if (!$setup.WaitForExit(120000) -or $setup.ExitCode -ne 0) { throw 'The silent installer failed or did not exit.' }
  $report.installed = (Test-Path -LiteralPath $expected) -and (Test-Path -LiteralPath (Join-Path $target 'resources/cat.glb'))
  if (!$report.installed) { throw 'Installed executable or bundled cat model was missing.' }
  $entry = Find-Registration | Select-Object -First 1
  if (!$entry) { throw 'No uninstall registration was created.' }
  $report.version = $entry.DisplayVersion
  $env:DESKTOP_CAT_INSTALL_CHECK = '1'
  Push-Location -LiteralPath $project
  try {
    & node.exe scripts/windows/smoke.mjs $expected
    if ($LASTEXITCODE) { throw 'Packaged application failed the settings and overlay smoke checks.' }
    $report.packagedSmoke = $true
    $startup = Find-Startup
    $report.startupRegistered = $startup -and $startup.Contains($expected)
    if (!$report.startupRegistered) { throw 'Packaged app did not create its optional startup entry.' }
  } finally {
    Pop-Location
    Remove-Item Env:DESKTOP_CAT_INSTALL_CHECK -ErrorAction SilentlyContinue
  }
} finally {
  if ($report.installed) {
    $uninstaller = Get-ChildItem -LiteralPath $target -Filter 'Uninstall*.exe' | Select-Object -First 1
    if ($uninstaller) {
      $remove = Start-Process -FilePath $uninstaller.FullName -ArgumentList '/S' -WindowStyle Hidden -PassThru
      $null = $remove.WaitForExit(45000)
      # NSIS can exit its launcher before the temporary uninstaller finishes deleting registry keys.
      for ($i=0; $i -lt 60; $i++) {
        if (!(Test-Path -LiteralPath $expected) -and !(Find-Registration) -and !(Find-Startup)) { break }
        Start-Sleep -Milliseconds 250
      }
    }
    $report.removed = !(Test-Path -LiteralPath $expected)
  }
  $report.registrationRemoved = !(Find-Registration)
  $startup = Find-Startup
  $report.startupRemoved = !$startup
  if ($startup -and $startup.Contains($expected)) { Remove-ItemProperty -Path $startupKey -Name DesktopCatCompanion }
  $report | ConvertTo-Json | Set-Content -LiteralPath $evidence -Encoding utf8
}
if (!$report.removed -or !$report.registrationRemoved -or !$report.startupRemoved) { throw 'Application files or registration remained after uninstall.' }
Get-Content -LiteralPath $evidence
