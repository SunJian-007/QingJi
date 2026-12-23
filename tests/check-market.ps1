param(
    [switch] $Live,
    [string] $Jdk,
    [string] $JsonJar,
    [string] $Sdk
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
. "$root\scripts\toolchain.ps1"
$Jdk = Resolve-QingJiJdk $Jdk
$JsonJar = Resolve-QingJiJsonJar $JsonJar
$src = Join-Path $root 'app\src\main\java\cn\qingji\portfolio'
$out = Join-Path $root 'build\market-tests'
$null = New-Item -ItemType Directory -Force -Path $out
$classPath = "$out;$JsonJar"
$tests = @('MarketTest', 'ExposureTest', 'FeedsTest', 'FittingTest')
$files = @("$src\Market.java", "$src\Exposure.java", "$src\Feeds.java", "$src\Fitting.java")
# Keep the real JSON library ahead of Android's compile-only stubs for JVM tests.
$android = $null
try {
    $android = Join-Path (Resolve-QingJiSdk $Sdk) 'platforms\android-35\android.jar'
} catch {
    if ($Sdk) { throw }
}
if ($android -and (Test-Path -LiteralPath $android -PathType Leaf)) {
    $classPath += ";$android"
    $files += @("$src\ClosingJob.java", "$src\MainActivity.java")
    $tests += 'ClosingTest'
} elseif ($Sdk) {
    throw 'Missing Android SDK Platform 35.'
} else {
    Write-Output 'Skipping ClosingTest (optional Android SDK Platform 35 not found).'
}
foreach ($test in $tests) { $files += "$PSScriptRoot\$test.java" }
& "$Jdk\bin\javac.exe" '-J-Duser.language=en' -encoding UTF-8 -cp $classPath -d $out @files
if ($LASTEXITCODE) { throw 'Test compilation failed.' }
$flags = @()
if ($Live) { $flags += '--live' }
foreach ($test in $tests) {
    & "$Jdk\bin\java.exe" '-Dfile.encoding=UTF-8' '-Dstdout.encoding=UTF-8' -cp $classPath "cn.qingji.portfolio.$test" @flags
    if ($LASTEXITCODE) { throw "$test failed." }
}
