@echo off
cd /d "%~dp0"
title Lich dang TikTok - dung tat cua so nay khi dang gui bai
start "" /b cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:4321"
node server.mjs
pause
