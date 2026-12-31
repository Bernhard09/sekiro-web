<#
.SYNOPSIS
  Automated M0–M3 Project Integrity Verifier (Windows PowerShell 5.1)
  for Ashina — Shadows Die Twice (WebGL2).
.DESCRIPTION
  Verifies:
    1. Required M0–M3 file tree exists on disk.
    2. index.html <script type="importmap"> parses cleanly as JSON and all local targets exist.
    3. Every .js/.mjs file in src/ and vendor/ (plus tests/combatLogic.test.html) resolves all
       static relative ES module import/export paths cleanly on disk.
    4. src/core/*.js, src/combat/*.js, src/ai/*.js, and src/stealth/*.js contain zero Three.js imports or window.THREE globals.
    5. Live HTTP & MIME header verification against server.ps1 on an ephemeral localhost port
       (/, /src/main.js, /vendor/three/three.module.js, /tests/combatLogic.test.html -> HTTP 200
       and 'javascript' in Content-Type for .js modules).
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'

$TestsDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$Root = [System.IO.Path]::GetFullPath((Join-Path $TestsDir '..'))

$PassedChecks = New-Object System.Collections.Generic.List[psobject]
$FailedChecks = New-Object System.Collections.Generic.List[psobject]

function Add-CheckResult {
    param(
        [bool]$Ok,
        [string]$Name,
        [string]$Detail
    )
    $entry = [PSCustomObject]@{
        Name   = $Name
        Detail = $Detail
    }
    if ($Ok) {
        $PassedChecks.Add($entry) | Out-Null
    } else {
        $FailedChecks.Add($entry) | Out-Null
    }
}

$TokenRegex = [regex]::new('(''(?:\\.|[^''\\])*''|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`)|(/\*[\s\S]*?\*/|//[^\r\n]*)')

function Remove-JsComments {
    param([string]$Source)
    return $TokenRegex.Replace($Source, {
        param($m)
        if ($m.Groups[1].Success) {
            return $m.Groups[1].Value
        }
        return ' '
    })
}

# ---------------------------------------------------------------------------
# 1. Required M0–M3 File Tree
# ---------------------------------------------------------------------------
$RequiredFiles = @(
    'server.py',
    'server.ps1',
    'index.html',
    'src/main.js',
    'src/core/constants.js',
    'src/core/eventBus.js',
    'src/core/actorState.js',
    'src/core/fixedLoop.js',
    'src/core/input.js',
    'src/combat/combatStats.js',
    'src/combat/deflectSystem.js',
    'src/combat/playerFSM.js',
    'src/combat/combatResolver.js',
    'src/ai/guardAI.js',
    'src/stealth/detection.js',
    'src/stealth/backstab.js',
    'src/audio/soundEngine.js',
    'src/ui/hud.js',
    'src/ui/worldMarkers.js',
    'src/render/renderer.js',
    'src/render/environment.js',
    'src/render/cameraRig.js',
    'src/render/proceduralPBR.js',
    'src/render/vfx.js',
    'src/physics/worldBVH.js',
    'src/physics/combatCollision.js',
    'src/rig/humanoidRig.js',
    'src/rig/poseAnimator.js',
    'src/rig/poseLibrary.js',
    'src/level/courtyardLevel.js',
    'vendor/three/three.module.js',
    'tests/combatLogic.test.html',
    'tests/verify_project.py',
    'tests/verify_project.ps1',
    'tests/M0-M1-checklist.md',
    'tests/M2-checklist.md',
    'tests/M3-checklist.md'
)

$PresentFiles = @()
$MissingFiles = @()
foreach ($rel in $RequiredFiles) {
    $full = Join-Path $Root ($rel -replace '/', '\')
    if (Test-Path -LiteralPath $full -PathType Leaf) {
        $PresentFiles += $rel
    } else {
        $MissingFiles += $rel
    }
}

if ($MissingFiles.Count -eq 0) {
    Add-CheckResult -Ok $true -Name 'Required M0-M3 File Tree' -Detail "All $($RequiredFiles.Count) required files present on disk"
} else {
    Add-CheckResult -Ok $false -Name 'Required M0-M3 File Tree' -Detail "$($PresentFiles.Count)/$($RequiredFiles.Count) present; missing: $($MissingFiles -join ', ')"
}

# ---------------------------------------------------------------------------
# 2. index.html <script type="importmap"> Validation
# ---------------------------------------------------------------------------
$IndexPath = Join-Path $Root 'index.html'
if (-not (Test-Path -LiteralPath $IndexPath -PathType Leaf)) {
    Add-CheckResult -Ok $false -Name 'index.html Importmap' -Detail 'index.html not found on disk'
} else {
    $html = [System.IO.File]::ReadAllText($IndexPath)
    $importMapMatch = [regex]::Match($html, '(?is)<script\s+[^>]*type=["'']importmap["''][^>]*>([\s\S]*?)</script>')
    if (-not $importMapMatch.Success) {
        Add-CheckResult -Ok $false -Name 'index.html Importmap' -Detail 'Missing <script type="importmap"> block in index.html'
    } else {
        $jsonParsed = $null
        $jsonErr = $null
        try {
            $jsonParsed = $importMapMatch.Groups[1].Value | ConvertFrom-Json
        } catch {
            $jsonErr = $_.Exception.Message
        }

        if ($null -ne $jsonErr -or $null -eq $jsonParsed -or $null -eq $jsonParsed.imports) {
            Add-CheckResult -Ok $false -Name 'index.html Importmap JSON' -Detail "Invalid importmap JSON: $jsonErr"
        } else {
            $props = @($jsonParsed.imports.PSObject.Properties)
            if ($props.Count -eq 0) {
                Add-CheckResult -Ok $false -Name 'index.html Importmap Entries' -Detail 'Importmap "imports" object is empty'
            } else {
                $brokenTargets = @()
                $checkedCount = 0
                foreach ($prop in $props) {
                    $specifier = $prop.Name
                    $target = [string]$prop.Value
                    if ($target.StartsWith('http://') -or $target.StartsWith('https://') -or $target.StartsWith('//')) {
                        continue
                    }
                    $checkedCount++
                    $cleanRel = ($target -replace '^\./', '') -replace '/', '\'
                    $resolved = [System.IO.Path]::GetFullPath((Join-Path $Root $cleanRel))
                    if ($target.EndsWith('/')) {
                        if (-not (Test-Path -LiteralPath $resolved -PathType Container)) {
                            $brokenTargets += "$specifier -> $target (directory missing)"
                        }
                    } else {
                        if (-not (Test-Path -LiteralPath $resolved -PathType Leaf)) {
                            $brokenTargets += "$specifier -> $target (file missing)"
                        }
                    }
                }

                if ($brokenTargets.Count -eq 0) {
                    Add-CheckResult -Ok $true -Name 'index.html Importmap' -Detail "Valid JSON; all $checkedCount local importmap targets exist on disk"
                } else {
                    Add-CheckResult -Ok $false -Name 'index.html Importmap' -Detail ("Broken importmap targets: " + ($brokenTargets -join '; '))
                }
            }
        }
    }
}

# ---------------------------------------------------------------------------
# 3. Static ES Module Relative Imports (src/, vendor/, tests/combatLogic.test.html)
# ---------------------------------------------------------------------------
$RelImportRegex = [regex]::new('\b(?:import|export)\s+(?:[^;''"]*?\s+from\s+)?[''"](\.\.?/[^''"]+)[''"]')
$JsFiles = New-Object System.Collections.Generic.List[System.IO.FileInfo]

foreach ($sub in @('src', 'vendor')) {
    $dirPath = Join-Path $Root $sub
    if (Test-Path -LiteralPath $dirPath -PathType Container) {
        foreach ($fi in (Get-ChildItem -LiteralPath $dirPath -Recurse -File)) {
            $ext = $fi.Extension.ToLowerInvariant()
            if ($ext -eq '.js' -or $ext -eq '.mjs') {
                $JsFiles.Add($fi) | Out-Null
            }
        }
    }
}

if ($JsFiles.Count -eq 0) {
    Add-CheckResult -Ok $false -Name 'Static ES Module Relative Imports' -Detail 'No .js/.mjs files found under src/ or vendor/'
} else {
    $totalEdges = 0
    $brokenEdges = New-Object System.Collections.Generic.List[string]

    foreach ($jsFile in $JsFiles) {
        $raw = [System.IO.File]::ReadAllText($jsFile.FullName)
        $cleaned = Remove-JsComments -Source $raw
        foreach ($m in $RelImportRegex.Matches($cleaned)) {
            $spec = $m.Groups[1].Value
            $cleanSpec = (($spec -split '\?')[0] -split '#')[0] -replace '/', '\'
            $targetPath = [System.IO.Path]::GetFullPath((Join-Path $jsFile.DirectoryName $cleanSpec))
            $totalEdges++
            if (-not (Test-Path -LiteralPath $targetPath -PathType Leaf)) {
                $relSrc = $jsFile.FullName.Substring($Root.Length + 1) -replace '\\', '/'
                $brokenEdges.Add("$relSrc -> '$spec'") | Out-Null
            }
        }
    }

    # Also scan <script type="module"> blocks inside tests/combatLogic.test.html
    $TestHtmlPath = Join-Path $Root 'tests\combatLogic.test.html'
    if (Test-Path -LiteralPath $TestHtmlPath -PathType Leaf) {
        $testHtml = [System.IO.File]::ReadAllText($TestHtmlPath)
        foreach ($sm in [regex]::Matches($testHtml, '(?is)<script\s+[^>]*type=["'']module["''][^>]*>([\s\S]*?)</script>')) {
            $cleanedMod = Remove-JsComments -Source $sm.Groups[1].Value
            foreach ($m in $RelImportRegex.Matches($cleanedMod)) {
                $spec = $m.Groups[1].Value
                $cleanSpec = (($spec -split '\?')[0] -split '#')[0] -replace '/', '\'
                $targetPath = [System.IO.Path]::GetFullPath((Join-Path (Split-Path -Parent $TestHtmlPath) $cleanSpec))
                $totalEdges++
                if (-not (Test-Path -LiteralPath $targetPath -PathType Leaf)) {
                    $brokenEdges.Add("tests/combatLogic.test.html -> '$spec'") | Out-Null
                }
            }
        }
    }

    if ($brokenEdges.Count -eq 0) {
        Add-CheckResult -Ok $true -Name 'Static ES Module Relative Imports' -Detail "Scanned $($JsFiles.Count) JS modules (+ test runner), $totalEdges relative imports; 0 broken targets"
    } else {
        $preview = ($brokenEdges | Select-Object -First 10) -join ', '
        Add-CheckResult -Ok $false -Name 'Static ES Module Relative Imports' -Detail "$($brokenEdges.Count) unresolved import(s): $preview"
    }
}

# ---------------------------------------------------------------------------
# 4. Zero-Three.js Purity Isolation (src/core/*.js, src/combat/*.js, src/ai/*.js & src/stealth/*.js)
# ---------------------------------------------------------------------------
$ForbiddenThreeImportRe = [regex]::new('\b(?:import|export)\s+(?:[^;''"]*?\s+from\s+)?[''"](?:three(?:/[^''"]*)?|three-mesh-bvh|[^''"]*vendor/three[^''"]*)[''"]')
$ForbiddenThreeGlobalRe = [regex]::new('\b(?:window|globalThis)\.THREE\b')

$PureFiles = New-Object System.Collections.Generic.List[System.IO.FileInfo]
foreach ($pureRel in @('src\core', 'src\combat', 'src\ai', 'src\stealth')) {
    $pureDir = Join-Path $Root $pureRel
    if (Test-Path -LiteralPath $pureDir -PathType Container) {
        foreach ($fi in (Get-ChildItem -LiteralPath $pureDir -Recurse -Filter '*.js' -File)) {
            $PureFiles.Add($fi) | Out-Null
        }
    }
}

if ($PureFiles.Count -eq 0) {
    Add-CheckResult -Ok $false -Name 'Zero-Three.js Purity (src/core, src/combat, src/ai & src/stealth)' -Detail 'No .js files found in src/core/, src/combat/, src/ai/, or src/stealth/'
} else {
    $violations = @()
    foreach ($pf in $PureFiles) {
        $cleaned = Remove-JsComments -Source ([System.IO.File]::ReadAllText($pf.FullName))
        $relName = $pf.FullName.Substring($Root.Length + 1) -replace '\\', '/'
        if ($ForbiddenThreeImportRe.IsMatch($cleaned)) {
            $violations += "$relName imports Three.js"
        }
        if ($ForbiddenThreeGlobalRe.IsMatch($cleaned)) {
            $violations += "$relName references window.THREE/globalThis.THREE"
        }
    }

    if ($violations.Count -eq 0) {
        Add-CheckResult -Ok $true -Name 'Zero-Three.js Purity (src/core, src/combat, src/ai & src/stealth)' -Detail "Verified $($PureFiles.Count) pure core/combat/ai/stealth modules have zero Three.js dependency"
    } else {
        Add-CheckResult -Ok $false -Name 'Zero-Three.js Purity (src/core, src/combat, src/ai & src/stealth)' -Detail ($violations -join '; ')
    }
}

# ---------------------------------------------------------------------------
# 5. Live HTTP Dev Server (server.ps1) & ES Module MIME Verification
# ---------------------------------------------------------------------------
$ServerPs1 = Join-Path $Root 'server.ps1'
if (-not (Test-Path -LiteralPath $ServerPs1 -PathType Leaf)) {
    Add-CheckResult -Ok $false -Name 'HTTP Dev Server & JS MIME (server.ps1)' -Detail 'server.ps1 not found on disk'
} else {
    # Find an ephemeral free loopback port
    $probe = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, 0)
    $probe.Start()
    $freePort = ([System.Net.IPEndPoint]$probe.LocalEndpoint).Port
    $probe.Stop()

    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = 'powershell.exe'
    $psi.Arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$ServerPs1`" -BindHost 127.0.0.1 -Port $freePort -Root `"$Root`""
    $psi.WorkingDirectory = $Root
    $psi.UseShellExecute = $false
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.CreateNoWindow = $true

    $proc = New-Object System.Diagnostics.Process
    $proc.StartInfo = $psi

    try {
        [void]$proc.Start()

        # Wait up to 4 seconds for server.ps1 to begin listening
        $ready = $false
        $deadline = (Get-Date).AddSeconds(4)
        while ((Get-Date) -lt $deadline) {
            if ($proc.HasExited) {
                break
            }
            $tcp = New-Object System.Net.Sockets.TcpClient
            try {
                $iar = $tcp.BeginConnect('127.0.0.1', $freePort, $null, $null)
                if ($iar.AsyncWaitHandle.WaitOne(120) -and $tcp.Connected) {
                    $tcp.EndConnect($iar)
                    $ready = $true
                    $tcp.Close()
                    break
                }
            } catch {
                # Retry until deadline
            } finally {
                $tcp.Close()
            }
            Start-Sleep -Milliseconds 60
        }

        if (-not $ready) {
            $errText = ''
            if ($proc.HasExited) {
                $errText = $proc.StandardError.ReadToEnd().Trim()
            }
            Add-CheckResult -Ok $false -Name 'HTTP Dev Server & JS MIME (server.ps1)' -Detail "server.ps1 failed to listen on 127.0.0.1:$freePort. $errText"
        } else {
            $endpoints = @(
                @{ Route = '/'; ExpectJs = $false },
                @{ Route = '/src/main.js'; ExpectJs = $true },
                @{ Route = '/vendor/three/three.module.js'; ExpectJs = $true },
                @{ Route = '/tests/combatLogic.test.html'; ExpectJs = $false }
            )

            $httpErrors = @()
            $verifiedList = @()

            foreach ($ep in $endpoints) {
                $route = $ep.Route
                $url = "http://127.0.0.1:${freePort}${route}"
                try {
                    $resp = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 5
                    $code = [int]$resp.StatusCode
                    $ctype = [string]$resp.Headers['Content-Type']

                    if ($code -ne 200) {
                        $httpErrors += "$route -> HTTP $code (expected 200)"
                        continue
                    }
                    if ($ep.ExpectJs -and ($ctype.ToLowerInvariant() -notlike '*javascript*')) {
                        $httpErrors += "$route -> wrong Content-Type '$ctype' (expected javascript MIME)"
                        continue
                    }
                    $shortMime = ($ctype -split ';')[0].Trim()
                    $verifiedList += "$route [200, $shortMime]"
                } catch {
                    $httpErrors += "$route -> $($_.Exception.Message)"
                }
            }

            if ($httpErrors.Count -eq 0) {
                Add-CheckResult -Ok $true -Name 'HTTP Dev Server & JS MIME (server.ps1)' -Detail ("Verified on 127.0.0.1:${freePort}: " + ($verifiedList -join ', '))
            } else {
                Add-CheckResult -Ok $false -Name 'HTTP Dev Server & JS MIME (server.ps1)' -Detail ($httpErrors -join '; ')
            }
        }
    } finally {
        if ($null -ne $proc -and -not $proc.HasExited) {
            try { $proc.Kill() } catch {}
            try { $proc.WaitForExit(1500) | Out-Null } catch {}
        }
        if ($null -ne $proc) {
            $proc.Dispose()
        }
    }
}

# ---------------------------------------------------------------------------
# Summary Report
# ---------------------------------------------------------------------------
$line = '=' * 78
$dash = '-' * 78
Write-Host $line
Write-Host ' ASHINA (WebGL2) — M0-M3 AUTOMATED PROJECT VERIFICATION REPORT (PowerShell)'
Write-Host $line
foreach ($p in $PassedChecks) {
    Write-Host "  [PASS] $($p.Name): $($p.Detail)" -ForegroundColor Green
}
foreach ($f in $FailedChecks) {
    Write-Host "  [FAIL] $($f.Name): $($f.Detail)" -ForegroundColor Red
}
Write-Host $dash
$totalChecks = $PassedChecks.Count + $FailedChecks.Count
Write-Host "  SUMMARY: $($PassedChecks.Count)/$totalChecks checks passed, $($FailedChecks.Count) failed."
Write-Host $line

if ($FailedChecks.Count -eq 0) {
    exit 0
} else {
    exit 1
}
