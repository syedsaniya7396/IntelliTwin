# Downloads the Docker images IntelliTwin uses to run Python, Java, C and C++ code. Run once (Docker Desktop must be running).
$ErrorActionPreference = "Stop"
docker info *> $null
if ($LASTEXITCODE -ne 0) { Write-Host "Docker is not running. Start Docker Desktop, wait until it says 'running', then run this again." -ForegroundColor Red; exit 1 }
foreach ($img in @("python:3.12-slim", "eclipse-temurin:21-jdk", "gcc:13")) {
    Write-Host "Pulling $img ..." -ForegroundColor Cyan
    docker pull $img
    if ($LASTEXITCODE -ne 0) { Write-Host "Could not pull $img" -ForegroundColor Red; exit 1 }
}
Write-Host "All images are ready. Restart the app and open Practice Lab." -ForegroundColor Green
