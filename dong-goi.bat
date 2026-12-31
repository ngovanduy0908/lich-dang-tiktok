@echo off
rem Tao app va dat icon ra desktop. Khong can cai them gi.
cd /d "%~dp0"
set CSC=%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe
if not exist "%CSC%" (echo Khong thay bo bien dich cua Windows & pause & exit /b 1)
"%CSC%" /nologo /codepage:65001 /target:winexe /optimize+ /win32icon:app\icon.ico /r:System.Windows.Forms.dll /out:LichDangTikTok.exe app\App.cs
if errorlevel 1 (echo Dong goi that bai. Neu app dang mo, hay dong app roi chay lai. & if not "%1"=="--im" pause & exit /b 1)
start "" /wait LichDangTikTok.exe --tao-icon
echo Xong. Icon "Lich dang TikTok" da co tren desktop.
if not "%1"=="--im" pause
