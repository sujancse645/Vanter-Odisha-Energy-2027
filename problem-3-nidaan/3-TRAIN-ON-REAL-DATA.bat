@echo off
cd /d "%~dp0"
where python >nul 2>nul
if errorlevel 1 (
  echo Python is not installed. Install Python 3.11 from https://python.org and tick "Add to PATH".
  pause
  exit /b 1
)
if not exist data\statement_3\train\enforcement_inspections.parquet (
  echo Put the dataset at data\statement_3 first, so that data\statement_3\train exists.
  pause
  exit /b 1
)
python -m pip install -r ml\requirements.txt
if errorlevel 1 (
  echo Install failed. Check your internet connection and run this file again.
  pause
  exit /b 1
)
set DATA_DIR=data\statement_3
python ml\train.py
if errorlevel 1 (
  echo Training stopped with an error. Copy the message above.
  pause
  exit /b 1
)
echo Done. Real results are in ml\out. Close the app window and run 1-START-APP again.
pause
