$ErrorActionPreference='Stop'
$ctx=& (Join-Path $PSScriptRoot 'kube-context.ps1')
$folder=New-Item -ItemType Directory -Path (Join-Path $PSScriptRoot '_backup/ballots') -Force
$file=Join-Path $folder.FullName ("votes-"+(Get-Date -Format 'yyyyMMdd-HHmmss')+".db")
if (Test-Path -LiteralPath $file) { throw 'Snapshot exists' }
$data=Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'backup.cjs') | kubectl --context $ctx -n wakal-awards exec -i deployment/wakal -- node -
if ($LASTEXITCODE -ne 0 -or !$data){throw 'Backup failed'}
[IO.File]::WriteAllBytes($file,[Convert]::FromBase64String($data))
Write-Output $file
