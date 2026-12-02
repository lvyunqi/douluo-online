[CmdletBinding()]
param(
    [string]$Commit = 'HEAD',
    [switch]$IncludeServer,
    [ValidateSet('domestic', 'us')]
    [string]$Target
)

$ErrorActionPreference = 'Stop'
$output = $null
Push-Location $PSScriptRoot
try {
    $sha = git rev-parse --verify "$Commit^{commit}"
    if ($LASTEXITCODE -ne 0) { throw 'Unknown Git commit.' }

    function Find-RunFromChecks([string]$Workflow, [string]$Sha) {
        $workflowId = gh api "repos/{owner}/{repo}/actions/workflows/$Workflow" --jq '.id'
        if ($LASTEXITCODE -ne 0) { throw "Cannot identify $Workflow." }
        $urls = gh api "repos/{owner}/{repo}/commits/$Sha/check-runs" --paginate --jq '.check_runs[] | select(.app.slug == "github-actions") | .details_url'
        if ($LASTEXITCODE -ne 0) { throw "Cannot read checks for $Sha." }
        $runIds = $urls | ForEach-Object {
            if ($_ -match '^https://github\.com/[^/]+/[^/]+/actions/runs/([0-9]+)(?:/|$)') {
                [long]$Matches[1]
            }
        } | Sort-Object -Descending -Unique
        foreach ($id in $runIds) {
            $raw = gh api "repos/{owner}/{repo}/actions/runs/$id"
            if ($LASTEXITCODE -ne 0) { throw "Cannot read Actions run $id." }
            $candidate = $raw | ConvertFrom-Json
            if ($candidate.workflow_id -eq $workflowId -and $candidate.head_sha -eq $Sha -and
                $candidate.head_branch -eq 'main' -and $candidate.event -eq 'push') {
                return [pscustomobject]@{ databaseId = $candidate.id; conclusion = $candidate.conclusion }
            }
        }
    }

    function Get-VerifiedArtifact([string]$Workflow, [string]$Artifact, [string]$Destination) {
        $deadline = [DateTime]::UtcNow.AddMinutes(1)
        do {
            $runs = gh run list --workflow $Workflow --branch main --commit $sha --event push --limit 8 --json databaseId,conclusion,headSha
            if ($LASTEXITCODE -ne 0) { throw "Cannot query $Workflow." }
            $run = ($runs | ConvertFrom-Json) | Where-Object { $_.headSha -eq $sha } | Select-Object -First 1
            if (!$run) { $run = Find-RunFromChecks $Workflow $sha }
            if (!$run) { Start-Sleep -Seconds 3 }
        } until ($run -or [DateTime]::UtcNow -ge $deadline)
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
    $publishRoot = Join-Path $PSScriptRoot 'target/publish'
    $output = Join-Path $publishRoot ([guid]::NewGuid().ToString('N'))
    $dist = Join-Path $output 'web'
    Get-VerifiedArtifact 'world-web.yml' 'douluo-world-web' $dist
    if ((Get-Content -LiteralPath (Join-Path $dist 'COMMIT')) -ne $sha) {
        throw 'The web artifact commit does not match the requested commit.'
    }
    $parameters = @{ Action = 'deploy-web'; ReleaseId = $release; DistPath = $dist }
    if ($Target) { $parameters.Target = $Target }
    if ($IncludeServer) {
        $serverDir = Join-Path $output 'server'
        Get-VerifiedArtifact 'rust-ci.yml' 'demo-server-linux' $serverDir
        $parameters.ServerPath = Join-Path $serverDir 'demo-server'
        $gmPackage = git ls-tree -r --name-only $sha -- apps/gm/package.json
        if ($LASTEXITCODE -ne 0) { throw 'Cannot inspect GM support for this commit.' }
        if ($gmPackage) {
            $gmDist = Join-Path $output 'gm'
            Get-VerifiedArtifact 'rust-ci.yml' 'douluo-gm-web' $gmDist
            $parameters.GmDistPath = $gmDist
        }
    }
    & .\scripts\Invoke-DouluoServer.ps1 @parameters
    $live = Invoke-RestMethod -Uri 'https://douluo.mryunqi.com/COMMIT' -TimeoutSec 10
    if ($live.Trim() -ne $sha) { throw 'Public web endpoint is serving a different commit.' }
    Invoke-RestMethod -Uri 'https://douluo.mryunqi.com/asset-lab/' -TimeoutSec 10 | Out-Null
    $health = Invoke-RestMethod -Uri 'https://dapi.mryunqi.com/health' -TimeoutSec 10
    if ($health.Trim() -ne 'ok') { throw 'Public API health check failed.' }
    Write-Output "Public deployment verified: $sha"
}
finally {
    if ($output -and (Test-Path -LiteralPath $output)) {
        $resolvedOutput = (Resolve-Path -LiteralPath $output).ProviderPath
        $resolvedRoot = (Resolve-Path -LiteralPath $publishRoot).ProviderPath.TrimEnd('\', '/')
        if ((Split-Path -Parent $resolvedOutput) -eq $resolvedRoot -and
            (Split-Path -Leaf $resolvedOutput) -match '^[0-9a-f]{32}$') {
            Remove-Item -LiteralPath $resolvedOutput -Recurse -Force
        }
    }
    Pop-Location
}
