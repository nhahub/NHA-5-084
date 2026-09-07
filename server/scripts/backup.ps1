param(
    [string]$Target = "pos_gold",
    [string]$BackupRoot = "F:\Django\backups"
)
$ErrorActionPreference = "Stop"

$envPath = Join-Path $PSScriptRoot "..\.env"
$envText = Get-Content -Raw -LiteralPath (Resolve-Path $envPath)
$m = [regex]::Match($envText, 'DATABASE_URL="?mysql://([^:]+):([^@]+)@([^:/]+):([0-9]+)/([A-Za-z0-9_]+)')
if (-not $m.Success) { throw "لا يمكن قراءة DATABASE_URL من $envPath" }
$user = $m.Groups[1].Value
$pass = $m.Groups[2].Value
$hostName = $m.Groups[3].Value
$port = $m.Groups[4].Value
$parsedDb = $m.Groups[5].Value

$db = if ($Target -eq "pos_gold") { $parsedDb } else { $Target }

$mysqldump = Get-Command "mysqldump.exe" -ErrorAction SilentlyContinue
if (-not $mysqldump) {
    $candidate = "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysqldump.exe"
    if (Test-Path -LiteralPath $candidate) { $mysqldump = Get-Item -LiteralPath $candidate } else { throw "mysqldump غير موجود في PATH أو المسار الافتراضي" }
}

if (-not (Test-Path -LiteralPath $BackupRoot)) { New-Item -ItemType Directory -Path $BackupRoot | Out-Null }
$stamp = Get-Date -Format "yyyyMMdd_HHmmss"
$dumpFile = Join-Path $BackupRoot ("{0}_{1}.sql" -f $db, $stamp)

$env:MYSQL_PWD = $pass
try {
    $cmd = '"' + $mysqldump.FullName + '" --single-transaction --routines --triggers --set-gtid-purged=OFF --no-tablespaces -h "' + $hostName + '" -P ' + $port + ' -u "' + $user + '" "' + $db + '" > "' + $dumpFile + '"'
    cmd /c $cmd
    if ($LASTEXITCODE -ne 0) { throw "mysqldump فشل بالرمز $LASTEXITCODE" }
} finally {
    Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue
}

$sizeKB = [math]::Round((Get-Item -LiteralPath $dumpFile).Length / 1KB)
Write-Output "تم النسخ: $dumpFile ($sizeKB KB)"