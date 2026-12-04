param(
  [string]$Blender,
  [string]$ImporterDirectory,
  [switch]$Preview
)
$ErrorActionPreference = 'Stop'
$project = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
if (!$Blender) {
  $command = Get-Command blender.exe -ErrorAction SilentlyContinue
  if ($command) { $Blender = $command.Source }
  else {
    $item = Get-ChildItem "$env:ProgramFiles\Blender Foundation" -Recurse -Filter blender.exe -ErrorAction SilentlyContinue |
      Sort-Object FullName -Descending | Select-Object -First 1
    if ($item) { $Blender = $item.FullName }
  }
}
if (!$Blender -or !(Test-Path -LiteralPath $Blender)) { throw 'Install Blender 5.3 or pass the path to blender.exe.' }
if (!$ImporterDirectory) { $ImporterDirectory = Join-Path $project 'work/importer' }
if (!(Test-Path -LiteralPath (Join-Path $ImporterDirectory 'sketchup_importer/__init__.py'))) {
  New-Item -ItemType Directory -Path $ImporterDirectory -Force | Out-Null
  $zip = Join-Path $project 'work/sketchup-importer-0.27.zip'
  Invoke-WebRequest 'https://github.com/RedHaloStudio/Sketchup_Importer/releases/download/0.27.0/sketchup_importer-0.27.zip' -OutFile $zip
  Expand-Archive -LiteralPath $zip -DestinationPath $ImporterDirectory -Force
}
$ImporterDirectory = (Resolve-Path -LiteralPath $ImporterDirectory).Path
$original = Join-Path $project 'assets/original'
$processed = Join-Path $project 'assets/processed'
New-Item -ItemType Directory -Path $original,$processed,(Join-Path $project 'docs') -Force | Out-Null
if (!(Test-Path -LiteralPath (Join-Path $original '33eqw.skp'))) {
  & tar.exe -xf (Join-Path $project '34-cat3d.rar') -C $original
  if ($LASTEXITCODE) { throw 'Archive extraction failed.' }
}
& $Blender -b --factory-startup --python-exit-code 10 --python (Join-Path $PSScriptRoot 'import_skp.py') -- $ImporterDirectory $project
if ($LASTEXITCODE) { throw 'SketchUp import failed.' }
if ($Preview) {
  & $Blender -b (Join-Path $processed 'original-import.blend') --python-exit-code 11 --python (Join-Path $PSScriptRoot 'preview.py') -- (Join-Path $project 'docs/original')
  if ($LASTEXITCODE) { throw 'Original model preview failed.' }
}
& $Blender -b (Join-Path $processed 'original-import.blend') --python-exit-code 12 --python (Join-Path $PSScriptRoot 'rig_cat.py') -- $project
if ($LASTEXITCODE) { throw 'Asset rig or GLB export failed.' }
if ($Preview) {
  & $Blender -b (Join-Path $processed 'cat-rig.blend') --python-exit-code 13 --python (Join-Path $PSScriptRoot 'animation_preview.py') -- (Join-Path $project 'docs/animation-frames')
  if ($LASTEXITCODE) { throw 'Animation preview failed.' }
}
