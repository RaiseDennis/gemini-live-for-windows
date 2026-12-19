<#
.SYNOPSIS
  Installs Gemini Live from a GitHub release: trusts the package's signing certificate (one UAC
  prompt, first time only) and installs or updates the app. Shipped next to the .msix and .cer.

.DESCRIPTION
  Run it from the folder you downloaded the release files to:
    powershell -ExecutionPolicy Bypass -File .\Install-GeminiLive.ps1
  Then choose Gemini Live for Win+C under Customize Copilot key on keyboard > Open an app; the script
  opens the Settings page that has it when it's done.
#>
param([string] $Folder = $PSScriptRoot)
$ErrorActionPreference = 'Stop'

$msix = Get-ChildItem $Folder -Filter 'GeminiLive-*.msix' | Sort-Object LastWriteTime -Descending |
        Select-Object -First 1
$cer  = Join-Path $Folder 'GeminiLive.cer'
if (-not $msix) { throw "No GeminiLive-*.msix in $Folder" }
if (-not (Test-Path $cer)) { throw "GeminiLive.cer is missing from $Folder" }

# Windows only installs a sideloaded package whose signer it trusts; the release is signed with a
# self-signed certificate, so it has to be trusted once, machine-wide (that needs admin).
$thumbprint = (New-Object System.Security.Cryptography.X509Certificates.X509Certificate2 $cer).Thumbprint
$trusted = Get-ChildItem Cert:\LocalMachine\TrustedPeople | Where-Object Thumbprint -eq $thumbprint
if (-not $trusted) {
    Write-Host 'Trusting the Gemini Live signing certificate (UAC prompt)...'
    Start-Process powershell -Verb RunAs -Wait -ArgumentList `
        "-NoProfile -Command Import-Certificate -FilePath '$cer' -CertStoreLocation Cert:\LocalMachine\TrustedPeople"
}

# Windows doesn't fetch a sideloaded package's dependencies. The package's own manifest names the
# Windows App SDK runtime it needs (the pill's WinUI), so read it from there and install it first.
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [IO.Compression.ZipFile]::OpenRead($msix.FullName)
try {
    $reader = New-Object IO.StreamReader ($archive.GetEntry('AppxManifest.xml').Open())
    [xml] $manifest = $reader.ReadToEnd()
    $reader.Dispose()
}
finally { $archive.Dispose() }
foreach ($dependency in @($manifest.Package.Dependencies.PackageDependency)) {
    if ($dependency.Name -like 'Microsoft.WindowsAppRuntime.*') {
        & (Join-Path $PSScriptRoot 'Install-WindowsAppRuntime.ps1') -Name $dependency.Name -MinVersion $dependency.MinVersion
    }
}

$packageName = $manifest.Package.Identity.Name

# Windows can report an install as done while its registration failed ("Cannot register the package",
# AppXDeploymentServer event 323). The event is written a moment after Add-AppxPackage returns.
$registrationSettleSeconds = 8
function Test-RegistrationFailed([datetime] $since) {
    $deadline = (Get-Date).AddSeconds($registrationSettleSeconds)
    do {
        $failures = Get-WinEvent -FilterHashtable @{
            LogName   = 'Microsoft-Windows-AppXDeploymentServer/Operational'
            StartTime = $since
            Id        = 323
        } -ErrorAction SilentlyContinue | Where-Object Message -like "*$packageName*"
        if (@($failures).Count -gt 0) { return $true }
        Start-Sleep -Milliseconds 500
    } while ((Get-Date) -lt $deadline)
    return $false
}

# Settings lists only the apps in Windows' catalogue of Copilot key providers. Windows PowerShell
# asks it, since PowerShell 7 can't call these WinRT APIs.
function Get-CopilotKeyApp {
    powershell.exe -NoProfile -Command {
        Add-Type -AssemblyName System.Runtime.WindowsRuntime
        $null = [Windows.ApplicationModel.AppExtensions.AppExtensionCatalog, Windows.ApplicationModel, ContentType = WindowsRuntime]
        $asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
            $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and
            $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' } | Select-Object -First 1
        $catalog = [Windows.ApplicationModel.AppExtensions.AppExtensionCatalog]::Open('com.microsoft.windows.copilotkeyprovider')
        $list = [System.Collections.Generic.IReadOnlyList[Windows.ApplicationModel.AppExtensions.AppExtension]]
        $task = $asTask.MakeGenericMethod($list).Invoke($null, @($catalog.FindAllAsync()))
        $task.Result | ForEach-Object { $_.AppInfo.AppUserModelId }
    }
}

# Installs the package and says whether Windows registered it as a Copilot key app
function Install-Package {
    $started = Get-Date
    Add-AppxPackage $msix.FullName -ForceApplicationShutdown -ForceUpdateFromAnyVersion
    if (Test-RegistrationFailed $started) { return $false }
    $family = (Get-AppxPackage $packageName).PackageFamilyName
    return [bool] ((Get-CopilotKeyApp) -like "$family!*")
}

Write-Host "Installing $($msix.Name)..."
$isRegistered = Install-Package
if (-not $isRegistered) {
    # A second install of the same package registers it
    Write-Host 'Windows did not register Gemini Live; installing it again...'
    $isRegistered = Install-Package
}
# Newer Windows builds moved the Copilot key from Text input to the Keyboard page
$keyboardPageBuild = 26300
$isKeyboardPage = [Environment]::OSVersion.Version.Build -ge $keyboardPageBuild
Start-Process $(if ($isKeyboardPage) { 'ms-settings:devices-keyboard' } else { 'ms-settings:personalization-textinput' })

if ($isRegistered) {
    Write-Host 'Installed. To start it with Win+C: under "Customize Copilot key on keyboard", choose "Open an app", then Gemini Live.'
    Write-Host 'If it is not in the list, close Settings and open it again.'
} else {
    Write-Warning 'Installed, but Windows does not list Gemini Live for the Copilot key. Please report the lines below:'
}
$package = Get-AppxPackage $packageName
Write-Host "  version $($package.Version), status $($package.Status), Windows $([Environment]::OSVersion.Version), user $env:USERNAME"
Write-Host "  Copilot key apps: $((Get-CopilotKeyApp) -join ', ')"
