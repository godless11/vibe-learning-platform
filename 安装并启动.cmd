@echo off
setlocal EnableExtensions
chcp 65001 >nul
set "ROOT=%~dp0"
cd /d "%ROOT%"

set "NODE_EXE="
if exist "%ROOT%runtime\node\node.exe" set "NODE_EXE=%ROOT%runtime\node\node.exe"
if not defined NODE_EXE (
  for /f "delims=" %%i in ('where node 2^>nul') do if not defined NODE_EXE set "NODE_EXE=%%i"
)
if defined NODE_EXE (
  "%NODE_EXE%" -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)" >nul 2>nul || set "NODE_EXE="
)

if not defined NODE_EXE (
  echo [1/2] 没有找到 Node.js 22.13+，正在下载免安装版到本目录 runtime\node ...
  if not exist "%ROOT%runtime" mkdir "%ROOT%runtime"
  set "CURL=%SystemRoot%\System32\curl.exe"
  set "TAR=%SystemRoot%\System32\tar.exe"
  "%CURL%" -L --fail --connect-timeout 15 -o "%ROOT%runtime\node.zip" "https://registry.npmmirror.com/-/binary/node/v22.14.0/node-v22.14.0-win-x64.zip"
  if errorlevel 1 "%CURL%" -L --fail --connect-timeout 15 -o "%ROOT%runtime\node.zip" "https://nodejs.org/dist/v22.14.0/node-v22.14.0-win-x64.zip"
  if errorlevel 1 (
    echo Node 下载失败。如果是公司内网需要代理才能上网，请先设置代理后再双击本文件。
    pause
    exit /b 1
  )
  "%TAR%" -xf "%ROOT%runtime\node.zip" -C "%ROOT%runtime"
  if exist "%ROOT%runtime\node" rmdir /s /q "%ROOT%runtime\node"
  ren "%ROOT%runtime\node-v22.14.0-win-x64" node
  del "%ROOT%runtime\node.zip"
  set "NODE_EXE=%ROOT%runtime\node\node.exe"
)

echo 使用 Node：%NODE_EXE%
"%NODE_EXE%" "%ROOT%scripts\windows-setup.mjs" %*
if errorlevel 1 (
  echo 安装遇到问题，可以把上面的报错截图发回来排查。
  pause
  exit /b 1
)
pause
