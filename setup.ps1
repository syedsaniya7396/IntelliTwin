# One-time setup on Windows (PowerShell, from the project folder): .\scripts\setup.ps1
$ErrorActionPreference = "Stop"
python -m venv .venv
& .\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
if (-not (Test-Path .env)) { Copy-Item .env.example .env; Write-Host "Created .env (edit it to change settings)." }
Write-Host "Setup complete. Start the app with: python run.py" -ForegroundColor Green
