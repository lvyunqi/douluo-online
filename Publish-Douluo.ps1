[CmdletBinding()]
param(
    [string]$Commit = 'HEAD',
    [switch]$IncludeServer
)

$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    $sha = git rev-parse --verify "$Commit^{commit}"
    if ($LASTEXITCODE -ne 0) { throw 'Unknown Git commit.' }

    function Get-VerifiedArtifact([string]$Workflow, [string]$Artifact, [string]$Destination) {
        $runs = gh run list --workflow $Workflow --branch main --commit $sha --event push --limit 8 --json databaseId,conclusion,headSha
        if ($LASTEXITCODE -ne 0) { throw "Cannot query $Workflow." }
        $run = ($runs | ConvertFrom-Json) | Where-Object { $_.headSha -eq $sha } | Select-Object -First 1
        if (!$run) { throw "No main-branch run for $sha in $Workflow." }
        if (!$run.conclusion) {
            gh run watch $run.databaseId --exit-status --interval 5
            if ($LASTEXITCODE -ne 0) { throw "$Workflow failed." }
        } elseif ($run.conclusion -ne 'success') {
            throw "$Workflow finished with $($run.conclusion)."
        }
        gh run download $run.databaseId -n $Artifact -D $Destination
        if ($LASTEXITCODE -ne 0) { throw "Cannot download $Artifact." }
    }

    $release = "ci-world-$($sha.Substring(0, 10))"
    $output = Join-Path $PSScriptRoot "target/publish/$release"
    $dist = Join-Path $output 'web'
    Get-VerifiedArtifact 'world-web.yml' 'douluo-world-web' $dist
    if ((Get-Content -LiteralPath (Join-Path $dist 'COMMIT')) -ne $sha) {
        throw 'The web artifact commit does not match the requested commit.'
    }
    $parameters = @{ Action = 'deploy-web'; ReleaseId = $release; DistPath = $dist }
    if ($IncludeServer) {
        $serverDir = Join-Path $output 'server'
        Get-VerifiedArtifact 'rust-ci.yml' 'demo-server-linux' $serverDir
        $parameters.ServerPath = Join-Path $serverDir 'demo-server'
    }
    & .\scripts\Invoke-DouluoServer.ps1 @parameters
    $live = Invoke-RestMethod -Uri 'https://douluo.mryunqi.com/COMMIT' -TimeoutSec 10
    if ($live.Trim() -ne $sha) { throw 'Public web endpoint is serving a different commit.' }
    $health = Invoke-RestMethod -Uri 'https://dapi.mryunqi.com/health' -TimeoutSec 10
    if ($health.Trim() -ne 'ok') { throw 'Public API health check failed.' }
    Write-Output "Public deployment verified: $sha"
}
finally {
    Pop-Location
}
