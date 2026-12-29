# 糖尿病智能健康管理系统

面向糖尿病日常管理的 Web 和 Android 应用。用户可以制定饮食与运动计划、记录每日打卡、查看七天回顾，也可以阅读健康资讯、进行风险评估，或向 AI 健康助手和 AI 医师提问。

> 当前版本仅供学习和测试。请使用模拟数据和独立的测试密码。AI 输出仅供参考，不能替代医生诊断。

## 在手机上离线体验

无需电脑、账号或 API 密钥。

1. 在 Android 8.0 及以上设备上下载并安装 [0.2.5 测试版 APK](android/output/Diabetes-0.2.5-test.apk)。
2. 打开应用，选择「进入离线模式」，点击「创建本机计划」，添加一项饮食或运动安排。
3. 回到「今日」完成打卡，在「健康记录」中查看结果。

离线计划和打卡记录只保存在本机，切换为联机模式不会自动同步。卸载应用或清除数据会删除这些记录。

## 在电脑上运行

以下命令适用于 Windows PowerShell，需要 Git 和 Python 3.10 或以上版本。如果已经有本地项目，请在项目根目录打开 PowerShell，跳过克隆步骤。

```powershell
git clone https://github.com/fookhang/Diabetes.git
cd Diabetes
```

### 1. 安装依赖

```powershell
python -m venv backend\.venv
.\backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
if (!(Test-Path backend\.env)) { Copy-Item backend\.env.example backend\.env }
```

### 2. 配置联机服务

参照 [配置模板](backend/.env.example) 编辑 `backend/.env`。注册和登录也会调用知识库、模型和数据库，需先配好这三项服务。

| 服务 | 配置说明 |
| --- | --- |
| 数据库 | `SQL_EXECUTOR_URL` 填写已连接项目数据库的 SQL 执行接口地址。接口接收 `{"sql":"..."}`，返回 `{"result":[...]}`。 |
| Dify 知识库 | 填写 `DIFY_KNOWLEDGE_BASE_URL` 和 `DIFY_DATASET_API_KEY`。将表结构知识库 ID 填入 `DIFY_DATASET_ID`，医师、资讯和健康助手分别使用 `DIFY_DOCTOR_DATASET_ID`、`DIFY_NEWS_DATASET_ID` 和 `DIFY_ASSISTANT_DATASET_ID`。 |
| 大模型 | 填写 `MODEL_BASE_URL`、`MODEL_API_KEY` 和 `MODEL_NAME`。服务需兼容 OpenAI 接口，程序会自动追加 `/chat/completions`。 |

[知识库资料](knowledge/知识库/) 可用于构建检索库。仓库不包含运行中的数据库、SQL 执行服务或已部署的 Dify 知识库。请勿提交 `backend/.env`。

### 3. 启动应用

```powershell
.\backend\.venv\Scripts\python.exe backend\app.py
```

保持终端运行，打开 [登录页](http://127.0.0.1:8788/)，注册测试账号后登录。按 `Ctrl+C` 停止服务，修改配置后需重启。

[连接检测](http://127.0.0.1:8788/api/mobile/status) 返回 `diabetes-daily` 表示本地后端可达。如果登录仍提示「工作流执行失败」，请检查上表中的外部服务和配置。

## Android 联机使用

完成电脑端配置后，将 Android SDK Platform-Tools 解压到 `android/platform-tools/`，确认其中有 `adb.exe`，开启手机 USB 调试，用数据线连接电脑并在手机上允许调试。双击 [connect.cmd](android/connect.cmd)，保持窗口和数据线连接，然后在应用中选择「检测连接并登录」。

更多打包、更新和 USB 排错步骤见 [Android 使用说明](android/README.md)。当前管理入口仅由客户端控制，请勿将测试后端开放到公网。
