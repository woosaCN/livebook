# 活页课本 Android 测试包

测试版包名为 `app.livebook.lite`。应用使用 Capacitor 9 的本地 HTTPS 来源加载课本和互动课，轻量版不附带教材 PDF。含内容的测试版仅内置已核对的本机教材和本地生成的英语音频。局域网版按册下载正文和朗读。所有 Android 构建均不含网站反馈服务或网页离线下载包。无 PDF 时可用目录和占位页进入互动课。导入匹配的 PDF 后，正文保存在本机 IndexedDB，学习进度保存在 localStorage。请保存 PDF 原件，清除数据或卸载应用会移除本地记录。

## 构建

在干净开发副本中使用 Node.js 24、JDK 21、Android SDK Platform 37.0 和匹配的 Build Tools。设置好 Android SDK 和 JDK 路径，确保有支持简体中文的字体。首次构建需要下载 npm 与 Gradle 依赖。

SDK Manager 使用 `platforms;android-37.0`。Gradle 的 `compileSdk` 和 `targetSdk` 保持整数 `37`。

```sh
sdkmanager --install "platforms;android-37.0" "build-tools;36.0.0" "build-tools;37.0.0"
```

在项目根目录执行

```sh
npm ci
npm ci --prefix mobile
npm run test:android
npm run apk:debug
```

输出文件为 `mobile/android/app/build/outputs/apk/debug/app-debug.apk`。该命令先构建 `mobile/www/`，首次使用时创建 `mobile/android/`，然后同步资源、应用调试版图标和启动主题，最后调用 Gradle Wrapper。Gradle 依赖和 Wrapper 已完整缓存时可用 `npm run apk:debug -- --offline`。调试包使用本地调试签名，升级安装须使用相同的签名。

仅检查移动端前端资源时可运行 `npm run build:android`。需要 IDE 调试时，在生成 Android 工程后运行 `npm run open --prefix mobile`。原生工程为本地生成目录，持久化的 Android 变更请放在 `mobile/debug/` 或构建脚本内。无需向工程中添加签名密钥。

## 局域网轻量版

在 Mac 上使用与内容版相同的教材暂存规则和英语音轨。首次需运行 `npm run voice:android` 生成朗读音轨。已有有效音轨时可直接执行以下命令。

```sh
npm run apk:lan
npm run test:android
```

- `npm run build:lan` 生成 `mobile/www/` 和 `mobile/lan-share/`。`npm run apk:lan` 还会同步 Android 工程，加入局域网下载插件并构建 1.2 测试包（versionCode 3）。Gradle 已缓存时可以追加 `-- --offline`。切换版本请通过对应的 `apk:` 脚本重新同步，单独执行 `cap sync` 会覆盖插件注册。
- 只将 APK 安装到手机。请将 `mobile/lan-share/` 整个目录保留在 Mac 上。Mac 需有系统 Python 3.9+ 和 openssl。服务从本地目录读取资源，启动时无需 npm、JDK 或互联网连接。
- 手机和 Mac 在同一个可信 Wi-Fi 网段时，双击 `启动教材服务.command`，保持窗口打开。在手机书架点「教材下载」，输入 Mac 窗口显示的 IPv4 地址和 16 位配对码。若 Android 询问本地网络权限，请允许。选取需要的单册，下载后在手机上重新打开教材。结束时在 Mac 终端按 Control+C。
- 当前有数学九上和化学九上两本 PDF，以及七上至九上五册英语朗读。其他教材可使用互动课或自行导入匹配的 PDF。移除下载保留学习记录和个人导入的 PDF。下载保存在应用私有空间，清除应用数据或卸载应用会将其删除。
- 资源清单随 APK 固定。修改 PDF 或重新生成音频后需要配套构建并安装新版 APK。电脑端的 `catalog.json` 和 APK 内的 `lan-catalog.json` 必须一致。请勿将 `lan-share/` 放进网站发布目录或公开分发。
- 服务仅监听所选私有 IPv4 地址的 TCP 8765 端口，只接受同网段请求。每次启动重新生成短时自签名证书和配对码。前十位是证书 SHA-256 前四字节的大端十进制表示，后六位是临时访问码。仅用于短时的可信局域网测试，不要做公网端口映射。手机拒绝代理、重定向和跨网段下载，HTTPS 证书校验只作用于本次连接。不会安装系统证书。
- 手机按 APK 中的长度和完整 SHA-256 校验下载，成功后才启用。英语 ZIP 使用清单中固定的路径和字节区间提取 WAV，临时需要约两倍资源大小的可用空间。下载中断后请重新下载，不支持断点续传。
- 排查连接时请确认设备未使用访客网络、Wi-Fi 客户端隔离或 VPN，Mac 已允许本地连接且未休眠，手机时间正常。电脑服务重启后请重新输入配对码。

## 内置教材与英语音轨

从项目根目录运行以下命令。英语语音通过 macOS 本地 Samantha 声音合成。脚本读取发布版本的英语课程数据，不发送文本至外部接口。音频使用单声道 PCM WAV 格式，首次合成较慢。每句使用实测音频长度，句内逐词时间沿用原比例。单词和短语单独发音，拼成可定位的词汇音轨。

```sh
npm run voice:android
npm run test:android
npm run apk:content
```

- [教材文件清单](book-files.md)列出了文件名和页数。已核对的九上数学 163 页版和九上化学 199 页版可保留原文件名，放在 `pdf/` 内。只有字节数和 SHA-256 均匹配 `verified-editions.json` 的文件才会按内容自动识别。仅将有权用于本机测试的 PDF 放在项目 `pdf/`。构建时按书目编号或项目的科目、版本和册名路径识别。请核对教材版次，页数相同也可能存在不同排版。
- `npm run build:content` 只生成带音频和已准备教材的前端资源。若没有教材 PDF，仍可生成带英语音轨的版本。生成的文件在 `mobile/.content/`，请勿分享缓存、原书和调试签名。
- `npm run stage:books` 将匹配结果复制到 `mobile/.content/textbooks/`。仅暂存、校验过的文件可以进入 APK。暂存目录会保留之前的版本，同名文件变更时构建将停止。在重新打包前，需把不再使用或要替换的暂存副本移出该目录。
- 已导入的个人 PDF 优先于内置版本。打开对应书籍，点击“已导入”并选择“恢复内置课本”即可移除应用里的替换副本。设备上的原件保持不变。
- 内容版沿用轻量版的包名。使用同一个调试签名可保留已有应用数据。只需轻量版时继续用 `npm run apk:debug`，它会忽略本地暂存的教材和语音。

### 九年级上册的版次适配

内容版用内置 PDF 的第一页生成书架封面。书架上带“内置”标记的教材可离线打开。化学九上沿用原有 199 页目录。数学九上保留原有 186 页版，由 `edition-layout.mjs` 单独处理已核对的 163 页版本。不同文件不会仅凭页数套用此版式。

数学 163 页版的配方法、抛物线平移、圆周角和圆锥展开分别位于印刷页 7、34、86 和 114。该册不含反比例函数章节，反比例函数可从活页列表和搜索进入，标为拓展课。化学跨页附表按比例完整显示。

## 与其他版本的关系

- `npm run build` 沿用原网站流程并输出到 `dist/`。原离线包仍用 `node tools/build_offline.mjs`，沿用各科原有的素材要求。
- 轻量版用发布书目筛选课程，Vite 继续生成按需加载的 JS 分块，复制 PDF.js 字库、解码器和项目内可用的课程媒体。内容版内置重新生成的英语朗读和点读音轨，局域网版按册加载下载的音轨。
- 只在移动端输出目录补绘缺失的三档封面，保留已有封面。生成器使用 JDK 标准库，不写入 `public/books/`。
- `mobile/package.json` 和锁文件单独管理 Capacitor。只开发网站或制作离线包时无需安装 Android 依赖。

## 真机冒烟测试

1. 开启飞行模式首次启动，确认书架显示中文封面，打开一本物理课本并进入互动课。设备需支持 WebGL 2。
2. 旋转屏幕、双指缩放、翻页。逐层按返回键，检查弹层、课程、书架和地理世界的退出顺序。
3. 取消一次文件选择，再导入带中文和图片的测试 PDF。检查重新打开的书目、放大后的正文和重启后的进度，最后移除 PDF。
4. 在中低端手机连续切换课本和互动课，检查画面、内存与前后台恢复。调试包只用于测试。
