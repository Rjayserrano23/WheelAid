@echo off
echo Starting WheelAid PHP server at http://localhost:8080 ...
echo Make sure MySQL is running in XAMPP and schema.sql + seed.sql are imported.
cd /d "%~dp0"
C:\xampp\php\php.exe -S localhost:8080
pause
