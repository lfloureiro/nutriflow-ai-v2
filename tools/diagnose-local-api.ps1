#requires -Version 5.1
<#
.SYNOPSIS
  Read-only Windows diagnostics for an apparently healthy NutriFlow API whose
  weekly proposal returns HTTP 500 but managed logs are not updating.
.DESCRIPTION
  Checks HTTP health through API and Vite, the tracked process tree, file
  timestamps, and PostgreSQL wait/advisory-lock metadata. Does not stop services,
  run migrations, generate proposals or print family data.
#>
[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$statePath = Join-Path $root '.nutriflow-local\deployment.json'

Write-Host '=== NutriFlow local API diagnosis (read-only) ==='
if (-not (Test-Path $statePath)) {
    throw ('No local deployment state: ' + $statePath)
}
$state = Get-Content $statePath -Raw | ConvertFrom-Json
Write-Host ('State revision: ' + [string]$state.revision)
Write-Host ('Tracked API PID: ' + [string]$state.api.pid)
Write-Host ('Tracked Vite PID: ' + [string]$state.web.pid)

foreach ($target in @(
    @{Name='Direct API'; Url='http://127.0.0.1:8000/api/health'},
    @{Name='Vite proxy'; Url='http://127.0.0.1:5173/api/health'}
)) {
    try {
        $health = Invoke-RestMethod -Uri $target.Url -TimeoutSec 8
        Write-Host ($target.Name + ': ' + ($health | ConvertTo-Json -Compress -Depth 3))
    } catch {
        Write-Warning ($target.Name + ': ' + $_.Exception.Message)
    }
}

Write-Host '=== Tracked launcher / child / local Uvicorn processes ==='
$expectedPath = (Join-Path $root '.venv\Scripts\python.exe').ToLowerInvariant()
$all = @(Get-CimInstance Win32_Process -ErrorAction Stop)
$related = @($all | Where-Object {
    $cmd = [string]$_.CommandLine
    $path = $cmd.Replace('/', '\').ToLowerInvariant()
    $isOurPython = [string]$_.Name -ieq 'python.exe' -and (
        $path.Contains($expectedPath) -or
        [int]$_.ProcessId -eq [int]$state.api.pid -or
        [int]$_.ParentProcessId -eq [int]$state.api.pid
    )
    $isOurVite = [string]$_.Name -ieq 'node.exe' -and (
        [int]$_.ProcessId -eq [int]$state.web.pid -or
        ($path.Contains($root.ToLowerInvariant()) -and $path.Contains('vite'))
    )
    $isOurPython -or $isOurVite
} | Sort-Object CreationDate, ProcessId)
if ($related.Count -eq 0) {
    Write-Host 'No related Python/Node processes identified.'
}
foreach ($item in $related) {
    $cmd = [string]$item.CommandLine
    $entrypoint = if ($cmd -match 'uvicorn\s+app[.]main:app') {
        'uvicorn app.main:app'
    } elseif ($cmd -match 'vite[\\/]+bin[\\/]+vite[.]js') {
        'vite.js'
    } else {
        'other NutriFlow launch'
    }
    $port = if ($cmd -match '--port\s+(\d+)') { $Matches[1] } else { '-' }
    Write-Host ('PID=' + $item.ProcessId +
        ' PPID=' + $item.ParentProcessId +
        ' created=' + ([datetime]$item.CreationDate).ToString('s') +
        ' exe=' + $item.Name +
        ' entry=' + $entrypoint +
        ' port=' + $port)
}

Write-Host '=== API TCP observations ==='
try {
    $rows = @(Get-NetTCPConnection -LocalPort 8000 -State Listen -ErrorAction SilentlyContinue)
    foreach ($row in $rows) {
        Write-Host ('Get-NetTCPConnection: ' + $row.LocalAddress +
            ':' + $row.LocalPort + ' PID=' + $row.OwningProcess)
    }
    if ($rows.Count -eq 0) { Write-Host 'Get-NetTCPConnection: no listening rows.' }
} catch {
    Write-Warning ('TCP query failed: ' + $_.Exception.Message)
}
& netstat.exe -ano -p tcp |
    Select-String '^\s*TCP\s+127[.]0[.]0[.]1:8000\s+127[.]0[.]0[.]1:0\s+LISTENING\s+' |
    ForEach-Object { Write-Host ([string]$_) }

Write-Host '=== Managed log timestamps ==='
$logDir = Join-Path $root '.nutriflow-local'
foreach ($name in @('api.err.log','api.out.log')) {
    $path = Join-Path $logDir $name
    if (Test-Path $path) {
        $file = Get-Item $path
        Write-Host ($name + ' UTC=' + $file.LastWriteTimeUtc.ToString('o') +
            ' bytes=' + $file.Length)
    }
}

Write-Host '=== PostgreSQL client waits (no SQL text or family data) ==='
$docker = Get-Command docker -ErrorAction SilentlyContinue
if ($docker) {
    $activitySql = "SELECT pid, state, wait_event_type, wait_event, EXTRACT(EPOCH FROM (now() - COALESCE(xact_start, query_start, backend_start)))::int AS seconds FROM pg_stat_activity WHERE datname=current_database() AND backend_type='client backend' ORDER BY pid;"
    $lockSql = "SELECT pid, mode, granted FROM pg_locks WHERE locktype='advisory' ORDER BY pid;"
    & $docker.Source exec nutriflow-v2-db psql -X -U nutriflow -d nutriflow -P pager=off -c $activitySql
    if ($LASTEXITCODE -ne 0) { Write-Warning 'PostgreSQL process query was not available.' }
    & $docker.Source exec nutriflow-v2-db psql -X -U nutriflow -d nutriflow -P pager=off -c $lockSql
    if ($LASTEXITCODE -ne 0) { Write-Warning 'PostgreSQL advisory lock query was not available.' }
} else {
    Write-Warning 'Docker executable not found. PostgreSQL inspection skipped.'
}
Write-Host '=== End of read-only diagnosis ==='
