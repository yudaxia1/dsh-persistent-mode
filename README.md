# ∞ DSH Persistent Mode · 持续模式

**任务交给 AI。跑多久、能改什么，你说了算。**

在 DeepSeek Harness Web 的模型菜单里点 **∞**，给下一项任务设定时限。你可以继续用当前的 DeepSeek 模型，随时查看进度，或把任务切换为「只报告」。

**[下载 v0.1.1 安装包](https://github.com/yudaxia1/dsh-persistent-mode/raw/refs/heads/main/release/dsh-persistent-lab-0.1.1.tgz)** · [校验值](release/dsh-persistent-lab-0.1.1.tgz.sha256) · [安装与卸载](#安装) · [Windows 独立试用](TRIAL.md)

![在模型菜单的推理滑杆右端开启持续模式](evidence/model.png)

![输入框上方的计时气泡和原生模型选择器](evidence/composer.png)

## 试一次

假如发布前还有 20 分钟，你想让 AI 查清构建失败的原因，同时保留现场。

1. 点模型菜单里的 **∞**，再点输入框上方的计时气泡。
2. 把时间设为 **20 分钟**，勾选 **只报告** 并保存。
3. 发送任务。

> 读取现有构建日志，找出最早失败的步骤。列出相关文件、错误原文和建议的修复顺序。证据不够的地方请明确说明。

## 已经有 /goal，还能多做什么？

DSH 的原生 Goal 负责自动续轮。这个插件把控制范围缩小到你正在执行的那一项任务。

| 你关心的问题 | 持续模式提供的控制 |
| --- | --- |
| 最多跑多久？ | 默认 30 分钟、最多追加 8 个自动轮次，先到任一上限就停止自动推进。等待和暂停也计时。 |
| 中途改变主意，能让它只看不改吗？ | 切换为「只报告」后，后续工具调用限制为读取、搜索、查询和汇报等操作。本次任务不能再切回写入。 |
| 怎么看出它在重复尝试？ | 当相邻轮次中相同工具以相同参数反复失败时，插件会提示。 |
| 怎么核对结果？ | 展开气泡查看最近的工具结果、后台任务状态和退出码。完成标记与测试结果分开显示。 |

**停止范围**　关闭持续模式会停止自动推进。已经启动的后台作业可能仍在运行，可在详情中单独处理。「只报告」不会撤销已发出的操作。模型请求仍按服务商规则计费，时间与轮次上限不能保证费用上限。

## 安装

- 适用环境为 DSH Web `0.3.0-rc.3` 或 `0.3.0-rc.4` 的标准会话，Node.js 版本范围为 `^24.22.3 || >=26.13.1`。
- 从本仓库的 [release 文件夹](release) 下载 `dsh-persistent-lab-0.1.1.tgz`。本项目的仓库名是 `yudaxia1/dsh-persistent-mode`，安装包名为 `dsh-persistent-lab`。请使用这个本地文件安装，避免装到其他同名插件。
- 退出目标 Web 服务，在下载目录中运行以下命令。

```powershell
dsh plugin --profile web add ./dsh-persistent-lab-0.1.1.tgz
dsh web
```

## 卸载

先停止活动目标、检查后台任务并退出 Web 服务，执行下方命令后重启。

```powershell
dsh plugin --profile web remove dsh-persistent-lab
```

## 验证记录

**v0.1.1** 通过 28 项本地测试，并在 DSH Web rc.3 与 rc.4 上验证了模型菜单、档位切换、计时气泡、草稿保留和深色窄屏显示。

**v0.1.0** 使用真实 DeepSeek Flash 做了两轮只读验收。用户只提交一次任务，第一轮读取订单表，DSH 自动续轮后模型核算出 3 笔已支付订单、合计 42.60，并标记目标完成。原文件保持不变。[查看这次验收的脱敏记录](evidence/proof.json)。其中的安装包哈希属于 v0.1.0。

更多界面截图可查看[普通推理滑杆](evidence/picker.png)、[深色窄屏菜单](evidence/mobile-menu.png)和[只报告气泡](evidence/mobile.png)。

## 从源码构建

在兼容的 Node.js 环境下执行以下命令。构建和单元测试不需要模型凭据。

```sh
npm ci
npm run check
npm pack
```

`src/host` 负责目标控制、工具限制与记录，`src/client` 负责模型菜单和输入区。仓库中的 `lib` 为构建产物，`release` 保留通过安装验证的原始归档。自行打包时会包含当前 README，归档哈希可能不同。

可选 Web 检查需要 Chrome、DeepSeek 配置和装有 DSH 的测试目录。`DSH_TEST_ROOT` 默认指向 `.verification/rc4`，准备步骤见[试用说明](TRIAL.md)。`npm run test:web` 只验证界面，`npm run test:flash` 会提交真实订单示例并产生 API 用量。测试和试用脚本仅在本机运行，正式插件不读取密钥文件。
