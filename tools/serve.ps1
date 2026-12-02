param(
    [ValidateRange(1,65535)][int]$Port = 4173,
    [switch]$NoBrowser
)
$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
$webRoot = [IO.Path]::GetFullPath((Join-Path $project 'public'))
$utf8 = New-Object Text.UTF8Encoding($false)
$ascii = [Text.Encoding]::ASCII
$mime = @{
    '.html'='text/html; charset=utf-8'; '.js'='text/javascript; charset=utf-8'
    '.css'='text/css; charset=utf-8'; '.json'='application/json; charset=utf-8'
    '.geojson'='application/geo+json; charset=utf-8'; '.bin'='application/octet-stream'
    '.txt'='text/plain; charset=utf-8'; '.md'='text/plain; charset=utf-8'
    '.jpg'='image/jpeg'; '.jpeg'='image/jpeg'; '.png'='image/png'; '.webp'='image/webp'
    '.svg'='image/svg+xml'; '.ico'='image/x-icon'; '.glb'='model/gltf-binary'; '.zip'='application/zip'
}
$panoKey = $env:BAIDU_MAP_AK
$config = Join-Path $project '.env'
if (-not $panoKey -and [IO.File]::Exists($config)) {
    foreach ($line in [IO.File]::ReadAllLines($config,$utf8)) {
        if ($line -match '^\s*BAIDU_MAP_AK\s*=\s*(.*)$') {
            $panoKey = $Matches[1].Trim().Trim('"').Trim("'")
            break
        }
    }
}

function Write-Reply($stream, [string]$status, [string]$contentType, [byte[]]$body, [bool]$headOnly) {
    $headers = "HTTP/1.1 $status`r`nContent-Type: $contentType`r`nContent-Length: $($body.Length)`r`nCache-Control: no-store`r`nX-Content-Type-Options: nosniff`r`nConnection: close`r`n`r`n"
    $headerBytes = $ascii.GetBytes($headers)
    $stream.Write($headerBytes,0,$headerBytes.Length)
    if (-not $headOnly -and $body.Length -gt 0) { $stream.Write($body,0,$body.Length) }
}

function Send-FileOrSettings($stream, [string]$headers) {
    $lines = $headers -split "`r`n"
    if ($lines[0] -notmatch '^(\S+) (/\S*) HTTP/1\.[01]$') {
        Write-Reply $stream '400 Bad Request' 'text/plain' @() $false
        return
    }
    $method,$resource = $Matches[1],$Matches[2]
    if ($method -notin 'GET','HEAD') {
        Write-Reply $stream '405 Method Not Allowed' 'text/plain' @() $false
        return
    }
    $headOnly = $method -eq 'HEAD'
    if (-not ($lines -match ('^Host:\s*(127\.0\.0\.1|localhost):'+$Port+'\s*$'))) {
        Write-Reply $stream '400 Bad Request' 'text/plain' @() $headOnly
        return
    }
    $path = [Uri]::UnescapeDataString(($resource -split '\?',2)[0])
    if ($path -eq '/local-settings') {
        $photoDir = Join-Path $webRoot 'data/user-photos'
        $photos = @()
        if ([IO.Directory]::Exists($photoDir)) {
            $photos = @(Get-ChildItem -LiteralPath $photoDir -File | Where-Object { $_.Extension -in '.jpg','.jpeg','.png','.webp' } | ForEach-Object { $_.Name })
        }
        $settings = ConvertTo-Json -Compress -InputObject @{panoKey=[string]$panoKey; photos=$photos}
        Write-Reply $stream '200 OK' 'application/json; charset=utf-8' ($utf8.GetBytes($settings)) $headOnly
        return
    }
    if ($path -eq '/') { $path='/index.html' }
    $pieces = $path.Substring(1).Split('/')
    $resolved = $webRoot
    foreach ($piece in $pieces) {
        if (-not $piece -or $piece.StartsWith('.') -or $piece.EndsWith('.') -or $piece.EndsWith(' ') -or
            $piece.IndexOfAny([IO.Path]::GetInvalidFileNameChars()) -ge 0 -or
            $piece -match '^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(\.|$)') {
            Write-Reply $stream '404 Not Found' 'text/plain' @() $headOnly
            return
        }
        $resolved = [IO.Path]::Combine($resolved,$piece)
        if (-not (Test-Path -LiteralPath $resolved) -or
            ([IO.File]::GetAttributes($resolved) -band [IO.FileAttributes]::ReparsePoint)) {
            Write-Reply $stream '404 Not Found' 'text/plain' @() $headOnly
            return
        }
    }
    $type = $mime[[IO.Path]::GetExtension($resolved)]
    if (-not $type -or -not [IO.File]::Exists($resolved)) {
        Write-Reply $stream '404 Not Found' 'text/plain' @() $headOnly
        return
    }
    Write-Reply $stream '200 OK' $type ([IO.File]::ReadAllBytes($resolved)) $headOnly
}

if (-not $PSBoundParameters.ContainsKey('Port') -and $env:LUJIAZUI_PORT) {
    $Port = [int]$env:LUJIAZUI_PORT
    if ($Port -lt 1 -or $Port -gt 65535) { throw '端口应在 1 至 65535 之间。' }
}
while ($true) {
    $listener = New-Object Net.Sockets.TcpListener([Net.IPAddress]::Loopback,$Port)
    try { $listener.Start(); break }
    catch [Net.Sockets.SocketException] {
        $listener.Stop()
        if ($_.Exception.SocketErrorCode -ne 'AddressAlreadyInUse' -or $Port -ge 65535) { throw }
        $Port++
    }
}
$address = "http://127.0.0.1:$Port/"
Write-Host "陆家嘴认路已启动  $address"
Write-Host "游玩时请保留这个窗口，退出时可关闭。"
if (-not $NoBrowser -and $env:LUJIAZUI_NO_OPEN -ne '1') { Start-Process $address }
$waiting = New-Object Collections.ArrayList
try {
    while ($true) {
        # 浏览器可能预先连上多个空闲连接。先处理有数据的连接，避免空闲连接拖住资源加载。
        while ($listener.Pending() -and $waiting.Count -lt 32) {
            $client = $listener.AcceptTcpClient()
            $client.SendTimeout = 3000
            [void]$waiting.Add(@{client=$client; stream=$client.GetStream(); buffer=(New-Object IO.MemoryStream); since=[DateTime]::UtcNow})
        }
        foreach ($entry in $waiting.ToArray()) {
            $done = $false
            try {
                if (([DateTime]::UtcNow - $entry.since).TotalSeconds -gt 5) { $done=$true }
                elseif ($entry.stream.DataAvailable) {
                    $block = New-Object byte[] 2048
                    $count = $entry.stream.Read($block,0,$block.Length)
                    $entry.buffer.Write($block,0,$count)
                    if ($entry.buffer.Length -gt 8192) {
                        Write-Reply $entry.stream '431 Request Header Fields Too Large' 'text/plain' @() $false
                        $done=$true
                    } else {
                        $headers = $ascii.GetString($entry.buffer.GetBuffer(),0,[int]$entry.buffer.Length)
                        if ($headers.Contains("`r`n`r`n")) {
                            Send-FileOrSettings $entry.stream $headers
                            $done=$true
                        }
                    }
                }
            } catch { $done=$true }
            if ($done) { $entry.client.Close(); $entry.buffer.Dispose(); $waiting.Remove($entry) }
        }
        Start-Sleep -Milliseconds 5
    }
} finally {
    $listener.Stop()
    foreach ($entry in $waiting) { $entry.client.Close(); $entry.buffer.Dispose() }
}
