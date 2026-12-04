param(
  [Parameter(Mandatory = $true, Position = 0)]
  [string]$Script,
  [Parameter(ValueFromRemainingArguments = $true)]
  [string[]]$ScriptArgs
)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$RepoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$Pins = Get-Content -Raw -Path (Join-Path $PSScriptRoot "pins.json") | ConvertFrom-Json
$MinMajor = [int]$Pins.nodeMajorMin
$Toolchain = Join-Path $RepoRoot $Pins.toolchainDir
$BundledNode = Join-Path $Toolchain "node\node.exe"

function Get-NodeMajor([string]$VersionText) {
  if ($VersionText -match "(\d+)\.(\d+)\.(\d+)") {
    return [int]$Matches[1]
  }
  return $null
}

function Test-NodeExe([string]$Exe) {
  if (-not (Test-Path -LiteralPath $Exe)) {
    return $null
  }
  $output = & $Exe -p "process.versions.node" 2>$null
  if ($LASTEXITCODE -ne 0) {
    return $null
  }
  $major = Get-NodeMajor ($output | Out-String)
  if ($null -eq $major -or $major -lt $MinMajor) {
    return $null
  }
  return $Exe
}

$Chosen = $null
$System = Get-Command node -ErrorAction SilentlyContinue
if ($null -ne $System) {
  $SystemPath = $System.Source
  if (-not $SystemPath) {
    $SystemPath = $System.Definition
  }
  if ($SystemPath) {
    $Chosen = Test-NodeExe $SystemPath
  }
}
if (-not $Chosen) {
  $Chosen = Test-NodeExe $BundledNode
}
if (-not $Chosen) {
  Write-Host "Downloading Node $($Pins.node.version)."
  $Downloads = Join-Path $Toolchain "downloads"
  New-Item -ItemType Directory -Force -Path $Downloads | Out-Null
  $Zip = Join-Path $Downloads "node.zip"
  Invoke-WebRequest -Uri $Pins.node.winX64ZipUrl -OutFile $Zip -UseBasicParsing -UserAgent "fitness-app-build"
  $Extract = Join-Path $Downloads "node-extract"
  if (Test-Path -LiteralPath $Extract) {
    Remove-Item -LiteralPath $Extract -Recurse -Force
  }
  New-Item -ItemType Directory -Force -Path $Extract | Out-Null
  $extracted = $false
  try {
    & tar -xf $Zip -C $Extract
    if ($LASTEXITCODE -eq 0) {
      $extracted = $true
    }
  } catch {
    $extracted = $false
  }
  if (-not $extracted) {
    Expand-Archive -LiteralPath $Zip -DestinationPath $Extract -Force
  }
  $Inner = Get-ChildItem -LiteralPath $Extract -Directory | Select-Object -First 1
  if ($null -eq $Inner) {
    [Console]::Error.WriteLine("The Node archive has no directory.")
    exit 1
  }
  $Dest = Join-Path $Toolchain "node"
  if (Test-Path -LiteralPath $Dest) {
    Remove-Item -LiteralPath $Dest -Recurse -Force
  }
  Move-Item -LiteralPath $Inner.FullName -Destination $Dest
  Remove-Item -LiteralPath $Extract -Recurse -Force
  Remove-Item -LiteralPath $Zip -Force
  $Chosen = Test-NodeExe $BundledNode
  if (-not $Chosen) {
    [Console]::Error.WriteLine("Node downloaded, but the version check failed.")
    exit 1
  }
}

Write-Host "Using Node at $Chosen."
if ($null -eq $ScriptArgs -or $ScriptArgs.Count -eq 0) {
  & $Chosen $Script
} else {
  & $Chosen $Script @ScriptArgs
}
$code = $LASTEXITCODE
if ($null -eq $code) {
  exit 1
}
exit $code
