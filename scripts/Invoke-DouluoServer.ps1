[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [ValidateSet('inventory', 'status', 'health', 'diagnose', 'deploy-web', 'rollback')]
    [string]$Action,
    [ValidateSet('domestic', 'us')]
    [string]$Target,
    [string]$DistPath = (Join-Path $PSScriptRoot '..\apps\web\dist'),
    [string]$ServerPath,
    [string]$GmDistPath,
    [string]$ReleaseId,
    [string]$TargetRelease,
    [switch]$BuildWeb
)

$ErrorActionPreference = 'Stop'
$profileDirectory = Join-Path $env:USERPROFILE '.codex\douluo-server'
$domesticDirectory = Join-Path $profileDirectory 'domestic'
if ($Target -eq 'domestic' -or (-not $Target -and (Test-Path -LiteralPath (Join-Path $domesticDirectory 'profile.json') -PathType Leaf))) {
    $profileDirectory = $domesticDirectory
}
$profilePath = Join-Path $profileDirectory 'profile.json'
$credentialPath = Join-Path $profileDirectory 'credential.xml'
$pythonPath = Join-Path $env:USERPROFILE '.codex\dependencies\acmecore-test-server-ops'
$pythonScript = Join-Path $PSScriptRoot 'douluo_server.py'

if (-not (Test-Path -LiteralPath $profilePath -PathType Leaf) -or
    -not (Test-Path -LiteralPath $credentialPath -PathType Leaf)) {
    throw 'The Douluo server profile is not configured. Run Initialize-DouluoServerCredential.ps1 first.'
}
if (-not (Test-Path -LiteralPath $pythonScript -PathType Leaf)) {
    throw 'The Douluo server helper is missing.'
}

$profile = Get-Content -LiteralPath $profilePath -Raw | ConvertFrom-Json
$credential = Import-Clixml -LiteralPath $credentialPath
if ($profile.username -ne $credential.UserName) {
    throw 'The stored server profile and encrypted credential do not match.'
}

if ($Action -eq 'deploy-web') {
    if ($BuildWeb) {
        $webRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\apps\web')).ProviderPath
        Push-Location $webRoot
        try {
            $env:TEMP = Join-Path $PSScriptRoot '..\target\npm-temp'
            $env:TMP = $env:TEMP
            New-Item -ItemType Directory -Force -Path $env:TEMP | Out-Null
            & npm run build
            if ($LASTEXITCODE -ne 0) {
                throw 'The web build failed.'
            }
        }
        finally {
            Pop-Location
        }
    }
    $DistPath = (Resolve-Path -LiteralPath $DistPath -ErrorAction Stop).ProviderPath
    if (-not (Test-Path -LiteralPath (Join-Path $DistPath 'index.html') -PathType Leaf)) {
        throw 'The web dist directory does not contain index.html.'
    }
    if ($ServerPath) {
        $ServerPath = (Resolve-Path -LiteralPath $ServerPath -ErrorAction Stop).ProviderPath
        if (-not (Test-Path -LiteralPath $ServerPath -PathType Leaf)) {
            throw 'The CI server artifact is missing.'
        }
    }
    if ($GmDistPath) {
        $GmDistPath = (Resolve-Path -LiteralPath $GmDistPath -ErrorAction Stop).ProviderPath
        if (-not (Test-Path -LiteralPath (Join-Path $GmDistPath 'index.html') -PathType Leaf)) {
            throw 'The GM web dist directory does not contain index.html.'
        }
    }
}

if ($TargetRelease -and $TargetRelease -notmatch '^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$') {
    throw 'The target release contains unsupported characters.'
}
if ($ReleaseId -and $ReleaseId -notmatch '^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$') {
    throw 'The release ID contains unsupported characters.'
}

$python = Get-Command python -ErrorAction Stop
$payload = @{
    action = $Action
    host = [string]$profile.host
    port = [int]$profile.port
    username = [string]$credential.UserName
    password = $credential.GetNetworkCredential().Password
    deployment_root = [string]$profile.deployment_root
    service = [string]$profile.service
    known_hosts = [string]$profile.known_hosts
    paramiko_path = $pythonPath
    dist_path = if ($DistPath) { [string]$DistPath } else { $null }
    server_path = if ($ServerPath) { [string]$ServerPath } else { $null }
    gm_dist_path = if ($GmDistPath) { [string]$GmDistPath } else { $null }
    release_id = if ($ReleaseId) { $ReleaseId } else { $null }
    target_release = if ($TargetRelease) { $TargetRelease } else { $null }
} | ConvertTo-Json -Compress -Depth 5

try {
    $payload | & $python.Source $pythonScript
    if ($LASTEXITCODE -ne 0) {
        throw 'The Douluo server operation failed.'
    }
}
finally {
    $payload = $null
    $credential = $null
    $profile = $null
}
