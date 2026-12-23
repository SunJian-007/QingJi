<p align="center"><img src="docs/icon.svg" height="74" width="74" alt="晴基图标"></p>
<h1 align="center">晴基 · QingJi</h1>
<p align="center">在 Android 上看基金估值、记买卖、查累计收益。无广告，无需登录。</p>
<p align="center">
  <a href="https://github.com/SunJian-007/QingJi/actions/workflows/ci.yml"><img src="https://github.com/SunJian-007/QingJi/actions/workflows/ci.yml/badge.svg?branch=main" alt="测试与构建状态"></a>
  <a href="https://github.com/SunJian-007/QingJi/releases/latest"><img src="https://img.shields.io/github/v/release/SunJian-007/QingJi?color=265AED&amp;label=APK" alt="最新版本"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-16865b" alt="MIT License"></a>
</p>
<p align="center">
  <strong><a href="https://github.com/SunJian-007/QingJi/releases/latest/download/QingJi.apk">下载 Android 安装包</a></strong>
  · <a href="https://github.com/SunJian-007/QingJi/releases/latest">发布说明与校验值</a>
  · <a href="docs/USAGE.md">使用指南</a>
  · <a href="docs/BUILDING.md">从源码构建</a>
</p>

<p align="center">
  <img src="docs/screenshots/home.png" width="32%" alt="首页，持仓金额、估值和今日盈亏">
  <img src="docs/screenshots/detail.png" width="32%" alt="基金详情，业绩曲线和买卖标记">
  <img src="docs/screenshots/log.png" width="32%" alt="交易记录，待确认与已确认的买卖">
</p>
<p align="center"><sub>持仓总览 · 业绩走势 · 交易记录　｜　截图使用虚构数据</sub></p>

## 第一次使用

适用于 **Android 8.0 及以上**，需要可用的 Android System WebView。在手机上下载并打开 [QingJi.apk](https://github.com/SunJian-007/QingJi/releases/latest/download/QingJi.apk)。升级时直接覆盖安装，**卸载或清除应用数据会丢失本机记录**。

1. **添加基金**　点首页右上角「添加」，按名称或六位代码搜索，核对 A、C 等份额类别。只想关注走势时，点星标加入自选。
2. **记录持仓**　已有持仓可以填份额和单位成本，也可以填持有金额和持有收益。新买入可以直接从第一笔交易开始记。已包含在期初余额里的交易无需重复录入。
3. **核对买卖**　在基金详情按金额记买入、按份额记卖出。点「交易记录」查看确认状态，按实际回单更正。晴基只在本机记账，无法向交易平台下单或撤单。

## 一笔买入怎样影响收益

假设周三和周四都是交易日。周三 14 点在原平台买入 1,000 元，随后在晴基记录这笔买入。若周三正式净值是 1.25 元且手续费为零，使用自动确认时，周四打开或刷新应用会记入 800 份。**这 1,000 元本金不会计作收益。** 净值尚未公布时，记录会继续等待。

| 想知道什么 | 在哪里看 |
| --- | --- |
| 今天大概涨跌多少 | 首页标明「估算」或「净值」以及数据时间。盘中在前台约每分钟刷新，支持手动刷新。 |
| 在哪个位置买入或卖出 | 「业绩走势」按成交净值日标注红色买点和绿色卖点。点标记查看当天的交易。 |
| 卖出以后总共赚了多少 | 「我的收益」把已实现收益与按公布净值计算的持有盈亏相加，清仓后仍保留记录。 |

自动确认按北京时间 15 点划分申请时段，内置 2023–2027 年沪市交易日历。QDII、FOF、暂停申赎或确认周期特殊的产品，建议选择「等回单」。[查看确认规则、计算方法和使用示例](docs/USAGE.md)

## 数据与隐私

- 应用只申请联网权限。持仓份额、成本、自选和交易记录保存在应用私有存储，没有广告、统计 SDK 或云端账户。
- 查询时会将搜索词、基金或证券代码等发送给天天基金和腾讯证券。第三方公开接口可能延迟、变更或中断。缺少估算依据时，页面显示最近公布的净值及日期或留空。
- 盘中估算参考跟踪指数、场内 ETF 或已披露重仓股，可能偏离实际净值。请以基金公司和交易平台的记录为准。本项目仅用于个人记账和行情参考，不提供投资建议。

## 开发与贡献

Android 原生层使用 Java，界面在 WebView 中加载随 APK 打包的本地 HTML、CSS 和 JavaScript。Windows 下安装 JDK 21、Android SDK Platform 35 和 Build-Tools 35.0.0 后运行 `./build.ps1`。详见[构建、签名与测试](docs/BUILDING.md)。

| 目录 | 内容 |
| --- | --- |
| [app/src/main/java](app/src/main/java/cn/qingji/portfolio) | Android 入口、本地存储、行情和持仓数据解析 |
| [app/src/main/assets](app/src/main/assets) | 界面、估值计算、交易日历、交易账本与图表 |
| [tests](tests) | JavaScript 单元测试、JVM 行情测试和浏览器界面测试 |
| [scripts](scripts) · [.github](.github) | 工具链配置、持续集成和反馈模板 |

欢迎[反馈问题或提出建议](https://github.com/SunJian-007/QingJi/issues/new/choose)。请先移除个人持仓等敏感信息。安全问题请使用[私密报告渠道](SECURITY.md)。

[贡献指南](CONTRIBUTING.md) · [更新日志](CHANGELOG.md) · [发布流程](docs/RELEASING.md)

## 许可

源码采用 [MIT 许可证](LICENSE)。行情、基金资料等第三方数据的权利归各自权利人所有，使用时请遵守数据提供方的条款。
