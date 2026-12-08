# 正式版首次归档实录

在 390 × 844 的云端触屏 WebKit 打开[正式游戏](https://zhouye77.github.io/match3-demo/)，进入浅湾拾贝，实际点选三个扇贝。以下五秒录像保留了这三次输入的原始节奏。

![三枚扇贝沿弧线飞入收纳匣，三张同类一起亮边并出现归档印](first-match.gif)

[下载 H.264 录像](first-match.mp4)

## 正式网址的实际录像帧

| 触屏视口 | 普通动态 | 减少动态 |
| --- | --- | --- |
| 390 × 844 | [三次飞行与归档](390-normal.jpg) | [入匣标记与归档](390-reduced.jpg) |
| 320 × 568 | [三次飞行与归档](320-normal.jpg) | [入匣标记与归档](320-reduced.jpg) |

图下为原录像内的秒数。在 390 × 844 的普通模式中，三次飞牌可见约 0.63、0.63 和 0.71 秒，归档印可见约 1.35 秒。减少动态时，印记可见约 1.53 秒。云端 WebKit 帧间隔中位数为 16 毫秒，P95 为 64 毫秒。实体 iPhone 上的实际帧率和手感尚待验证。

[游戏提交](https://github.com/zhouye77/match3-demo/commit/1157a2de50d2aedfd78d0eead478a983f25dc7f6) · [Pages 部署](https://github.com/zhouye77/match3-demo/actions/runs/48046810438) · [正式网址触屏测试与录像](https://github.com/zhouye77/match3-demo/actions/runs/48046807694)
