<p align="center"><img src="docs/icon.svg" height="74" width="74" alt="晴基图标"></p>
<h1 align="center">晴基 · QingJi</h1>
<p align="center">在 Android 上看基金估值、记买卖、用日历查盈亏。无广告，无需登录。</p>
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
  <img src="docs/screenshots/profit.png" width="32%" alt="盈亏日历和本月各只基金的盈亏明细">
</p>
<p align="center"><sub>持仓总览 · 业绩走势 · 盈亏日历　｜　截图使用虚构数据</sub></p>

## [v1.4.0](https://github.com/SunJian-007/QingJi/releases/tag/v1.4.0) · 下拉刷新与卖出记账

- **下拉刷新**　在首页顶部下拉，看到「松开刷新」后放手，想取消就往回推。手动或自动刷新时，右上角的图标会平稳转动。
- **卖出手续费**　新记录默认选中 0%，也可选 0.5%、1.5% 或「按金额」。例如回单写着手续费 2.35 元，选「按金额」填入 2.35 即可。[查看卖出示例](docs/USAGE.md#卖出手续费示例)
- **全部卖出**　输入框显示两位小数，记账时使用完整可卖份额，避免清仓后留下零头。

## 第一次使用

适用于 **Android 8.0 及以上**，需要可用的 Android System WebView。在手机上下载并打开 [QingJi.apk](https://github.com/SunJian-007/QingJi/releases/latest/download/QingJi.apk)。升级时直接覆盖安装，**卸载或清除应用数据会丢失本机记录**。

1. **添加基金**　点首页右上角「添加」，按名称或六位代码搜索，核对 A、C 等份额类别。只想关注走势时，点星标加入自选。
2. **记录持仓**　已有持仓可以填份额和单位成本，也可以填持有金额和持有收益。新买入可以直接从第一笔交易开始记。已包含在期初余额里的交易无需重复录入。
3. **核对买卖**　在基金详情按金额记买入、按份额记卖出。点「交易记录」查看确认状态，按实际回单更正。晴基只在本机记账，无法向交易平台下单或撤单。
4. **查盈亏**　点首页总资产旁的「盈亏日历」，切换当日、本周、本月、今年和累计。点日期查看各只基金的盈亏，也可以从年份逐级查看月份和日期。

日历按期初持仓和已确认的买卖记录计算，剔除本金进出。「估」表示包含今日估算，累计按公布净值计算，包含已清仓基金。历史记录不完整时只能统计有依据的部分。[了解计算方法](docs/USAGE.md#盈亏日历)

## 选择估值数据源

在基金详情的净值下方点 **自动选择**，可以对这只基金单独设置「数据源 1」到「数据源 5」。每项列出最近可用的涨跌幅、时间、平均误差和实际核对天数。没有报价的项仍可设为首选，暂时缺失时自动切换，恢复后切回。

- 默认按编号从可用报价中选择。近 20 个交易日内有至少 5 天可核对的候选后，优先使用其中平均绝对误差最小的一项。
- 应用在本机把收盘附近保存的估算涨跌幅与同一天正式公布的涨跌幅核对。样本随使用积累，不补造历史估值。正式净值公布后优先显示正式数据。
- 系统允许时，在北京时间工作日 15:06 后尝试联网采样。后台限制、断网、行情延迟等都可能造成缺失。[查看详细规则](docs/USAGE.md)

## 一笔买入怎样影响收益

假设周三和周四都是交易日。周三 14 点在原平台买入 1,000 元，随后在晴基记录这笔买入。若周三正式净值是 1.25 元且手续费为零，使用自动确认时，周四打开或刷新应用会记入 800 份。**这 1,000 元本金不会计作收益。** 净值尚未公布时，记录会继续等待。

| 想知道什么 | 在哪里看 |
| --- | --- |
| 今天大概涨跌多少 | 首页标明「估算」或「净值」以及数据时间。盘中在前台约每分钟刷新，支持手动刷新。 |
| 在哪个位置买入或卖出 | 「业绩走势」按成交净值日标注红色买点和绿色卖点。点标记查看当天的交易。 |
| 卖出以后总共赚了多少 | 「我的收益」把已实现收益与按公布净值计算的持有盈亏相加，清仓后仍保留记录。 |

自动确认按北京时间 15 点划分申请时段，内置 2023–2027 年沪市交易日历。QDII、FOF、暂停申赎或确认周期特殊的产品，建议选择「等回单」。[查看确认规则、计算方法和使用示例](docs/USAGE.md)

## 数据与隐私

- 应用使用联网、查看网络状态和重启后恢复调度三项普通权限。持仓份额、成本、自选、交易记录和估算误差保存在应用私有存储，没有广告、统计 SDK 或云端账户。
- 查询时会将搜索词、基金或证券代码等发送给第三方行情服务，后台采样也会按基金代码联网查询。第三方公开接口可能延迟、变更或中断。缺少估算依据时，页面显示最近公布的净值及日期或留空。
- 盘中估算可能采用公开估算数据、指数或 ETF、已披露重仓资产、历史收益拟合等方式，可能偏离实际净值。请以基金公司和交易平台的记录为准。本项目仅用于个人记账和行情参考，不提供投资建议。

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
