# Local access for the organizer. This never prints or stores the admin key.
[CmdletBinding()]
param([switch]$NoClipboard)
$ErrorActionPreference = 'Stop'
$context = & (Join-Path $PSScriptRoot 'kube-context.ps1')
$arguments = @('--context',$context,'-n','wakal-awards','port-forward','service/wakal-admin-web','18089:8081','--address','127.0.0.1')
$address = 'http://127.0.0.1:18089'
$listener = Get-NetTCPConnection -State Listen -LocalPort 18089 -ErrorAction SilentlyContinue
if ($listener) {
  $owner = Get-CimInstance Win32_Process -Filter "ProcessId=$($listener.OwningProcess)"
  if ($owner.Name -ne 'kubectl.exe' -or !$owner.CommandLine.EndsWith(($arguments -join ' ')) -or $listener.LocalAddress -ne '127.0.0.1') {
    throw 'Port 18089 is busy. No credentials copied.'
  }
  $tunnel = Get-Process -Id $owner.ProcessId
} else {
  $tunnel = Start-Process -FilePath (Get-Command kubectl.exe).Source -ArgumentList $arguments -PassThru -WindowStyle Hidden
}
for ($i=0; $i -lt 22; $i++) {
  if ($tunnel.HasExited) {throw 'Cannot connect to the cluster. Check your Kubernetes login.'}
  try {
    $ready = (Invoke-RestMethod "$address/healthz" -TimeoutSec 3 -MaximumRedirection 0).ok
    if ($ready -eq 1) {break}
  } catch {}
  Start-Sleep -Milliseconds 600
}
if (!$ready -or $tunnel.HasExited -or (Get-NetTCPConnection -LocalAddress 127.0.0.1 -LocalPort 18089 -State Listen).OwningProcess -ne $tunnel.Id) {
  throw 'The administrator site did not respond. No credentials copied.'
}
if (!$NoClipboard) { & (Join-Path $PSScriptRoot 'copy-admin-key.ps1') }
Write-Output "Wakal Awards admin: $address/ (kubectl PID $($tunnel.Id))"
