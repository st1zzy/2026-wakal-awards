$location = Join-Path $PSScriptRoot '.kube-context'
if (!(Test-Path -LiteralPath $location -PathType Leaf)) { throw 'Set the target context in .kube-context first.' }
$name = (Get-Content -LiteralPath $location -Raw).Trim()
if (!$name -or $name -match '[\s\x00]' -or $name.StartsWith('-')) { throw 'Invalid .kube-context.' }
return $name
