$ErrorActionPreference = 'Stop'
$workspace = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $workspace
$forge = (Get-Command forge -ErrorAction Stop).Source
$anvil = (Get-Command anvil -ErrorAction Stop).Source
$qualification = Join-Path $workspace '.qualification/eip1271'
New-Item -ItemType Directory -Path (Join-Path $qualification 'src') -Force | Out-Null
Copy-Item -LiteralPath (Join-Path $workspace 'tests/fixtures/EIP1271Wallet.sol') -Destination (Join-Path $qualification 'src/EIP1271Wallet.sol') -Force
@'
[profile.default]
src = "src"
out = "out"
solc_version = "0.8.28"
evm_version = "paris"
optimizer = true
'@ | Set-Content -LiteralPath (Join-Path $qualification 'foundry.toml')
& $forge build --root $qualification
if ($LASTEXITCODE -ne 0) { throw 'The contract-wallet fixture did not compile.' }
$node = (Get-Command node -ErrorAction Stop).Source
$previousSetting = $env:SHIPYARD_CONTRACT_WALLET_EVM
if (Get-NetTCPConnection -LocalPort 18549 -State Listen -ErrorAction SilentlyContinue) {
    throw 'The isolated wallet qualification port is already in use.'
}
$anvilProcess = Start-Process -FilePath $anvil -ArgumentList @('--host','127.0.0.1','--port','18549','--chain-id','61127') -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $qualification 'anvil.stdout.log') -RedirectStandardError (Join-Path $qualification 'anvil.stderr.log')
try {
    $ready = $false
    for ($attempt = 0; $attempt -lt 30; $attempt++) {
        if ($anvilProcess.HasExited) { throw 'The owned Anvil process exited before qualification.' }
        try {
            $body = '{"jsonrpc":"2.0","id":1,"method":"eth_chainId","params":[]}'
            $response = Invoke-RestMethod -Uri 'http://127.0.0.1:18549' -Method Post -Body $body -ContentType 'application/json' -TimeoutSec 1
            $ownedListener = Get-NetTCPConnection -LocalPort 18549 -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.OwningProcess -eq $anvilProcess.Id }
            if ($ownedListener -and [Convert]::ToInt32($response.result.Substring(2),16) -eq 61127) { $ready = $true; break }
        } catch { Start-Sleep -Milliseconds 200 }
    }
    if (-not $ready) { throw 'The isolated wallet qualification EVM did not start.' }
    $env:SHIPYARD_CONTRACT_WALLET_EVM = '1'
    & $node node_modules/vitest/vitest.mjs run tests/contract-wallet-evm.test.ts --pool threads --maxWorkers 1
    if ($LASTEXITCODE -ne 0) { throw 'Contract-wallet runtime qualification failed.' }
} finally {
    $env:SHIPYARD_CONTRACT_WALLET_EVM = $previousSetting
    if (-not $anvilProcess.HasExited) { Stop-Process -Id $anvilProcess.Id -ErrorAction SilentlyContinue }
}
