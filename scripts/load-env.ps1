# 将 .env 加载到当前 PowerShell 会话（UTF-8 安全，兼容 Windows PowerShell 5.1）。
# 用法：.\scripts\load-env.ps1
# 说明：仅导出 "键=值" 行，忽略注释（#）与空行；不修改任何文件。
param([string]$Path = ".env")

if (-not (Test-Path $Path)) {
    Write-Host ".env not found: $Path" -ForegroundColor Yellow
    exit 1
}

Get-Content $Path -Encoding UTF8 |
    Where-Object { $_ -and $_ -notmatch '^\s*#' -and $_ -match '=' } |
    ForEach-Object {
        $k, $v = $_ -split '=', 2
        [Environment]::SetEnvironmentVariable($k.Trim(), $v.Trim(), "Process")
    }

Write-Host ".env loaded (UTF-8)" -ForegroundColor Green
