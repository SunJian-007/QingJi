param(
    [switch] $Live,
    [string] $Jdk,
    [string] $JsonJar
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
. "$root\scripts\toolchain.ps1"
$Jdk = Resolve-QingJiJdk $Jdk
$JsonJar = Resolve-QingJiJsonJar $JsonJar
$src = Join-Path $root 'app\src\main\java\cn\qingji\portfolio'
$out = Join-Path $root 'build\market-tests'
$null = New-Item -ItemType Directory -Force -Path $out
& "$Jdk\bin\javac.exe" '-J-Duser.language=en' -encoding UTF-8 -cp $JsonJar -d $out "$src\Market.java" "$src\Exposure.java" "$PSScriptRoot\MarketTest.java" "$PSScriptRoot\ExposureTest.java"
if ($LASTEXITCODE) { throw 'Test compilation failed.' }
$flags = @()
if ($Live) { $flags += '--live' }
foreach ($test in @('MarketTest','ExposureTest')) {
    & "$Jdk\bin\java.exe" '-Dfile.encoding=UTF-8' '-Dstdout.encoding=UTF-8' -cp "$out;$JsonJar" "cn.qingji.portfolio.$test" @flags
    if ($LASTEXITCODE) { throw "$test failed." }
}
