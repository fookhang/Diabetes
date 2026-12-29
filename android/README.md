# 糖尿病智能助手 Android 内部测试版

## 升级到 0.2.5

0.2.5 在提交注册时显示转圈动效和“注册中…”，等待期间防止重复提交。注册超时后可先尝试登录，确认账号是否已创建。

0.2.4 在管理平台提交指令前检查电脑后端是否支持用户分类查询。若版本过旧，请先关闭原后端窗口，再双击新版 connect.cmd。账号登录与本机记录保持不变。

0.2.3 支持按用户名或用户编号查询单个账号，并切换健康档案、生活计划、近七天打卡和已存建议。请同步重启电脑后端并更新手机端。管理入口仅在界面上区分用户，后台尚未校验角色，限本机模拟数据测试。

0.2.2 更新管理平台的用户查询和结果显示。含密码的指令会在手机端被拦截，用户确认后才能改为仅按用户名查询。请配合本项目新版电脑后端使用。

0.2.1 仅在联机账号用户名为 admin 时加载「AI 智能管理平台」入口，普通用户和离线模式均不显示。此次变更仅涉及界面显示，后端权限逻辑不变。

先关闭之前运行的电脑后端窗口，再连接已授权的手机，双击 update.cmd。它会用 adb install -r 安装新版，不执行卸载，然后建立端口转发并启动新后端。请查看手机上的安装确认。更新只需运行一次，以后仍用 connect.cmd。若手机不允许通过 USB 安装，可以把 APK 复制到手机上直接更新，然后使用 connect.cmd。

0.2.0 起，两类咨询采用增量显示，长回复停留在开头。文章列表、详情和类型数据使用短时会话缓存。个性化资讯按账号、日期和档案区分，最多暂存最近 12 篇。手机提示后端版本过旧时，请先停止占用端口 8788 的旧版项目服务再运行 connect.cmd。

## 先在手机上体验

将 output 文件夹里的 Diabetes-0.2.5-test.apk 复制到 Android 8.0 或更高版本的手机。在手机文件管理器中打开它，核对应用名称「糖尿病智能助手」。只在你信任这个安装文件时允许本次安装。如果系统提示风险或设备策略禁止安装，先停止并记录提示。

首次打开后选「进入离线模式」，点「创建本机计划」，填一项早餐或运动安排并保存。返回「今日」完成一次打卡，再到「健康记录」查看日历。可在当天修改打卡。点「今日」右上角头像，选择「切换使用模式」返回连接页面。

离线计划与记录仅存于此应用的本机存储。切换模式不会同步或清除它们。卸载、清除应用数据会丢失这些记录。请使用测试数据。

## 连接 Windows 电脑

1. 从 [Google 官方平台工具页面](https://developer.android.com/tools/releases/platform-tools) 下载 Windows 版 Platform-Tools。解压到本目录，确认能找到 android\platform-tools\adb.exe。如果 Android Studio 已安装 SDK，也支持默认 SDK 路径或 ANDROID_HOME。
2. 如果此前启动过项目旧版后端，请先停止旧进程，让本次启动包含连接检测接口。手机开启开发者选项和 USB 调试，用数据线连接自己的电脑，确认手机上的授权信息。只连接一台手机。
3. 在电脑双击 connect.cmd，等待后端启动。脚本会使用 adb reverse tcp:8788 tcp:8788 建立端口反向转发，后端仍只监听电脑回环地址。使用期间保持电脑服务和数据线连接。
4. 在电脑浏览器访问 [连接检测](http://127.0.0.1:8788/api/mobile/status)，应显示 diabetes-daily 和协议版本 1。手机选「检测连接并登录」。检测成功仅代表电脑后端可达，登录依赖原数据库服务，咨询还依赖模型和知识库服务。
5. 测试结束后退出账号，按 Ctrl+C 停止本次启动的后端，拔掉数据线并关闭 USB 调试。重新连接时再次执行 connect.cmd。

如果出现“拒绝读取 adbkey”或“无法读取调试密钥”，先关闭旧连接窗口，用原 Windows 账户双击 repair_usb.cmd。它检查个人 .android 目录的所有者和权限，仅对无法读取的 adbkey、adbkey.pub 恢复父目录继承权限，不删除已有密钥。随后会重启 ADB 并自动执行普通连接流程，不会安装应用。若提示权限恢复失败，请保留 Windows 报错，不要分享密钥文件。

如果显示 unauthorized，说明已经识别到手机。请保持窗口打开并解锁手机，确认是自己的电脑发起调试后，在「允许 USB 调试？」弹窗中点「允许」。脚本会等待两分钟，每两秒检查一次，授权后自动继续。如果没有弹窗，保持手机解锁，拔插数据线或关闭再打开 USB 调试。超时后重新双击 connect.cmd 即可。

如果设备列表为空，检查数据线是否支持传输、USB 模式和设备驱动。遇到安装签名冲突时先保留旧版和本机数据，不要直接卸载。

## 改完代码重新打包

1. 安装 Python 3.10 以上版本，确保在命令提示符里可以执行 python --version。项目当前电脑已有 Python。
2. 安装 [Android Studio](https://developer.android.com/studio)。在 SDK Manager 安装 Android SDK Platform 35、Android SDK Build-Tools 35.0.0 和 Android SDK Platform-Tools。Build-Tools 可勾选 Show Package Details 后选择版本。如未使用默认安装目录，设置 ANDROID_HOME 指向 SDK，JAVA_HOME 指向 Android Studio 的 jbr 目录。
3. 修改项目的 Assistant 前端后，双击 android\build.cmd。脚本会依次整理资源、编译 Java 和 DEX、对齐安装包、签名并执行 apksigner verify。看到 Build verified 后，使用 output\Diabetes-0.2.5-test.apk 进行安装。脚本不需要单独安装 Gradle。
4. 也可以在 Android Studio 打开 android 目录，使用 Gradle 8.9、JDK 17 和 Android Gradle Plugin 8.7.3。工程未附带 Gradle Wrapper。Studio 默认调试签名可能与现有测试包不同，建议优先用 build.cmd 保持同一把测试密钥。

## 工程与验证

- stage.py 从相邻的 Assistant 目录提取页面、脚本、字体和图像，移除旧版 Dify 配置并接入本地记录。编辑手机专属界面请修改 web 目录。不要直接编辑生成的 app/build/mobileAssets。
- app/src/main 是 Android 原生 WebView 工程。页面内置在安装包，只有本机回环地址下的 API 请求会交给电脑。无需开放局域网端口。
- 初始测试包由离线工具生成并使用 APK v2 测试签名。当前环境缺少 Android SDK 和手机，未执行官方工具打包及真机安装。使用标准 SDK 重建后再做正式设备验收。
- .local-signing 和 build 目录含测试签名材料或中间文件，请勿分享或提交。保管好 .local-signing，丢失后新签名无法覆盖原安装。仅分享 output 下的 APK。禁止用测试密钥发布生产应用。
- 离线逻辑检查可在 android 目录执行 python stage.py 后运行 node tests/mobile.cjs。初始包签名与 DEX 校验可用 JDK 17 或更高版本执行 java tests/VerifyApk.java output/Diabetes-0.2.5-test.apk。
- 这是内部测试版。现有登录、数据库工作流和 AI 医师服务沿用原项目。正式分发前先完善服务端身份验证、数据授权与隐私保护，换用受控 HTTPS 服务和正式签名。不要直接将当前后端暴露到公网。
