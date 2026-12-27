@echo off
chcp 65001 >nul
net session >nul 2>&1
if errorlevel 1 (
  echo 请在这个文件上右键，选择「以管理员身份运行」。
  pause
  exit /b 1
)
set "P=4178"
if not "%~1"=="" set "P=%~1"
netsh advfirewall firewall add rule name="Vibe Learning %P%" dir=in action=allow protocol=TCP localport=%P%
echo 已放行 TCP %P% 端口。现在同一 Wi-Fi 下的其他设备可以访问本机局域网地址了。
pause
