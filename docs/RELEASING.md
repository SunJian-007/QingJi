# 发布晴基

版本标签形如 `v1.1.0`。GitHub Actions 用临时签名验证构建，正式发布由持有原始签名的维护者在受信任的本机完成。已发布的标签和安装包保持不变，修复通过新版本发布。

## 发布前

1. 审查变更，特别是签名脚本、网络请求、本地数据迁移和交易日历。更新 [AndroidManifest.xml](../app/src/main/AndroidManifest.xml) 的 `versionName`，递增 `versionCode`，保持包名为 `cn.qingji.portfolio`。
2. 更新 [CHANGELOG.md](../CHANGELOG.md)、使用指南和必要的示例图。按[构建说明](BUILDING.md)运行离线测试和联网检查，记录接口异常。用测试数据验证旧版本覆盖安装、待确认交易和重新打开后收益一致。
3. 合并到 `main` 后确认本地工作区干净，`HEAD` 与远端 `main` 一致，且[对应提交的 CI](https://github.com/SunJian-007/QingJi/actions/workflows/ci.yml) 全部通过。
4. 核实原始发布密钥在本机可用。请勿在签名环境执行未经审阅的 PR 代码。准备好已登录的 GitHub CLI，确认当前账号和目标仓库。

## 构建与校验

在 Windows PowerShell 中从项目根目录执行。以下版本仅供示例，发布时使用清单中的新版本。

```powershell
$version = '1.1.0'
$tag = "v$version"
$repo = 'SunJian-007/QingJi'
.\build.ps1
. .\scripts\toolchain.ps1
$sdk = Resolve-QingJiSdk
$jdk = Resolve-QingJiJdk
& "$jdk\bin\java.exe" -jar "$sdk\build-tools\35.0.0\lib\apksigner.jar" verify --verbose --print-certs dist\QingJi.apk
& "$sdk\build-tools\35.0.0\aapt.exe" dump badging dist\QingJi.apk | Select-String 'package:|sdkVersion|uses-permission'
```

检查签名验证通过且证书 SHA-256 与前一正式版一致。首个公开版本的签名证书 SHA-256 如下。

```text
b94df39b646285614443df2dc279481cfe7400f945e1c93f766d085644734f4d
```

若签名不同，请先找回原签名。核实包名、版本和权限，按最终 APK 字节生成校验文件。把更新内容、限制、升级说明和摘要写入本机 `dist/release.md`。

```powershell
$hash = (Get-FileHash -LiteralPath dist\QingJi.apk -Algorithm SHA256).Hash.ToLowerInvariant()
"$hash  QingJi.apk" | Set-Content -LiteralPath dist\SHA256SUMS.txt -Encoding ascii
```

## 创建标签与发布草稿

逐步检查操作结果。为保证 README 下载地址稳定，保留附件名 `QingJi.apk` 和 `SHA256SUMS.txt`。

```powershell
git tag -a $tag -m "晴基 $tag"
git push origin "refs/tags/$tag"
gh release create $tag --repo $repo --verify-tag --draft --title "晴基 $tag" --notes-file dist/release.md dist/QingJi.apk dist/SHA256SUMS.txt
gh release view $tag --repo $repo --json url,tagName,isDraft,assets
```

确认附件数量为两份且摘要正确。正式版发布后，从公开地址重新下载，核对本地和远端的安装包一致。

```powershell
gh release edit $tag --repo $repo --draft=false --latest
$target = Join-Path $env:TEMP ([guid]::NewGuid().ToString('N'))
gh release download $tag --repo $repo -D $target
if ((Get-FileHash "$target\QingJi.apk").Hash -ne $hash) { throw 'APK checksum mismatch' }
if ((Get-Content "$target\SHA256SUMS.txt" -Raw).Trim() -ne "$hash  QingJi.apk") { throw 'Checksum file mismatch' }
gh release view --repo $repo --json url,tagName,isDraft,isPrerelease
```

最后核对 [README 下载入口](https://github.com/SunJian-007/QingJi/releases/latest/download/QingJi.apk) 和发布标签指向的提交。
