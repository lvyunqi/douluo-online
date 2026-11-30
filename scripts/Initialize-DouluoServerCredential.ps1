[CmdletBinding()]
param(
    [string]$SourceFile,
    [switch]$ReuseAcmeCoreCredential,
    [switch]$Replace,
    [ValidateRange(0, 65535)]
    [int]$Port = 0
)

$ErrorActionPreference = 'Stop'
$profileDirectory = Join-Path $env:USERPROFILE '.codex\douluo-server'
$profilePath = Join-Path $profileDirectory 'profile.json'
$credentialPath = Join-Path $profileDirectory 'credential.xml'
$pinnedHostsPath = Join-Path $profileDirectory 'known_hosts'

if ($ReuseAcmeCoreCredential -and $SourceFile) {
    throw 'Choose either the existing AcmeCore credential or a source file.'
}
if (-not $ReuseAcmeCoreCredential -and -not $SourceFile) {
    throw 'Provide -SourceFile or select -ReuseAcmeCoreCredential.'
}
if ($SourceFile -and -not (Test-Path -LiteralPath $SourceFile -PathType Leaf)) {
    throw 'The deployment note was not found.'
}
if ((Test-Path -LiteralPath $credentialPath -PathType Leaf) -and -not $Replace) {
    throw 'A Douluo server credential already exists. Use -Replace only to repair or rotate the local credential.'
}

$credential = $null
$securePassword = $null
$sourceCredential = $null
$sourceProfile = $null
$serverHost = $null
$username = $null
$password = $null
$knownHostsSource = $null
$serverPort = $Port

try {
    if ($ReuseAcmeCoreCredential) {
        $acmeDirectory = Join-Path $env:USERPROFILE '.codex\acmecore-test-server'
        $acmeProfilePath = Join-Path $acmeDirectory 'profile.json'
        $acmeCredentialPath = Join-Path $acmeDirectory 'credential.xml'
        $knownHostsSource = Join-Path $acmeDirectory 'known_hosts'
        if (-not (Test-Path -LiteralPath $acmeProfilePath -PathType Leaf) -or
            -not (Test-Path -LiteralPath $acmeCredentialPath -PathType Leaf) -or
            -not (Test-Path -LiteralPath $knownHostsSource -PathType Leaf)) {
            throw 'The configured AcmeCore server profile or its host-key pin is missing.'
        }

        $sourceProfile = Get-Content -LiteralPath $acmeProfilePath -Raw | ConvertFrom-Json
        $sourceCredential = Import-Clixml -LiteralPath $acmeCredentialPath
        $serverHost = [string]$sourceProfile.host
        $username = [string]$sourceCredential.UserName
        $serverPort = [int]$sourceProfile.port
        if ($Port -and $Port -ne $serverPort) {
            throw 'The requested port does not match the configured AcmeCore server.'
        }
        if ($sourceProfile.credential_user -ne $username) {
            throw 'The AcmeCore server profile and encrypted credential do not match.'
        }
        if ((Test-Path -LiteralPath $profilePath -PathType Leaf)) {
            $existingProfile = Get-Content -LiteralPath $profilePath -Raw | ConvertFrom-Json
            if ($existingProfile.host -ne $serverHost -or $existingProfile.username -ne $username -or
                $existingProfile.port -ne $serverPort) {
                throw 'The Douluo profile targets a different server or account.'
            }
        }
        $credential = $sourceCredential
    }
    else {
        if ($Port -eq 0) {
            $serverPort = 22
        }
        else {
            $serverPort = $Port
        }

        # Select the primary test-host record explicitly. Never use the backup record by position.
        $noteLines = Get-Content -LiteralPath $SourceFile
        $line = $noteLines | Where-Object { $_ -match '业务测试usa\s*（主）' } | Select-Object -First 1
        $hostMatch = [regex]::Match($line, '(?<![0-9.])(?:[0-9]{1,3}\.){3}[0-9]{1,3}(?![0-9.])')
        $userMatch = [regex]::Match($line, '账号\s*[:：]\s*(?<user>\S+)')
        $passwordMatch = [regex]::Match($line, '密码\s*[:：]\s*(?<password>\S+)')
        if (-not ($hostMatch.Success -and $userMatch.Success -and $passwordMatch.Success)) {
            throw 'The deployment note does not contain a complete primary test-host record.'
        }

        $serverHost = $hostMatch.Value
        $username = $userMatch.Groups['user'].Value
        $password = $passwordMatch.Groups['password'].Value
        $knownHostsSource = Join-Path $env:USERPROFILE '.ssh\known_hosts'
        if ($username -notmatch '^[A-Za-z0-9._-]{1,32}$' -or
            $password.Length -eq 0 -or $password.Length -gt 512) {
            throw 'The server account fields are outside the supported format.'
        }
        $securePassword = ConvertTo-SecureString -String $password -AsPlainText -Force
        $credential = [pscredential]::new($username, $securePassword)
    }

    if ($serverHost -notmatch '^(?:(?:[0-9]{1,3}\.){3}[0-9]{1,3}|[A-Za-z0-9.-]+)$' -or
        $username -notmatch '^[A-Za-z0-9._-]{1,32}$' -or
        $serverPort -lt 1 -or $serverPort -gt 65535) {
        throw 'The server target is outside the supported format.'
    }

    $knownHostName = if ($serverPort -eq 22) { $serverHost } else { "[$serverHost]:$serverPort" }
    $entries = @(& ssh-keygen -F $knownHostName -f $knownHostsSource 2>$null)
    if ($LASTEXITCODE -ne 0) {
        throw 'The server has no previously trusted host key. Verify it out of band before setup.'
    }
    $pinnedEntries = @($entries | Where-Object { $_ -and -not $_.StartsWith('#') })
    if ($pinnedEntries.Count -eq 0) {
        throw 'The trusted host-key lookup returned no usable key entries.'
    }

    New-Item -ItemType Directory -Force -Path $profileDirectory | Out-Null
    $acl = [System.Security.AccessControl.DirectorySecurity]::new()
    $acl.SetAccessRuleProtection($true, $false)
    $userSid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User
    $systemSid = [System.Security.Principal.SecurityIdentifier]::new('S-1-5-18')
    foreach ($sid in @($userSid, $systemSid)) {
        $rule = [System.Security.AccessControl.FileSystemAccessRule]::new(
            $sid,
            'FullControl',
            'ContainerInherit,ObjectInherit',
            'None',
            'Allow'
        )
        [void]$acl.AddAccessRule($rule)
    }
    Set-Acl -LiteralPath $profileDirectory -AclObject $acl

    $profile = [ordered]@{
        host = $serverHost
        port = $serverPort
        username = $username
        deployment_root = '/www/wwwroot/game/douluo-online'
        service = 'douluo-online.service'
        known_hosts = $pinnedHostsPath
    }
    $profile | ConvertTo-Json -Depth 3 | Set-Content -LiteralPath $profilePath -Encoding utf8
    $credential | Export-Clixml -LiteralPath $credentialPath
    $pinnedEntries | Set-Content -LiteralPath $pinnedHostsPath -Encoding ascii

    Write-Output 'Douluo server credential initialized for the current Windows user.'
}
finally {
    $password = $null
    $securePassword = $null
    $credential = $null
    $sourceCredential = $null
    $sourceProfile = $null
    $noteLines = $null
    $line = $null
    $entries = $null
    $pinnedEntries = $null
}
