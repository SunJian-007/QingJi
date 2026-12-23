# Windows PowerShell 5.1 or PowerShell 7. No Gradle or package downloads required.
param(
    [string]$Sdk,
    [string]$Jdk
)
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\scripts\toolchain.ps1"
$Sdk = Resolve-QingJiSdk $Sdk
$Jdk = Resolve-QingJiJdk $Jdk
$tools = Join-Path $Sdk 'build-tools\35.0.0'
$android = Join-Path $Sdk 'platforms\android-35\android.jar'
$java = Join-Path $Jdk 'bin\java.exe'
$source = 'app\src\main'
$output = Join-Path $PSScriptRoot 'dist\QingJi.apk'
$keyDir = Join-Path $env:USERPROFILE '.android\qingji-private'
$keyFile = Join-Path $keyDir 'release.p12'
$secretFile = Join-Path $keyDir 'password.dpapi'

function Invoke-BuildTool([string]$Program, [string[]]$Arguments) {
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program failed with exit code $LASTEXITCODE" }
}

# Keep the release identity out of the source tree. Only the current Windows
# user can decrypt the password. Pass it to the tools by environment, never CLI.
function Write-SignedApk([string]$InputApk, [string]$SignedApk) {
    Add-Type -AssemblyName System.Security
    if (!(Test-Path -LiteralPath $keyDir)) {
        $null = New-Item -ItemType Directory -Path $keyDir -Force
        $acl = Get-Acl -LiteralPath $keyDir
        $acl.SetAccessRuleProtection($true, $false)
        $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User
        $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new(
            $sid, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow'))
        Set-Acl -LiteralPath $keyDir -AclObject $acl
    }
    $existing = Test-Path -LiteralPath $keyFile
    if ($existing -ne (Test-Path -LiteralPath $secretFile)) {
        throw "Incomplete signing identity in $keyDir. Restore the original key and password files."
    }
    $oldPassword = $env:QINGJI_APK_PASSWORD
    try {
        if ($existing) {
            $encrypted = [IO.File]::ReadAllBytes($secretFile)
            $bytes = [Security.Cryptography.ProtectedData]::Unprotect($encrypted, $null, 'CurrentUser')
        } else {
            $bytes = New-Object byte[] 32
            $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
            try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
            $encrypted = [Security.Cryptography.ProtectedData]::Protect($bytes, $null, 'CurrentUser')
        }
        $env:QINGJI_APK_PASSWORD = [Convert]::ToBase64String($bytes)
        if (!$existing) {
            Invoke-BuildTool "$Jdk\bin\keytool.exe" @(
                '-J-Duser.language=en', '-J-Duser.country=US',
                '-genkeypair', '-keystore', $keyFile, '-storetype', 'PKCS12',
                '-storepass:env', 'QINGJI_APK_PASSWORD', '-alias', 'qingji',
                '-keyalg', 'RSA', '-keysize', '3072', '-validity', '10950',
                '-dname', 'CN=QingJi Personal')
            [IO.File]::WriteAllBytes($secretFile, $encrypted)
        }
        Invoke-BuildTool $java @('-jar', "$tools\lib\apksigner.jar", 'sign',
            '--ks', $keyFile, '--ks-key-alias', 'qingji', '--ks-pass', 'env:QINGJI_APK_PASSWORD',
            '--v4-signing-enabled', 'false', '--out', $SignedApk, $InputApk)
    } finally {
        $env:QINGJI_APK_PASSWORD = $oldPassword
    }
}

foreach ($file in @($android, $java, "$Jdk\bin\jar.exe", "$Jdk\bin\keytool.exe",
        "$tools\aapt2.exe", "$tools\zipalign.exe", "$tools\core-lambda-stubs.jar",
        "$tools\lib\d8.jar", "$tools\lib\apksigner.jar", "$PSScriptRoot\$source\AndroidManifest.xml")) {
    if (!(Test-Path -LiteralPath $file -PathType Leaf)) { throw "Missing $file. Check -Jdk and -Sdk." }
}
$build = Join-Path $PSScriptRoot 'build'
$work = Join-Path 'build' ([Guid]::NewGuid().ToString('N'))
$absoluteWork = Join-Path $PSScriptRoot $work
$null = New-Item -ItemType Directory -Path "$absoluteWork\classes","$absoluteWork\dex","$absoluteWork\gen" -Force
# aapt2 on Windows can fail on non-ASCII absolute project paths.
Push-Location -LiteralPath $PSScriptRoot
try {
    Invoke-BuildTool "$tools\aapt2.exe" @('compile', '--dir', "$source\res", '-o', "$work\res.zip")
    Invoke-BuildTool "$tools\aapt2.exe" @('link', '-I', $android, '--manifest', "$source\AndroidManifest.xml",
        '-A', "$source\assets", '--java', "$work\gen", '--min-sdk-version', '26', '--target-sdk-version', '35',
        '-o', "$work\unsigned.apk", "$work\res.zip")
    $files = Get-ChildItem -LiteralPath "$source\java","$work\gen" -Recurse -Filter '*.java' -File
    Invoke-BuildTool "$Jdk\bin\javac.exe" (@('-J-Duser.language=en', '-encoding', 'UTF-8', '-source', '8', '-target', '8',
        '-Xlint:-options', '-bootclasspath', "$android;$tools\core-lambda-stubs.jar",
        '-d', "$work\classes") + $files.FullName)
    Invoke-BuildTool "$Jdk\bin\jar.exe" @('cf', "$work\classes.jar", '-C', "$work\classes", '.')
    Invoke-BuildTool $java @('-cp', "$tools\lib\d8.jar", 'com.android.tools.r8.D8',
        '--release', '--min-api', '26', '--lib', $android, '--output', "$work\dex", "$work\classes.jar")
    Invoke-BuildTool "$Jdk\bin\jar.exe" @('uf', "$work\unsigned.apk", '-C', "$work\dex", 'classes.dex')
    Invoke-BuildTool "$tools\zipalign.exe" @('-f', '4', "$work\unsigned.apk", "$work\aligned.apk")
    Write-SignedApk "$work\aligned.apk" "$work\signed.apk"
    Invoke-BuildTool "$tools\zipalign.exe" @('-c', '4', "$work\signed.apk")
    Invoke-BuildTool $java @('-jar', "$tools\lib\apksigner.jar", 'verify', '--verbose', '--print-certs', "$work\signed.apk")
    $null = New-Item -ItemType Directory -Path (Split-Path -Parent $output) -Force
    Copy-Item -LiteralPath "$work\signed.apk" -Destination $output -Force
    Write-Output "APK: $output"
    Write-Output "SHA-256: $((Get-FileHash -LiteralPath $output -Algorithm SHA256).Hash)"
} finally {
    Pop-Location
    # Only remove this invocation's unique temporary directory.
    $resolved = (Resolve-Path -LiteralPath $absoluteWork).ProviderPath
    if ($resolved -eq $absoluteWork -and (Split-Path -Parent $resolved) -eq $build) {
        Remove-Item -LiteralPath $resolved -Force -Recurse
    }
}
