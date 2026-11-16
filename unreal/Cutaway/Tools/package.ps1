param(
    [Parameter(Mandatory=$true)][string]$EnginePath,
    [string]$OutputPath=""
)
$ErrorActionPreference="Stop"
$CutawayRoot=Split-Path $PSScriptRoot -Parent
$CutawayProject=Join-Path $CutawayRoot "Cutaway.uproject"
$CutawayBuild=Join-Path $EnginePath "Engine\Build\BatchFiles\Build.bat"
$CutawayEditor=Join-Path $EnginePath "Engine\Binaries\Win64\UnrealEditor-Cmd.exe"
$CutawayUAT=Join-Path $EnginePath "Engine\Build\BatchFiles\RunUAT.bat"
if (!(Test-Path $CutawayProject) -or !(Test-Path $CutawayBuild) -or !(Test-Path $CutawayEditor) -or !(Test-Path $CutawayUAT)) { throw "Select an installed Unreal Engine root with C++ build tools." }
if ($OutputPath -eq "") { $OutputPath=Join-Path $CutawayRoot "Packages" }
$CutawayMarker=Join-Path $CutawayRoot "Saved\CutawayPrepared.json"
if (Test-Path $CutawayMarker) { Remove-Item -LiteralPath $CutawayMarker }
& $CutawayBuild CutawayEditor Win64 Development "-Project=$CutawayProject" -WaitMutex
if ($LASTEXITCODE -ne 0) { throw "Editor compilation failed." }
& $CutawayEditor $CutawayProject -run=pythonscript "-script=$PSScriptRoot\bootstrap.py" -AllowCommandletRendering -RenderOffScreen -unattended -nosplash -nosourcecontrol -stdout -FullStdOutLogOutput
if ($LASTEXITCODE -ne 0 -or !(Test-Path $CutawayMarker)) { throw "Asset preparation failed. Inspect Saved\Logs; the script must save CutawayPrepared.json." }
$CutawayPrepared=Get-Content -LiteralPath $CutawayMarker -Raw | ConvertFrom-Json
if ($CutawayPrepared.schema -ne "cutaway-unreal-assets-v3" -or $CutawayPrepared.prepared -ne $true -or $CutawayPrepared.originalMaterialKinds.Count -ne 8 -or $CutawayPrepared.verifiedAssetPaths.Count -ne 34) { throw "The v3 preparation marker did not verify all eight material families and 24 texture maps." }
& $CutawayUAT BuildCookRun "-project=$CutawayProject" -noP4 -platform=Win64 -clientconfig=Shipping -build -cook -stage -pak -archive -prereqs "-archivedirectory=$OutputPath" -utf8output
if ($LASTEXITCODE -ne 0) { throw "Packaging failed. Inspect the Unreal build log." }
Write-Output "Package written to $OutputPath. Play and verify it before submission."
