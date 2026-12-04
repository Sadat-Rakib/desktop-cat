$ErrorActionPreference = 'Stop'
$project = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$compiler = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
if (!(Test-Path -LiteralPath $compiler)) { throw 'The Windows .NET Framework x64 C# compiler is required to rebuild WindowProbe.exe.' }
$target = Join-Path $project 'build/WindowProbe.exe'
& $compiler /nologo /optimize+ /target:exe /platform:x64 "/out:$target" (Join-Path $PSScriptRoot 'WindowProbe.cs')
if ($LASTEXITCODE) { throw 'Windows probe compilation failed.' }
