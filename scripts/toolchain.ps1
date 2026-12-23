# Shared Windows tool discovery. The private properties file contains paths only.
function Get-QingJiPathSetting([string]$Name) {
    $root = Split-Path -Parent $PSScriptRoot
    $file = Join-Path $root 'local.properties'
    if (!(Test-Path -LiteralPath $file -PathType Leaf)) { return }
    foreach ($line in (Get-Content -LiteralPath $file -Encoding UTF8)) {
        if ($line -match '^\s*(sdk\.dir|java\.home|json\.jar)\s*=\s*(.+?)\s*$' -and $Matches[1] -eq $Name) {
            $path = $Matches[2].Trim('"')
            # Android Studio may write escaped drive separators and double backslashes.
            if ($path -match '^[a-z]\\?:') { $path = $path.Replace('\:', ':').Replace('\\', '\') }
            if (![IO.Path]::IsPathRooted($path)) { $path = Join-Path $root $path }
            return $path
        }
    }
}

function Resolve-QingJiJdk([string]$Path) {
    if (!$Path) { $Path = Get-QingJiPathSetting 'java.home' }
    if (!$Path) { $Path = $env:JAVA_HOME }
    if (!$Path) {
        $javac = Get-Command javac.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($javac) { $Path = Split-Path -Parent (Split-Path -Parent $javac.Source) }
    }
    if (!$Path) { $Path = Join-Path $env:ProgramFiles 'Android\Android Studio\jbr' }
    if (!(Test-Path -LiteralPath "$Path\bin\javac.exe" -PathType Leaf)) {
        throw "JDK not found at '$Path'. Pass -Jdk or set java.home in local.properties or JAVA_HOME."
    }
    return (Resolve-Path -LiteralPath $Path).ProviderPath
}

function Resolve-QingJiSdk([string]$Path) {
    if (!$Path) { $Path = Get-QingJiPathSetting 'sdk.dir' }
    if (!$Path) { $Path = $env:ANDROID_HOME }
    if (!$Path) { $Path = $env:ANDROID_SDK_ROOT }
    if (!$Path) { $Path = Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
    if (!(Test-Path -LiteralPath $Path -PathType Container)) {
        throw "Android SDK not found at '$Path'. Pass -Sdk or set sdk.dir in local.properties or ANDROID_HOME."
    }
    return (Resolve-Path -LiteralPath $Path).ProviderPath
}

function Resolve-QingJiJsonJar([string]$Path) {
    if (!$Path) { $Path = Get-QingJiPathSetting 'json.jar' }
    if (!$Path) { $Path = $env:QINGJI_JSON_JAR }
    if (!$Path) {
        $gradle = $env:GRADLE_USER_HOME
        if (!$gradle) { $gradle = Join-Path $env:USERPROFILE '.gradle' }
        $Path = Get-ChildItem -LiteralPath "$gradle\caches\modules-2\files-2.1\org.json\json\20201115" -Filter 'json-20201115.jar' -File -Recurse -ErrorAction SilentlyContinue |
            Select-Object -First 1 -ExpandProperty FullName
    }
    if (!$Path) { $Path = Join-Path $env:USERPROFILE '.m2\repository\org\json\json\20201115\json-20201115.jar' }
    if (!(Test-Path -LiteralPath $Path -PathType Leaf)) {
        throw 'Missing org.json test jar. Pass -JsonJar or set json.jar in local.properties (tested with 20201115).'
    }
    return (Resolve-Path -LiteralPath $Path).ProviderPath
}
