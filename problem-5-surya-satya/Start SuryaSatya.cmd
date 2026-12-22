@echo off
setlocal
cd /d "%~dp0"
title SuryaSatya AI - Local solar planner
echo SuryaSatya AI  ^|  Team Vanter
echo.
if exist ".venv\Scripts\python.exe" goto check
where uv >nul 2>&1
if errorlevel 1 goto standard
uv venv --python 3.12 .venv
if errorlevel 1 goto failed
goto install
:standard
py -3.12 -m venv .venv
if errorlevel 1 goto failed
:check
".venv\Scripts\python.exe" -c "import importlib.util as u; assert all(u.find_spec(p) for p in ('catboost','numpy','pandas','pyarrow','fastapi','uvicorn','pydantic'))" >nul 2>&1
if not errorlevel 1 goto model
:install
echo Installing the Python packages for this project...
where uv >nul 2>&1
if errorlevel 1 goto pipinstall
uv pip install --python ".venv\Scripts\python.exe" -r requirements.txt
if errorlevel 1 goto failed
goto model
:pipinstall
".venv\Scripts\python.exe" -m pip install -r requirements.txt
if errorlevel 1 goto failed
:model
if not defined SURYA_HOME set "SURYA_HOME=%USERPROFILE%\.surya-satya\ps05-v2"
if not "%~1"=="" goto provided
if exist "%SURYA_HOME%\evidence.json" if exist "%SURYA_HOME%\metrics.json" if exist "%SURYA_HOME%\atlas.json" if exist "%SURYA_HOME%\buyer.cbm" if exist "%SURYA_HOME%\bills.cbm" if exist "%SURYA_HOME%\gross.cbm" goto launch
if not defined SURYA_DATA set "SURYA_DATA=%USERPROFILE%\Downloads\statement_5_datasets.zip"
goto train
:provided
set "SURYA_DATA=%~1"
:train
if not exist "%SURYA_DATA%" goto nodata
echo Training locally. The original archive stays in its current location.
".venv\Scripts\python.exe" reproduce.py
if errorlevel 1 goto failed
:launch
echo Opening the planner. Leave this window open while using it.
".venv\Scripts\python.exe" run.py --open
if errorlevel 1 goto failed
exit /b 0
:nodata
echo Drag the external statement_5_datasets.zip onto this launcher to train.
pause
exit /b 1
:failed
echo Setup or startup failed. See README.md for Python 3.12 installation and run steps.
pause
exit /b 1
