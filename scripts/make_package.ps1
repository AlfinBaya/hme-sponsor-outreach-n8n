# Buat paket zip untuk dibagikan: workflow (ID sheet = placeholder), kode, template Google Sheet, dokumentasi.
# Tanpa data/, .env, kredensial asli, atau ID spreadsheet HME.
#   powershell -ExecutionPolicy Bypass -File scripts\make_package.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$dist = Join-Path $root 'dist'
$stage = Join-Path $dist 'paket'
$zip = Join-Path $dist 'HME_n8n_Sponsorship.zip'
$placeholder = 'GANTI_DENGAN_ID_SPREADSHEET'

if (Test-Path $stage) { Remove-Item -Recurse -Force $stage }
New-Item -ItemType Directory -Force "$stage\workflows\src", "$stage\scripts", "$stage\docs", "$stage\sheet", "$stage\credentials" | Out-Null

Copy-Item "$root\workflows\src\*.js" "$stage\workflows\src\"
foreach ($f in 'build_workflows.py', 'prepare_sheet.py', 'make_sheet_template.py') { Copy-Item "$root\scripts\$f" "$stage\scripts\" }
Copy-Item "$root\docker-compose.yml", "$root\.env.example" $stage
Copy-Item "$root\docs\PANDUAN_ANGGOTA.md" "$stage\docs\"
Copy-Item "$root\docs\README_PAKET.md" "$stage\README.md"
$cred = @'
[
  {"id": "hmeCredSheets001", "name": "Google HME", "type": "googleSheetsOAuth2Api", "data": {"clientId": "", "clientSecret": ""}},
  {"id": "hmeCredGmail0001", "name": "Gmail HME", "type": "gmailOAuth2", "data": {"clientId": "", "clientSecret": ""}},
  {"id": "hmeCredOpenR0001", "name": "OpenRouter HME", "type": "httpHeaderAuth", "data": {"name": "Authorization", "value": "Bearer ISI_API_KEY_OPENROUTER"}}
]
'@
# UTF-8 tanpa BOM (JSON.parse di n8n menolak BOM)
[IO.File]::WriteAllText("$stage\credentials\kredensial_kosong.json", $cred, (New-Object Text.UTF8Encoding($false)))

# Ganti ID spreadsheet asli dengan placeholder di semua berkas teks
$realId = $null
$envFile = Join-Path $root '.env'
if (Test-Path $envFile) { $m = Select-String -Path $envFile -Pattern '^HME_SHEET_ID=(.+)$'; if ($m) { $realId = $m.Matches[0].Groups[1].Value.Trim() } }
$ids = @('GANTI_DENGAN_ID_SPREADSHEET', $realId) | Where-Object { $_ } | Select-Object -Unique
foreach ($file in Get-ChildItem $stage -Recurse -File -Include *.js, *.py, *.md, *.yml, *.json, .env.example) {
  $text = [IO.File]::ReadAllText($file.FullName)
  $new = $text
  foreach ($id in $ids) { $new = $new.Replace($id, $placeholder) }
  if ($new -ne $text) { [IO.File]::WriteAllText($file.FullName, $new, (New-Object Text.UTF8Encoding($false))) }
}

# Rakit workflow (placeholder) + template sheet di dalam folder paket
docker run --rm -v "${stage}:/p" -w /p python:3.12-slim sh -c "pip install -q openpyxl 2>/dev/null; python -I -B scripts/build_workflows.py --sheet-id $placeholder && python -I -B scripts/make_sheet_template.py --output sheet/Template_Sheet_Sponsorship.xlsx"
if ($LASTEXITCODE -ne 0) { throw 'Build gagal' }
Get-ChildItem $stage -Recurse -Directory -Filter __pycache__ | Remove-Item -Recurse -Force

if (Test-Path $zip) { Remove-Item -Force $zip }
# Compress-Archive (PS 5.1) menulis path dengan '\'; tulis manual dengan '/' agar aman di Mac/Linux
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
$archive = [IO.Compression.ZipFile]::Open($zip, [IO.Compression.ZipArchiveMode]::Create)
try {
  foreach ($file in Get-ChildItem $stage -Recurse -File -Force) {
    $rel = $file.FullName.Substring($stage.Length + 1).Replace('\', '/')
    [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $file.FullName, "HME_n8n_Sponsorship/$rel", [IO.Compression.CompressionLevel]::Optimal)
  }
} finally { $archive.Dispose() }
Write-Host "Paket: $zip ($([math]::Round((Get-Item $zip).Length / 1KB)) KB)"
