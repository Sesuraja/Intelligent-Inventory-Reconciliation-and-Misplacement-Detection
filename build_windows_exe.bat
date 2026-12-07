@echo off
setlocal
echo ========================================================================
echo   Smart Warehouse Analytics - Windows Desktop Build Script
echo ========================================================================
echo.

echo [1/3] Building React frontend...
pushd frontend
call npm run build
if errorlevel 1 (
    echo [ERROR] Frontend build failed.
    popd
    exit /b 1
)
popd

echo.
echo [2/3] Generating Windows multi-resolution icon from logo...
python -c "import os; from PIL import Image; os.makedirs('desktop', exist_ok=True); img = Image.open('Smart Warehouse Analytics Logo.png').convert('RGBA'); side = max(img.size); sq = Image.new('RGBA', (side, side), (0,0,0,0)); sq.paste(img, ((side-img.width)//2, (side-img.height)//2)); sq.save('desktop/app_icon.ico', format='ICO', sizes=[(16,16),(24,24),(32,32),(48,48),(64,64),(128,128),(256,256)]); sq.resize((256,256), Image.Resampling.LANCZOS).save('desktop/app_icon.png', format='PNG')"
if errorlevel 1 (
    echo [ERROR] Icon generation failed.
    exit /b 1
)

echo.
echo [3/4] Packaging Single-File Windows Desktop Application (.exe)...
if exist "dist\Intelligent Inventory Reconciliation and Misplacement Detection" rmdir /s /q "dist\Intelligent Inventory Reconciliation and Misplacement Detection"
python -m PyInstaller --noconfirm --clean desktop\SmartWarehouseAnalytics.spec
if errorlevel 1 (
    echo [ERROR] PyInstaller build failed.
    exit /b 1
)

echo.
echo [4/4] Building Windows Setup Installer (.exe)...
set "ISCC_PATH="
if exist "%ProgramFiles(x86)%\Inno Setup 6\ISCC.exe" set "ISCC_PATH=%ProgramFiles(x86)%\Inno Setup 6\ISCC.exe"
if exist "%ProgramFiles%\Inno Setup 6\ISCC.exe" set "ISCC_PATH=%ProgramFiles%\Inno Setup 6\ISCC.exe"
if exist "%LOCALAPPDATA%\Programs\Inno Setup 6\ISCC.exe" set "ISCC_PATH=%LOCALAPPDATA%\Programs\Inno Setup 6\ISCC.exe"
if defined ISCC_PATH (
    "%ISCC_PATH%" desktop\installer.iss
    if errorlevel 1 (
        echo [ERROR] Inno Setup build failed.
        exit /b 1
    )
) else (
    echo [WARN] Inno Setup 6 not found; skipping Setup.exe creation.
)

echo.
echo ========================================================================
echo   BUILD COMPLETE!
echo   App Executable : dist\Intelligent Inventory Reconciliation and Misplacement Detection.exe
echo   Setup Installer: dist\Intelligent Inventory Reconciliation and Misplacement Detection Setup.exe
echo ========================================================================
endlocal
