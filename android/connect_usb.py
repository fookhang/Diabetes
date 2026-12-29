"""Connect one authorized USB phone to the local FastAPI development server."""
import os
from pathlib import Path
import shutil
import stat
import subprocess
import sys
import tempfile
import time


ROOT = Path(__file__).resolve().parent
LOG_DIR = ROOT / "build" / "adb-runtime"


def blocked_keys(directory):
    """Check Windows file access without reading or displaying key material."""
    blocked = []
    for path in (directory / "adbkey", directory / "adbkey.pub"):
        try:
            with path.open("rb"):
                pass
        except FileNotFoundError:
            continue
        except PermissionError:
            blocked.append(path)
    return blocked


def repair_key_access(directory):
    """Explicit Windows repair only. Keep existing keys and restrict the scope."""
    if os.name != "nt":
        raise OSError("此修复仅适用于 Windows。")
    blocked = blocked_keys(directory)
    if not blocked:
        print("调试密钥未发现读取权限问题，正在重新加载 ADB。", flush=True)
        return
    for path in [directory, *blocked]:
        info = path.lstat()
        if (info.st_file_attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT
                or (path != directory and (not stat.S_ISREG(info.st_mode) or info.st_nlink > 1))):
            raise OSError(f"检测到链接或特殊文件，未修改权限：{path}")
    # Only inherit a private profile ACL. Never apply a recursive ACL change.
    system = Path(os.environ["SystemRoot"]) / "System32"
    check = r"""
$ErrorActionPreference = 'Stop'
$me = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$acl = [IO.Directory]::GetAccessControl([IO.Path]::Combine($env:USERPROFILE, '.android'))
if ($acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $me) {exit 1}
$allowed = @($me, 'S-1-5-18', 'S-1-5-32-544')
foreach ($rule in $acl.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier])) {
    if ($rule.AccessControlType -eq 'Allow' -and $rule.IdentityReference.Value -notin $allowed) {exit 1}
}
exit 0
"""
    if (directory != Path(os.environ["USERPROFILE"]) / ".android" or
            subprocess.run([system / "WindowsPowerShell/v1.0/powershell.exe", "-NoProfile",
                            "-NonInteractive", "-Command", check], timeout=15).returncode):
        raise OSError("无法确认 .android 目录仅供本人和系统管理账户访问，已停止修复。")
    for path in blocked:
        print(f"正在恢复 {path.name} 从个人 .android 目录继承的权限…", flush=True)
        if subprocess.run([system / "icacls.exe", path, "/reset", "/L"], timeout=15).returncode:
            raise OSError(f"{path.name} 权限恢复失败，原密钥未删除。请保留上面的 Windows 报错。")
    if blocked_keys(directory):
        raise OSError("恢复权限后文件仍不可读，请检查 Windows 安全中心的保护历史记录。")
    print("文件读取检查通过，原调试密钥已保留。", flush=True)


def locate_adb():
    paths = [ROOT / "platform-tools/adb.exe"]
    for var in ("ANDROID_HOME", "ANDROID_SDK_ROOT"):
        if os.environ.get(var):
            paths.append(Path(os.environ[var]) / "platform-tools/adb.exe")
    if os.environ.get("LOCALAPPDATA"):
        paths.append(Path(os.environ["LOCALAPPDATA"]) / "Android/Sdk/platform-tools/adb.exe")
    for path in paths:
        if path.is_file():
            return str(path)
    return shutil.which("adb.exe")


def prepare_user_key(adb, profile, scratch):
    """Use Platform-Tools to provision a missing Windows ADB identity once."""
    directory = profile / ".android"
    directory.mkdir(exist_ok=True)
    key = directory / "adbkey"
    public = directory / "adbkey.pub"
    if key.exists():
        if not key.is_file() or not key.stat().st_size:
            raise OSError(f"现有 ADB 密钥异常，已保留原文件，请检查 {key}")
        return False
    if public.exists():
        raise OSError(f"只找到公钥 {public}，请先检查原密钥是否已备份。未覆盖原文件。")
    print("电脑缺少 USB 调试密钥，正在使用 adb keygen 创建…", flush=True)
    # Some Windows installations deny adb.exe direct writes to the user profile.
    # Use a transient directory, then publish complete files without overwriting.
    with tempfile.TemporaryDirectory(prefix="pair-", dir=scratch) as temp:
        source = Path(temp) / "adbkey"
        result = adb("keygen", str(source))
        pair = [(source, key), (source.with_suffix(".pub"), public)]
        if result.returncode or not all(p.is_file() and p.stat().st_size for p, _ in pair):
            raise OSError("ADB 密钥生成失败，请检查 platform-tools 和临时目录写入权限。")
        with tempfile.TemporaryDirectory(prefix="usb-", dir=directory) as staging:
            for src, dest in pair:
                shutil.copyfile(src, Path(staging) / dest.name)
            for _, dest in pair:
                # On Windows rename fails if another ADB process created the key.
                if os.path.lexists(dest):
                    raise FileExistsError(f"检测到同时创建的密钥，未覆盖 {dest}。请重新运行。")
                (Path(staging) / dest.name).rename(dest)
    return True


def key_error_since(log, offset):
    try:
        with log.open("rb") as stream:
            if stream.seek(0, os.SEEK_END) >= offset:
                stream.seek(offset)
            else:
                stream.seek(0)
            return any(b"Failed to load (or generate) user key" in line
                       or b"Failed to get user public key" in line
                       or (b"Failed to open" in line and b"adbkey" in line)
                       for line in stream)
    except OSError:
        return False


def wait_for_usb(adb, timeout=120, key_error=lambda: False):
    until = time.monotonic() + timeout
    previous = None
    while True:
        result = adb("-d", "get-state")
        state = result.stdout.strip()
        message = (state + "\n" + result.stderr).lower()
        if result.returncode == 0 and state == "device":
            print("手机已授权，正在建立 USB 转发。", flush=True)
            return True
        if key_error():
            print("ADB 加载调试密钥失败。请关闭此窗口，双击 android 目录下的 repair_usb.cmd。"
                  "若已运行修复，请保留 adb.log 中最新的错误信息。")
            return False
        if "unauthorized" in message:
            notice = ("已识别手机，等待授权（unauthorized）。请解锁手机，在「允许 USB 调试？」"
                      "弹窗中点「允许」。没有弹窗时请保持解锁并重新插拔数据线。")
        elif "more than one" in message:
            notice = "检测到多台 USB 设备，请只保留要使用的那一台。"
        elif "offline" in message:
            notice = "手机暂时离线（offline），请重新插拔数据线。"
        elif "no devices" in message or "no device" in message or "device not found" in message:
            notice = "等待 USB 手机接入。请检查数据线、USB 调试开关和设备驱动。"
        else:
            print("无法获取 ADB 设备状态。", result.stderr.strip() or state)
            return False
        if notice != previous:
            print(notice, flush=True)
            previous = notice
        remaining = until - time.monotonic()
        if remaining <= 0:
            print("等待超时。确认手机授权后，请重新双击 connect.cmd。")
            return False
        time.sleep(min(2, remaining))


def main(*, update=False, repair=False):
    print("[1/4] 检查电脑上的 ADB 目录…", flush=True)
    exe = locate_adb()
    if not exe:
        print("未找到 adb.exe，请将 platform-tools 放到 connect.cmd 所在目录。")
        return 1
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    env = dict(os.environ, TEMP=str(LOG_DIR), TMP=str(LOG_DIR), TMPDIR=str(LOG_DIR))

    def adb(*args):
        return subprocess.run([exe, *args], env=env, capture_output=True, text=True,
                              encoding="utf-8", errors="replace", timeout=180 if "install" in args else 25)

    directory = Path.home() / ".android"
    if repair:
        repair_key_access(directory)
    elif (directory / "adbkey") in blocked_keys(directory):
        print("Windows 拒绝读取 adbkey。请关闭此窗口，双击 android 目录下的 repair_usb.cmd。")
        return 1
    if prepare_user_key(adb, Path.home(), LOG_DIR) or repair:
        print("正在重启 ADB 以加载调试密钥…", flush=True)
        adb("kill-server")
    log = LOG_DIR / "adb.log"
    offset = log.stat().st_size if log.is_file() else 0
    print("[2/4] 正在启动 ADB 服务…", flush=True)
    server = adb("start-server")
    if server.returncode:
        print("ADB 启动失败。", server.stderr.strip())
        print("请检查日志", LOG_DIR / "adb.log")
        return 1
    print("[3/4] 检查 USB 设备，最多等待 2 分钟。授权后自动继续，请保持窗口打开。", flush=True)
    if not wait_for_usb(adb, key_error=lambda: key_error_since(log, offset)):
        return 1
    if update:
        apk = ROOT / "output" / "Diabetes-0.2.5-test.apk"
        if not apk.is_file():
            print("找不到安装包", apk)
            return 1
        print("正在覆盖安装 0.2.5，请在手机上确认本次更新。", flush=True)
        result = adb("-d", "install", "-r", str(apk))
        if result.returncode or "Success" not in result.stdout:
            print("更新未完成，未执行卸载。", result.stdout.strip(), result.stderr.strip())
            print("如果手机限制 USB 安装，可以将 APK 复制到手机后手动更新。")
            return 1
        print("手机版 0.2.5 安装成功。", flush=True)
    reverse = adb("-d", "reverse", "tcp:8788", "tcp:8788")
    if reverse.returncode:
        print("端口转发失败。", reverse.stderr.strip())
        return 1
    print("[4/4] USB 转发成功，正在启动电脑后端。请保持窗口打开。", flush=True)
    print("后端启动后，在手机上点击「检测连接并登录」。", flush=True)
    return subprocess.call([sys.executable, "-X", "utf8", "backend/app.py"], cwd=ROOT.parent)


if __name__ == "__main__":
    try:
        sys.exit(main(update=sys.argv[1:] == ["--update"], repair=sys.argv[1:] == ["--repair"]))
    except KeyboardInterrupt:
        sys.exit(130)
    except (OSError, subprocess.TimeoutExpired) as exc:
        print("连接中断。", exc)
        sys.exit(1)
