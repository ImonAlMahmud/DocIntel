# Starts local (non-Docker) infrastructure: PostgreSQL, Redis, Qdrant. Leave this window open.
$root = Split-Path $PSScriptRoot -Parent
$pg = "$root\tools\pg\pgsql\bin"
if (-not (Test-Path "$root\.pgdata\PG_VERSION")) { & "$pg\initdb.exe" -D "$root\.pgdata" -U postgres -A trust -E UTF8 }
Remove-Item "$root\.pgdata\postmaster.pid" -ErrorAction SilentlyContinue
$p1 = Start-Process "$pg\postgres.exe" -ArgumentList "-D", "$root\.pgdata" -PassThru -NoNewWindow
$p2 = Start-Process "$root\tools\redis7\Redis-8.0.2-Windows-x64-msys2\redis-server.exe" -ArgumentList "--port", "6379" -PassThru -NoNewWindow
$p3 = Start-Process "$root\tools\qdrant\qdrant.exe" -WorkingDirectory "$root\tools\qdrant" -PassThru -NoNewWindow
Write-Host "Services started (postgres:5432 redis:6379 qdrant:6333). Ctrl+C to stop."
try { Wait-Process -Id $p1.Id, $p2.Id, $p3.Id } finally { $p1, $p2, $p3 | ForEach-Object { Stop-Process -Id $_.Id -ErrorAction SilentlyContinue } }
