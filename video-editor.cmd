@echo off
setlocal
set "VE=%~dp0"
if exist "%VE%runtime\node\node.exe" ("%VE%runtime\node\node.exe" "%VE%bin\video-editor.mjs" %*) else (node "%VE%bin\video-editor.mjs" %*)
exit /b %errorlevel%
