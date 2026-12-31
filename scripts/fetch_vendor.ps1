<#
.SYNOPSIS
  Vendors pinned Three.js (0.172.0) and three-mesh-bvh (0.8.3) ES modules locally
  into vendor/three/ and vendor/three-mesh-bvh/ using native Windows PowerShell 5.1
  Invoke-WebRequest, automatically resolving all transitive relative ES imports.
#>
[CmdletBinding()]
param(
    [string]$ThreeVersion = '0.172.0',
    [string]$BvhVersion = '0.8.3'
)

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot = Split-Path -Parent $ScriptDir
$VendorDir = Join-Path $RepoRoot 'vendor'
$CdnBase = 'https://cdn.jsdelivr.net/npm'

$SeedFiles = @(
    @("three@$ThreeVersion/build/three.module.js", 'three/three.module.js'),
    @("three@$ThreeVersion/build/three.core.js", 'three/three.core.js'),
    @("three@$ThreeVersion/examples/jsm/postprocessing/EffectComposer.js", 'three/addons/postprocessing/EffectComposer.js'),
    @("three@$ThreeVersion/examples/jsm/postprocessing/RenderPass.js", 'three/addons/postprocessing/RenderPass.js'),
    @("three@$ThreeVersion/examples/jsm/postprocessing/UnrealBloomPass.js", 'three/addons/postprocessing/UnrealBloomPass.js'),
    @("three@$ThreeVersion/examples/jsm/postprocessing/ShaderPass.js", 'three/addons/postprocessing/ShaderPass.js'),
    @("three@$ThreeVersion/examples/jsm/postprocessing/OutputPass.js", 'three/addons/postprocessing/OutputPass.js'),
    @("three@$ThreeVersion/examples/jsm/postprocessing/Pass.js", 'three/addons/postprocessing/Pass.js'),
    @("three@$ThreeVersion/examples/jsm/shaders/LuminosityHighPassShader.js", 'three/addons/shaders/LuminosityHighPassShader.js'),
    @("three@$ThreeVersion/examples/jsm/shaders/CopyShader.js", 'three/addons/shaders/CopyShader.js'),
    @("three@$ThreeVersion/examples/jsm/utils/BufferGeometryUtils.js", 'three/addons/utils/BufferGeometryUtils.js'),
    @("three-mesh-bvh@$BvhVersion/build/index.module.js", 'three-mesh-bvh/index.module.js')
)

function Resolve-PosixPath {
    param([string]$PathStr)
    $parts = $PathStr -split '/'
    $stack = New-Object System.Collections.Generic.List[string]
    foreach ($part in $parts) {
        if ($part -eq '' -or $part -eq '.') { continue }
        if ($part -eq '..' -and $stack.Count -gt 0) {
            $stack.RemoveAt($stack.Count - 1)
        } else {
            $stack.Add($part)
        }
    }
    return ($stack -join '/')
}

$Queue = New-Object System.Collections.Queue
foreach ($entry in $SeedFiles) {
    $Queue.Enqueue($entry)
}

$Seen = @{}
$RelImportRegex = [regex]"(?:import|export)\s+(?:[^'""]*?\s+from\s+)?['""](\.\.?/[^'""]+)['""]"
$Downloaded = 0

while ($Queue.Count -gt 0) {
    $pair = $Queue.Dequeue()
    $cdnRel = Resolve-PosixPath $pair[0]
    $localRel = Resolve-PosixPath $pair[1]

    if ($Seen.ContainsKey($localRel)) { continue }
    $Seen[$localRel] = $true

    $url = "$CdnBase/$cdnRel"
    $dest = Join-Path $VendorDir ($localRel -replace '/', '\')
    $destDir = Split-Path -Parent $dest
    if (-not (Test-Path $destDir)) {
        New-Item -ItemType Directory -Path $destDir -Force | Out-Null
    }

    Write-Host "Fetching $url -> vendor/$localRel"
    Invoke-WebRequest -Uri $url -OutFile $dest -UseBasicParsing -Headers @{ 'User-Agent' = 'SekiroThreeVendorFetcher/1.0' }
    $Downloaded++

    $content = [System.IO.File]::ReadAllText($dest)
    $cdnDir = if ($cdnRel.Contains('/')) { $cdnRel -replace '/[^/]+$', '' } else { '' }
    $localDir = if ($localRel.Contains('/')) { $localRel -replace '/[^/]+$', '' } else { '' }

    foreach ($m in $RelImportRegex.Matches($content)) {
        $spec = $m.Groups[1].Value
        $nextCdn = Resolve-PosixPath "$cdnDir/$spec"
        $nextLocal = Resolve-PosixPath "$localDir/$spec"
        if (-not $Seen.ContainsKey($nextLocal)) {
            $Queue.Enqueue(@($nextCdn, $nextLocal))
        }
    }
}

Write-Host "`nSuccess: vendored $Downloaded files into $VendorDir"
