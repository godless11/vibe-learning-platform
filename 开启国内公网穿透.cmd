@echo off
setlocal EnableExtensions
chcp 65001 >nul
title Vibe Learning 国内公网穿透（cpolar 中国节点）
set "ROOT=%~dp0"
set "YML=%ROOT%runtime\cpolar\cpolar.yml"
if not exist "%ROOT%runtime\cpolar" mkdir "%ROOT%runtime\cpolar"

echo ==========================================================
echo   Vibe Learning 国内公网穿透（cpolar 中国节点）
echo ==========================================================
echo.
echo  首次使用请先去 https://www.cpolar.com/ 注册并完成实名认证，
echo  然后在 https://dashboard.cpolar.com/auth 复制你的 authtoken。
echo.

set "OLDTOK="
for /f "tokens=2 delims=: " %%a in ('findstr /B /C:"authtoken:" "%YML%" 2^>nul') do set "OLDTOK=%%a"
set "CP_TOK="
if "%OLDTOK%"=="" (
  set /p "CP_TOK=请粘贴 authtoken 后按回车: "
) else (
  set /p "CP_TOK=已配置过 Token，直接回车沿用；更换请粘贴新 Token: "
)
set "CP_TOK=%CP_TOK:"=%"

powershell -NoProfile -Command "$t = ($env:CP_TOK + '').Trim(); if ($t) { [IO.File]::WriteAllText('%YML%', ('authtoken: ' + $t + [Environment]::NewLine + 'region: cn' + [Environment]::NewLine)) }"

findstr /R /C:"authtoken: *[A-Za-z0-9]" "%YML%" >nul 2>nul
if errorlevel 1 (
  echo 未填入有效 Token，本次退出。拿到 Token 后重新双击本文件即可。
  pause
  exit /b 1
)

where node >nul 2>nul
if errorlevel 1 (
  echo 没有找到 Node.js，请先安装 Node.js 22.13+（或先用 安装并启动.cmd 自动准备 Node）。
  pause
  exit /b 1
)

echo 检查 cpolar 客户端…
node "%ROOT%scripts\ensure-cpolar.mjs"
if errorlevel 1 ( pause & exit /b 1 )

echo 正在启动国内节点隧道守护…
powershell -NoProfile -Command "if (Test-Path '%ROOT%data\cpolar-supervisor.pid') { try { Stop-Process -Id ([int](Get-Content '%ROOT%data\cpolar-supervisor.pid')) -Force } catch {} }; Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.CommandLine -like '*cpolar-tunnel.mjs*' } | ForEach-Object { try { Stop-Process -Id $_.ProcessId -Force } catch {} }"
taskkill /IM cpolar.exe /F >nul 2>nul
timeout /t 1 >nul
node "%ROOT%scripts\cpolar-tunnel.mjs" --bg

echo 正在连接中国节点（约 10~20 秒）…
timeout /t 15 >nul
if exist "%USERPROFILE%\Desktop\Vibe-Learning-国内公网地址.txt" (
  start "" notepad "%USERPROFILE%\Desktop\Vibe-Learning-国内公网地址.txt"
) else (
  echo 尚未生成地址文件，请查看最新日志：
  if exist "%ROOT%data\cpolar-supervisor.log" ( notepad "%ROOT%data\cpolar-supervisor.log" ) else ( echo 数据目录下暂无日志，请手动运行 node scripts\cpolar-tunnel.mjs 查看原因 )
)
pause
