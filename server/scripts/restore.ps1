param(
    [Parameter(Mandatory = $true)][string]$Dump,
    [string]$Target = "pos_gold",
    [switch]$CreateIfMissing,
    [switch]$DropFirst
)
$ErrorActionPreference = "Stop"

if (-not (Test-Path -LiteralPath $Dump)) { throw "ملف النسخة غير موجود: $Dump" }

$envPath = Join-Path $PSScriptRoot "..\.env"
$envText = Get-Content -Raw -LiteralPath (Resolve-Path $envPath)
$m = [regex]::Match($envText, 'DATABASE_URL="?mysql://([^:]+):([^@]+)@([^:/]+):([0-9]+)/([A-Za-z0-9_]+)')
if (-not $m.Success) { throw "لا يمكن قراءة DATABASE_URL من $envPath" }
$user = $m.Groups[1].Value
$pass = $m.Groups[2].Value
$hostName = $m.Groups[3].Value
$port = $m.Groups[4].Value

$mysql = Get-Command "mysql.exe" -ErrorAction SilentlyContinue
if (-not $mysql) {
    $candidate = "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe"
    if (Test-Path -LiteralPath $candidate) { $mysql = Get-Item -LiteralPath $candidate } else { throw "mysql غير موجود في PATH أو المسار الافتراضي" }
}

$env:MYSQL_PWD = $pass
try {
    $conn = '"' + $mysql.FullName + '" --default-character-set=utf8mb4 -h "' + $hostName + '" -P ' + $port + ' -u "' + $user + '"'
    $check = $conn + ' -e "SELECT 1 FROM DUAL"'
    cmd /c $check | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "تعذر الاتصال بخادم MySQL" }

    if ($DropFirst) {
        cmd /c ($conn + ' -e "DROP DATABASE IF EXISTS ' + $Target + '"')
        if ($LASTEXITCODE -ne 0) { throw "فشل حذف قاعدة $Target" }
    }

    $exists = (cmd /c ($conn + ' -N -e "SELECT COUNT(*) FROM information_schema.SCHEMATA WHERE SCHEMA_NAME=''' + $Target + '''"')) -join ''
    if ($LASTEXITCODE -ne 0) { throw "فشل فحص وجود قاعدة $Target" }
    if ([int]$exists.Trim() -eq 0) {
        if (-not $CreateIfMissing) { throw "قاعدة $Target غير موجودة — أعد التشغيل مع -CreateIfMissing" }
        cmd /c ($conn + ' -e "CREATE DATABASE ' + $Target + ' DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"')
        if ($LASTEXITCODE -ne 0) { throw "فشل إنشاء قاعدة $Target" }
    }

    $restore = $conn + ' "' + $Target + '" < "' + $Dump + '"'
    cmd /c $restore
    if ($LASTEXITCODE -ne 0) { throw "الاستعادة فشلت بالرمز $LASTEXITCODE" }

    $tableCount = (cmd /c ($conn + ' -N -e "SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=''' + $Target + '''"')) -join ''
    Write-Output "تمت الاستعادة إلى $Target ($($tableCount.Trim()) جدول)"
} finally {
    Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue
}