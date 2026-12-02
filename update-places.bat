@echo off
setlocal
cd /d "%~dp0"
chcp 65001 >nul
where node >nul 2>nul
if errorlevel 1 goto missing
node tools\fetch-amap-poi.mjs
goto end
:missing
echo 更新高德地点需要 Node.js。现有地图和认路游戏可照常使用。
:end
pause
