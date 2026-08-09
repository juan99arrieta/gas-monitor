# Sends synthetic gas readings to POST /api/readings, same as the real
# Arduino would. Useful to populate the dashboard with test data.
#
# Usage:
#   $env:BASE_URL = "https://gas-monitor-five.vercel.app"
#   $env:INGEST_API_KEY = "tu-ingest-api-key"
#   .\scripts\seed.ps1 -Count 50 -IntervalMs 500

# Los valores están en la escala normalizada 0-100 del sensor.
param(
    [int]$Count = 50,
    [int]$IntervalMs = 500,
    [double]$Baseline = 30,
    [int]$SpikeEvery = 15
)

$BaseUrl = $env:BASE_URL
$ApiKey = $env:INGEST_API_KEY

if (-not $BaseUrl -or -not $ApiKey) {
    Write-Error "Faltan las variables de entorno BASE_URL o INGEST_API_KEY."
    Write-Host '  $env:BASE_URL = "https://tu-app.vercel.app"'
    Write-Host '  $env:INGEST_API_KEY = "tu-key"'
    exit 1
}

$uri = "$BaseUrl/api/readings"
$headers = @{
    "Content-Type" = "application/json"
    "x-api-key"    = $ApiKey
}

Write-Host "Enviando $Count lecturas a $uri..."

for ($i = 0; $i -lt $Count; $i++) {
    $isSpike = ($SpikeEvery -gt 0) -and ((($i + 1) % $SpikeEvery) -eq 0)

    if ($isSpike) {
        $gasPpm = [math]::Round((65 + (Get-Random -Minimum 0 -Maximum 35)), 1)
    } else {
        $noise = (Get-Random -Minimum -50 -Maximum 50) / 10.0
        $gasPpm = [math]::Round([math]::Min(100, [math]::Max(0, $Baseline + $noise)), 1)
    }
    $rawValue = [int](($gasPpm / 100) * 1023)

    $body = @{
        gas_ppm     = $gasPpm
        raw_value   = $rawValue
        sensor_type = "MQ-2"
        device_id   = "arduino-01"
    } | ConvertTo-Json

    try {
        $response = Invoke-RestMethod -Uri $uri -Method Post -Headers $headers -Body $body -ContentType "application/json"
        Write-Host "[$($i + 1)/$Count] gas_ppm=$gasPpm ok"
    } catch {
        Write-Host "[$($i + 1)/$Count] gas_ppm=$gasPpm ERROR: $($_.Exception.Message)"
    }

    if ($i -lt $Count - 1) {
        Start-Sleep -Milliseconds $IntervalMs
    }
}

Write-Host "Listo."
