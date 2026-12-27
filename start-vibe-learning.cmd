@echo off
setlocal
set "ROOT=%~dp0"
if exist "%ROOT%runtime\node\node.exe" (set "NODE_EXE=%ROOT%runtime\node\node.exe") else (set "NODE_EXE=node")
set "TEMP=%TEMP%"
"%NODE_EXE%" "%ROOT%serve.mjs" %*
