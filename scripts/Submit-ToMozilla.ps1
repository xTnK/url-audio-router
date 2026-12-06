param([switch]$SelfDistributed, [switch]$StatusOnly)
$ErrorActionPreference = 'Stop'
$projectDirectory = Split-Path -Parent $PSScriptRoot
$receiptName = if ($SelfDistributed) { 'self-distributed-status.json' } else { 'submission-status.json' }
Set-Location -LiteralPath $projectDirectory
Write-Host 'URL Audio Router: submit to Mozilla Add-ons under your developer account.'
Write-Host 'Enter the JWT issuer and secret from https://addons.mozilla.org/developers/addon/api/key/'
Write-Host 'Both prompts hide what you type. Credentials are kept only in this process and its child.'
$issuerValue = Read-Host 'JWT issuer / API key' -AsSecureString
$secretValue = Read-Host 'JWT secret / API secret' -AsSecureString
$issuerPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($issuerValue)
$secretPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secretValue)
$previousIssuer = $env:WEB_EXT_API_KEY
$previousSecret = $env:WEB_EXT_API_SECRET
try {
    $env:WEB_EXT_API_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($issuerPointer)
    $env:WEB_EXT_API_SECRET = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($secretPointer)
    do {
        $publisherArguments = @('scripts/submit-amo.cjs')
        if ($SelfDistributed) { $publisherArguments += '--unlisted' }
        if ($StatusOnly) { $publisherArguments += '--status-only' }
        & node @publisherArguments
        $submissionExit = $LASTEXITCODE
        if ($submissionExit -eq 0) { break }
        Write-Host ('The submission did not finish. Details are also saved in dist/amo/' + $receiptName + '.')
        $retrySubmission = Read-Host 'After the issue is fixed, press Enter to retry, or type close to clear credentials and stop'
    } while ($retrySubmission -eq '')
} finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($issuerPointer)
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($secretPointer)
    $env:WEB_EXT_API_KEY = $previousIssuer
    $env:WEB_EXT_API_SECRET = $previousSecret
    $issuerValue.Dispose()
    $secretValue.Dispose()
}
Write-Host 'Credentials cleared from the submission environment.'
if ($submissionExit -eq 0) {
    $statusFile = Join-Path $projectDirectory ('dist/amo/' + $receiptName)
    if (Test-Path -LiteralPath $statusFile) {
        $submissionStatus = Get-Content -LiteralPath $statusFile -Raw | ConvertFrom-Json
        if ($submissionStatus.permanentInstallReady -and $submissionStatus.signedFile) {
            Write-Host 'Opening the Mozilla-signed installer in Firefox. Accept Firefox''s add-on installation prompt.'
            Start-Process -FilePath 'C:\Program Files\Mozilla Firefox\firefox.exe' -ArgumentList ('"' + $submissionStatus.signedFile + '"')
        }
    }
}
Read-Host 'Press Enter to close this window'
exit $submissionExit
