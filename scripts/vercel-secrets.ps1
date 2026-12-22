# Agrega las variables secretas de PonchApp al proyecto de Vercel vinculado (vercel link).
# - Pide la llave secreta de Supabase sin mostrarla en pantalla.
# - Genera llaves nuevas de 32 bytes para el cifrado bancario, el kiosco y los volantes.
# - Las guarda como "Sensitive" (nadie puede leerlas despues desde Vercel).
#
# Uso (desde la carpeta del proyecto):
#   powershell -ExecutionPolicy Bypass -File .\scripts\vercel-secrets.ps1
#
# Si una variable ya existe en Vercel, se reemplaza (--force).

$ErrorActionPreference = "Stop"
# Vercel no permite variables "Sensitive" en Development
$envs = "production,preview"

function New-RandomKey {
  $bytes = New-Object byte[] 32
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  $rng.GetBytes($bytes)
  $rng.Dispose()
  return [Convert]::ToBase64String($bytes)
}

function Read-Secret([string]$prompt) {
  $secure = Read-Host -Prompt $prompt -AsSecureString
  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr).Trim() }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
}

function Add-VercelSecret([string]$name, [string]$value) {
  Write-Host "-> $name" -ForegroundColor Cyan
  & npx.cmd vercel env add $name --environment $envs --value $value --sensitive --force --yes | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "No se pudo agregar $name" }
  Write-Host "   agregada" -ForegroundColor Green
}

Write-Host ""
Write-Host "PonchApp: variables secretas en Vercel" -ForegroundColor Yellow
Write-Host "Pega la llave cuando se te pida (no se ve al escribir) y pulsa Enter."
Write-Host ""

$supabaseSecret = Read-Secret "SUPABASE_SECRET_KEY (sb_secret_...)"
if (-not $supabaseSecret.StartsWith("sb_secret_")) { throw "La llave debe empezar con sb_secret_" }

$bankKey = New-RandomKey
Add-VercelSecret "SUPABASE_SECRET_KEY" $supabaseSecret
Add-VercelSecret "BANK_ENCRYPTION_KEY" $bankKey
Add-VercelSecret "KIOSK_TOKEN_SECRET" (New-RandomKey)
Add-VercelSecret "PAYSLIP_LINK_SECRET" (New-RandomKey)

Write-Host ""
Write-Host "IMPORTANTE: guarda esta BANK_ENCRYPTION_KEY en un gestor de claves seguro." -ForegroundColor Yellow
Write-Host "Vercel no la volvera a mostrar y sin ella no se pueden descifrar las cuentas bancarias." -ForegroundColor Yellow
Write-Host ""
Write-Host "   $bankKey"
Write-Host ""
Write-Host "Listo. Ahora haz Redeploy en Vercel." -ForegroundColor Green
