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
echo [3/3] Packaging Windows Desktop Application (.exe)...
python -m PyInstaller --noconfirm --clean desktop\SmartWarehouseAnalytics.spec
if errorlevel 1 (
    echo [ERROR] PyInstaller build failed.
    exit /b 1
)

echo.
echo ========================================================================
echo   BUILD COMPLETE!
echo   Executable: dist\Intelligent Inventory Reconciliation and Misplacement Detection\Intelligent Inventory Reconciliation and Misplacement Detection.exe
echo ========================================================================
endlocal
