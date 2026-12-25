# Run on demand. Do not print the key or store it in the repo.
param([switch]$CheckOnly)
$ErrorActionPreference='Stop'
if ($PSVersionTable.PSEdition -ne 'Desktop') {
  $flags = @()
  if ($CheckOnly) { $flags += '-CheckOnly' }
  & "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -STA -File $PSCommandPath @flags
  if ($LASTEXITCODE -ne 0) { throw 'Could not retrieve the Wakal Awards key.' }
  return
}
$context=& (Join-Path $PSScriptRoot 'kube-context.ps1')
$encoded=kubectl --context $context -n wakal-awards get secret wakal-admin -o jsonpath='{.data.key}'
if ($LASTEXITCODE -ne 0 -or !$encoded) {throw 'Cannot read wakal-admin'}
$key = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($encoded))
Remove-Variable encoded
if ($key.Length -lt 32 -or $key -match '\s') {throw 'Unexpected key format.'}
# Keep the credential out of Windows clipboard history and cloud sync.
[Windows.ApplicationModel.DataTransfer.Clipboard,Windows.ApplicationModel.DataTransfer,ContentType=WindowsRuntime] | Out-Null
$options = [Windows.ApplicationModel.DataTransfer.ClipboardContentOptions,Windows.ApplicationModel.DataTransfer,ContentType=WindowsRuntime]::new()
$options.IsAllowedInHistory = $false
$options.IsRoamable = $false
$package = [Windows.ApplicationModel.DataTransfer.DataPackage,Windows.ApplicationModel.DataTransfer,ContentType=WindowsRuntime]::new()
if ($CheckOnly) {
  Write-Output 'Wakal admin key available. Clipboard unchanged.'
  return
}
$package.SetText($key)
Remove-Variable key
if (![Windows.ApplicationModel.DataTransfer.Clipboard]::SetContentWithOptions($package,$options)) {
  throw 'Could not copy the key.'
}
[Windows.ApplicationModel.DataTransfer.Clipboard]::Flush()
Write-Output 'Wakal admin key copied. Use Ctrl+V on the Wakal admin page and press Enter.'
