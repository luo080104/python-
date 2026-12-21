# SCUT Insight · 让动作解释正在发生的事

从首页问「华工合唱团多少人参演？」。按下大键，黄铜盘翻出 **2**，这个数落到「相关报道 2 篇」里。展开第一篇，英文原句中标出 **43 young singers**。这样，第一次使用的人也有机会分清检索数量和问题的答案。

## 检索台与校园水光

首页的深绿表面像一层薄釉。浅色波峰从旋钮边缘经过，暖金和薄荷绿的反光沿同一条波峰前行。轻点空白面时，扰动从接触点向外传，原有的线条也会弯曲。文字和输入框周围留出暗部，避免光斑盖住字。

从首页查到结果，画面边缘保留上一刻的水光。右侧的细金线取形于阅览室里的广州国际校区，塔、拱廊和长桥都画在岸上。逐行取样生成湖里的倒影，让波浪只打碎水下的线条。桥面有移动的亮点，两只白鹭缓慢飞过远岸。使用「国际校区」检索时，画幅会缩小并上移，给英文全称留出空间。屏幕宽度不超过 960 像素时省去这幅小景。

读原文和核对时，页面边缘的光减弱，刷新频率也随之降低。桌面动效响应指针。触摸屏上，松手后再判断轻点，滚动和长按选字不触发背景水圈。演示暂停时，画面停在当下。系统或网页设置为减少动效时，保留一幅静止构图。书院阅览室仍是唯一有日出的地方。

## 看过哪些界面

本轮检查了 46 个公开地址，其中 39 个返回成功，部分页面只给出需加载脚本的空框架。对其中 16 个产品或内容站点的公开样式表做了比较，另外阅读了动效与无障碍指南。下表中的时间来自样式声明，实际播放时长会随页面状态变化。本轮没有向这些网站上传项目数据。

| 参考 | 观察重点 | 在 SCUT Insight 里的决定 |
| --- | --- | --- |
| [Mingheng](https://www.mingheng.xin/#features)、[Stripe](https://stripe.com/)、[Linear](https://linear.app/) | Mingheng 的样式里可见 150、500、700 毫秒的节奏。Stripe 频繁使用 150 和 300 毫秒。 | 给点击、换页和叙事镜头不同的时间。按键先下沉，金属回弹稍慢，下一页的内容可以立即操作。 |
| [Raycast](https://www.raycast.com/)、[Readwise Reader](https://readwise.io/read)、[The Guardian](https://www.theguardian.com/international) | Raycast 常见 100、200、300 毫秒过渡。Reader 将短反馈和较长的展示动作分开。 | 回车走短行程，同一页改词更快。切检索方式保留输入、焦点及仍相关的展开状态。 |
| [TP–7](https://teenage.engineering/products/tp-7)、[Ableton Move](https://www.ableton.com/en/move/)、[Arturia MiniFreak](https://www.arturia.com/products/hardware-synths/minifreak/overview) | 固定外壳、受力件、指针和刻度怎样共同表达状态。 | 外圈与基座固定，旋钮顶盖朝手指的落点倾斜。排名滑杆有固定刻度、磨砂槽和可拖动的黄铜轴。 |
| [Apple Books](https://www.apple.com/apple-books/)、[Apple News](https://www.apple.com/apple-news/) | 纸面层级、局部过渡、文字优先。 | 同一段内换句只移动高亮。真正换段才有纸页的折光。红丝带跟随选中的句子，点它可以收藏和取消。 |
| [大都会艺术博物馆](https://www.metmuseum.org/art/collection)、[故宫博物院](https://www.dpm.org.cn/)、[荷兰国立博物馆](https://www.rijksmuseum.nl/en/collection)、[Google Arts & Culture](https://artsandculture.google.com/) | 进入馆藏时保持对象和来路清楚。 | 入口建筑先亮窗，主题入口先走光，校对镜先扫过纸面。返回时只照亮刚才选过的内容。 |

## 哪些动作值得保留

- **按住再松手。** [Josh Comeau 的实体按钮](https://www.joshwcomeau.com/animation/3d-button/)和[阴影分析](https://www.joshwcomeau.com/css/designing-shadows/)提供了受力与光源的参考。这里给小键配固定底槽，按下时键帽向下、阴影收短，松手后反光越过边线。大旋钮沿用提供的原片位姿，顶盖、滚花套筒和轴心分别投影。取消时从最后一次绘出的姿态复位，旧数字立即清除。
- **跟住同一颗星。** [Fluent 2](https://fluent2.microsoft.design/motion) 和 [Motion 布局动画](https://motion.dev/docs/react-layout-animations)强调对象连续性。先锁定 180 毫秒，镜头接近后退到左侧。标签保持可读字号。发光点、瞄准刻度和连线起点共用逐帧投影。手机先走竖线，到支路才分光。返回中途另点一颗星，起点沿用当时屏幕上的位置。
- **切换时保留阅读进度。** [Carbon](https://carbondesignsystem.com/elements/motion/overview/)、[Spectrum](https://spectrum.adobe.com/page/motion/) 和 [Emil Kowalski](https://emilkowal.ski/ui/good-vs-great-animations) 的案例帮助区分高频操作和展示性动作。排名重排时，同一篇报道和两端连线一起移动。原文核对重播光路时，两栏正文和各自的滚动位置保留。
- **只在书院阅览室日出。** 以[华工广州国际校区校园风光](https://www2.scut.edu.cn/gzic/30322/list.htm)的建筑为参照。切换湖光和长桥时，继承同一轮日出的进度。倒影取样于当前岸边建筑，反射亮带跟随太阳，点水面可激起局部涟漪。
- **允许中止。** 参考 [web.dev 动画性能](https://web.dev/articles/animations-guide)、[WCAG 交互动效](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html) 和[触控目标](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)。演示可暂停、继续或退出。系统打开减少动态效果时，检索跳过等待，主题卡直接可用，检查演示落到结果帧。

## 当前边界

检索使用深绿珐琅和黄铜，阅读使用纸张和校园插画，校对镜使用玻璃折射。网页由本地字体、静态素材和浏览器原生 Canvas、SVG、CSS 及 Web Animations API 构成。案例仅用于分析，没有引入这些产品的代码、字体或图片。无障碍扫描工具只参与开发检查。

[测试方法与结果](QA.md) · [构建与使用](README.md)
