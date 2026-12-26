# 入门课离线单文件

把构建出的 HTML 文件发给对方。收到后保存到设备，用支持 JavaScript 的浏览器打开。文件里有 24 课、72 句英语和 4 张插图。每句各有一条常速和慢读音频，共 144 条。两种音频均按原速播放。点「在线完整版」才会打开 soundoa.cn。

- 如果手机的文件预览或聊天软件只显示第一句，请用浏览器打开。部分手机不支持在浏览器中打开本地 HTML，可以改用[在线入门课](https://soundoa.cn/learn.html)。
- 浏览器允许本地文件存储时，学习进度会保存在这台设备上。请保留原文件和路径。改名、移动、切换浏览器或换设备都可能看不到之前的进度。离线文件与在线版没有进度同步。
- 跟读录音需要浏览器支持麦克风并授权。不给权限也能听、跟读和答题。录音只在当前页面内回放。
- 离线文件不会自动更新。发新版前重新打包和测试。

## 构建和验证

使用 Node.js 22 或更高版本。从仓库根目录执行以下 PowerShell 命令。依赖单独装到工具目录，仓库无需安装依赖。构建需要 esbuild 和 linkedom，浏览器验证另需 Playwright 与 Edge。

```powershell
$tools = 'E:/GPTData/Workspaces/ASound-portable-tools'
$env:NODE_PATH = "$tools/node_modules"
npm.cmd install --prefix $tools --no-save --ignore-scripts --no-audit --no-fund esbuild@0.25.12 linkedom@0.18.12 playwright
$file = 'E:/GPTData/Workspaces/ASound-portable/ASound-1.1.0.html'
node tools/build_beginner_portable.mjs $file
node tests/browser_beginner_portable.cjs $file
```

已安装这些工具时可跳过安装，把工具所在的 `node_modules` 目录加入 `NODE_PATH`。构建命令会覆盖指定的输出文件。若 Edge 不在默认位置，用 `ASOUND_BROWSER` 指定浏览器可执行文件。

测试在断网的浏览器中以 `file://` 打开文件，核对音频与源文件，验证常速和慢速播放、模拟麦克风回放、切换主题和字号、答题、收藏、刷新后保留进度及切换课程，并检查外部请求。手机真机的本地文件支持仍需单独确认。
