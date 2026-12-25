param([switch]$ValidateOnly)
$ErrorActionPreference='Stop'
$dryRun=if($ValidateOnly){'--dry-run=server'}else{'--dry-run=none'}
Set-Location -LiteralPath $PSScriptRoot
$context=& (Join-Path $PSScriptRoot 'kube-context.ps1')
if ((kubectl config current-context) -ne $context){throw 'Wrong Kubernetes context for this deployment'}
function Check-Kube {if ($LASTEXITCODE -ne 0){throw "kubectl returned $LASTEXITCODE"}}
function Publish-SiteMap([string]$Name,[string[]]$Files){
  $options=@(foreach($f in $Files){"--from-file=$f"})
  $data=kubectl --context $context -n wakal-awards create configmap $Name @options --dry-run=client -o json
  Check-Kube
  $data | kubectl --context $context -n wakal-awards apply --server-side $dryRun -f -
  Check-Kube
}
kubectl --context $context -n wakal-awards get secret wakal-admin -o name
Check-Kube
$prior=kubectl --context $context -n wakal-awards get deployment wakal --ignore-not-found -o jsonpath='{.metadata.generation}'
Check-Kube
Add-Type -AssemblyName System.Drawing
$staging=New-Item -ItemType Directory -Path (Join-Path $env:TEMP ("wakal-"+[guid]::NewGuid().ToString('N')))
try {
  $set=@(Get-ChildItem -LiteralPath 'design/Dark-Fantasy/portraits' -File -Filter '*.png' | Sort-Object Name)
  $expected=@([regex]::Matches((Get-Content -LiteralPath 'cluster.yaml' -Raw),'path: assets/portraits/([\w-]+)\.jpg') | ForEach-Object {$_.Groups[1].Value})
  if (!$set.Count -or $set.Count -gt 12 -or (Compare-Object $expected $set.BaseName)) {throw 'Check portrait filenames and volume mappings'}
  $jpeg=[System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object MimeType -eq 'image/jpeg'
  $quality=[System.Drawing.Imaging.EncoderParameters]::new(1)
  $quality.Param[0]=[System.Drawing.Imaging.EncoderParameter]::new([System.Drawing.Imaging.Encoder]::Quality,[long]86)
  $groups=@(@(),@(),@(),@())
  $thumbs=@()
  $i=0
  foreach ($item in $set) {
    $src=[System.Drawing.Image]::FromFile($item.FullName)
    $out=[System.Drawing.Bitmap]::new(512,512)
    $canvas=[System.Drawing.Graphics]::FromImage($out)
    try {
      $canvas.InterpolationMode=[System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
      $canvas.DrawImage($src,0,0,512,512)
      $file=$item.BaseName+'.jpg'
      $thumb=Join-Path $staging.FullName $file
      $full=Join-Path $staging.FullName ('large-'+$file)
      $out.Save($thumb,[System.Drawing.Imaging.ImageFormat]::Jpeg)
      $src.Save($full,$jpeg,$quality)
      $thumbs+=$thumb
      $groups[$i % 4]+=$full
      $i++
    } finally { $canvas.Dispose(); $out.Dispose(); $src.Dispose() }
  }
  # Keep each group below the 1 MiB limit, before writing anything to the cluster.
  foreach ($pack in ($groups+@(,$thumbs))) {
    if ((Get-Item -LiteralPath $pack | Measure-Object -Property Length -Sum).Sum -ge 1MB) {throw 'Portrait group too large'}
  }
  for($n=0;$n -lt $groups.Count;$n++){
    $files=@(foreach($full in $groups[$n]){(Split-Path -Leaf $full).Substring(6)+'='+$full})
    Publish-SiteMap ('portraits-hd-'+($n+1)) $files
  }
  Publish-SiteMap 'portraits' $thumbs
  Publish-SiteMap 'backgrounds' @('assets/bg-1000.jpg','assets/bg-2000.jpg')
  Publish-SiteMap 'site' @('index.html','admin.html','admin.js','server.cjs','auth.cjs','categories.js','schema.sql','gallery.html=design/Dark-Fantasy/index.html','portrait.js=design/Dark-Fantasy/portrait.js')
  kubectl --context $context apply $dryRun -f cluster.yaml -f admin-route.yaml
  Check-Kube
  if ($ValidateOnly) {return}
  # A changed pod template already triggers a restart. Do not recycle it twice.
  $current=kubectl --context $context -n wakal-awards get deployment wakal -o jsonpath='{.metadata.generation}'
  Check-Kube
  if ($prior -and $current -eq $prior) {
    kubectl --context $context -n wakal-awards rollout restart deployment/wakal
    Check-Kube
  }
} finally {
  if($quality){$quality.Dispose()}
  Get-ChildItem -LiteralPath $staging.FullName -File -Filter '*.jpg' | ForEach-Object {Remove-Item -LiteralPath $_.FullName}
  Remove-Item -LiteralPath $staging.FullName
}
kubectl --context $context -n wakal-awards rollout status deployment/wakal --timeout=5m
Check-Kube
