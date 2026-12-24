# 从源码构建晴基

在 Windows 上打开 PowerShell，进入仓库根目录执行命令。只想安装应用时，可直接下载 [README 中的发布版](../README.md)。

## 准备工具

| 用途 | 需要的工具 |
| --- | --- |
| 生成 APK | Windows PowerShell 5.1 或 PowerShell 7、完整 JDK 21、Android SDK Platform 35、Android SDK Build-Tools 35.0.0 |
| 安装到测试设备 | Android SDK Platform-Tools 中的 `adb` |
| 运行计算与交易测试 | Node.js 16 或更高版本 |
| 运行界面测试 | Python 3.9 或更高版本、Chrome 或 Chromium |
| 运行行情解析测试 | JDK 21 和一个 `org.json` JAR |

可在 Android Studio 的 SDK Manager 里选择 Android 15（API 35），在 SDK Tools 中打开版本详情并勾选 Build-Tools 35.0.0。构建脚本直接调用 JDK 和 SDK 工具，准备好工具后可离线构建，无需 Gradle 或 npm 依赖。

## 选择工具路径

[`scripts/toolchain.ps1`](../scripts/toolchain.ps1) 统一为构建和行情测试查找工具。命令行参数优先，其次是根目录下的 `local.properties`、环境变量和默认位置。

| 参数 | 本地配置项 | 环境变量 | 最后查找的位置 |
| --- | --- | --- | --- |
| `-Sdk` | `sdk.dir` | `ANDROID_HOME`、`ANDROID_SDK_ROOT` | `%LOCALAPPDATA%\Android\Sdk` |
| `-Jdk` | `java.home` | `JAVA_HOME` | PATH 中的 `javac.exe`，再查 Android Studio 默认安装目录的 `jbr` |
| `-JsonJar` | `json.jar` | `QINGJI_JSON_JAR` | Gradle 或 Maven 本机缓存中的 `json-20201115.jar` |

若默认路径无法使用，可以在本机新建 UTF-8 编码的 `local.properties`。以下路径仅作示例，请换成实际安装位置。路径可以包含空格，相对路径以仓库根目录为准。只需配置用到的项。该文件由 Git 忽略。

```properties
sdk.dir=C:/Android/Sdk
java.home=C:/Program Files/Java/jdk-21
json.jar=C:/tools/json-20201115.jar
```

## 构建并验证

```powershell
.\build.ps1
Get-FileHash -LiteralPath .\dist\QingJi.apk -Algorithm SHA256
```

也可以每次指定路径。

```powershell
.\build.ps1 -Sdk 'C:\Android\Sdk' -Jdk 'C:\Program Files\Java\jdk-21'
```

脚本会编译资源、打包本地页面、编译 Java、生成 DEX、对齐并签名，再检查对齐和签名。成功后输出 `dist\QingJi.apk` 及其 SHA-256 摘要。包名和版本位于 [AndroidManifest.xml](../app/src/main/AndroidManifest.xml)。

### 签名与升级

- 首次构建会在 `%USERPROFILE%\.android\qingji-private\` 生成 `release.p12` 和 `password.dpapi`，后续构建自动复用。请勿提交、上传或公开这两个文件。
- 口令受当前 Windows 用户的 DPAPI 保护。发布维护者应备份签名文件及能恢复对应用户密钥的系统环境，并验证可以恢复。仅复制这两个文件到新机器可能无法解密口令。丢失原签名将影响现有用户的覆盖升级。
- 每台开发机首次构建会生成独立签名，本地 APK 通常无法直接覆盖 GitHub 发布版。请优先使用独立模拟器或测试设备，避免为换签名卸载已有应用。卸载会清除本机持仓和交易记录。

## 测试

以下测试使用本地数据。界面测试在隔离的无头浏览器中模拟连续三个交易日，覆盖交易确认、盈亏日历、下拉刷新、全卖份额精度与手续费选择，不会操作真机。

```powershell
node .\tests\core.test.js
node .\tests\calendar.test.js
node .\tests\ledger.test.js
node .\tests\sources.test.js
node .\tests\profit.test.js
python .\tests\ui-smoke.py
python .\tests\profit-ui.py
```

应用使用 Android 内置的 `org.json`。桌面 JVM 测试需要单独提供此库，已验证的 Maven 坐标为 `org.json:json:20201115`。可从 [Maven Central 对应目录](https://repo.maven.apache.org/maven2/org/json/json/20201115/) 获取 `json-20201115.jar` 并存放在仓库外。脚本不会自动下载该文件。

```powershell
.\tests\check-market.ps1 -JsonJar 'C:\tools\json-20201115.jar'
```

若已配置 JAR 路径或本机有对应缓存，可直接执行以下命令。检测到 Android SDK Platform 35 时还会校验收盘任务的日程与采样逻辑，可通过 `-Sdk` 显式指定 SDK 路径。第一行只测试解析逻辑，第二行还会访问行情服务，结果受网络和接口可用性影响。

```powershell
.\tests\check-market.ps1
.\tests\check-market.ps1 -Live
```

## 在测试设备上调试

确保 `adb` 在 PATH 中。先确认目标设备，再把下面的示例序列号替换成测试设备的序列号。

```powershell
adb devices
adb -s emulator-5554 install -r .\dist\QingJi.apk
adb -s emulator-5554 shell am start -W -n cn.qingji.portfolio/.MainActivity
```

安装后可以检查首页行情、用测试数据记一笔买入，再关掉应用重新打开，验证记录还在。若出现签名冲突，请确认是否在混用不同来源的安装包。提交问题前请移除日志和截图中的设备序列号、持仓金额及其他个人信息。
