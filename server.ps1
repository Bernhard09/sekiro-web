<#
.SYNOPSIS
  Native Windows PowerShell 5.1 local HTTP server for Ashina — Shadows Die Twice (WebGL2).
  Uses System.Net.HttpListener on http://127.0.0.1:<Port>/ with explicit ES Module MIME
  types (.js/.mjs -> application/javascript; charset=utf-8) and Cache-Control: no-store.
#>
[CmdletBinding()]
param(
    [string]$BindHost = '127.0.0.1',
    [int]$Port = 8080,
    [string]$Root = ''
)

$ErrorActionPreference = 'Stop'

if ([string]::IsNullOrWhiteSpace($Root)) {
    $Root = Split-Path -Parent $MyInvocation.MyCommand.Path
}
$RootFull = [System.IO.Path]::GetFullPath($Root).TrimEnd('\')

$MimeMap = @{
    '.js'   = 'application/javascript; charset=utf-8'
    '.mjs'  = 'application/javascript; charset=utf-8'
    '.html' = 'text/html; charset=utf-8'
    '.htm'  = 'text/html; charset=utf-8'
    '.css'  = 'text/css; charset=utf-8'
    '.json' = 'application/json; charset=utf-8'
    '.wasm' = 'application/wasm'
    '.svg'  = 'image/svg+xml'
    '.png'  = 'image/png'
    '.jpg'  = 'image/jpeg'
    '.jpeg' = 'image/jpeg'
    '.webp' = 'image/webp'
    '.ico'  = 'image/x-icon'
    '.md'   = 'text/markdown; charset=utf-8'
    '.txt'  = 'text/plain; charset=utf-8'
}

$Prefix = "http://${BindHost}:${Port}/"
$Listener = New-Object System.Net.HttpListener
$Listener.Prefixes.Add($Prefix)
$Listener.Start()

Write-Host "Serving Ashina (WebGL2) at $Prefix (root: $RootFull)"
Write-Host "Press Ctrl+C to stop."

try {
    $contextTask = $Listener.GetContextAsync()
    while ($Listener.IsListening) {
        if (-not $contextTask.Wait(250)) {
            continue
        }

        $ctx = $contextTask.Result
        $contextTask = $Listener.GetContextAsync()

        $req = $ctx.Request
        $res = $ctx.Response

        try {
            $res.Headers['Cache-Control'] = 'no-store'

            $rawPath = [System.Uri]::UnescapeDataString($req.Url.AbsolutePath)
            if ([string]::IsNullOrEmpty($rawPath) -or $rawPath -eq '/') {
                $rawPath = '/index.html'
            } elseif ($rawPath.EndsWith('/')) {
                $rawPath = $rawPath + 'index.html'
            }

            $relPath = $rawPath.TrimStart('/') -replace '/', '\'
            $candidate = [System.IO.Path]::GetFullPath((Join-Path $RootFull $relPath))

            # Prevent path traversal outside workspace root
            $isInsideRoot = ($candidate -eq $RootFull) -or $candidate.StartsWith($RootFull + '\', [System.StringComparison]::OrdinalIgnoreCase)

            if (-not $isInsideRoot -or -not (Test-Path -LiteralPath $candidate -PathType Leaf)) {
                $res.StatusCode = 404
                $res.ContentType = 'text/plain; charset=utf-8'
                $notFoundBytes = [System.Text.Encoding]::UTF8.GetBytes("404 Not Found: $rawPath")
                $res.ContentLength64 = $notFoundBytes.Length
                if ($req.HttpMethod -ne 'HEAD') {
                    $res.OutputStream.Write($notFoundBytes, 0, $notFoundBytes.Length)
                }
                Write-Host "404 $($req.HttpMethod) $rawPath"
                continue
            }

            $ext = [System.IO.Path]::GetExtension($candidate).ToLowerInvariant()
            $contentType = if ($MimeMap.ContainsKey($ext)) { $MimeMap[$ext] } else { 'application/octet-stream' }
            $bytes = [System.IO.File]::ReadAllBytes($candidate)

            $res.StatusCode = 200
            $res.ContentType = $contentType
            $res.ContentLength64 = $bytes.Length
            if ($req.HttpMethod -ne 'HEAD') {
                $res.OutputStream.Write($bytes, 0, $bytes.Length)
            }
            Write-Host "200 $($req.HttpMethod) $rawPath ($contentType)"
        } catch {
            try {
                $res.StatusCode = 500
                $res.ContentType = 'text/plain; charset=utf-8'
                $errBytes = [System.Text.Encoding]::UTF8.GetBytes("500 Internal Server Error")
                $res.ContentLength64 = $errBytes.Length
                $res.OutputStream.Write($errBytes, 0, $errBytes.Length)
            } catch {
                # Ignore broken client pipe
            }
        } finally {
            try { $res.OutputStream.Close() } catch {}
            try { $res.Close() } catch {}
        }
    }
} finally {
    if ($Listener.IsListening) {
        $Listener.Stop()
    }
    $Listener.Close()
    Write-Host "Server stopped."
}
