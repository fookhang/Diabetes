"""Windows rebuild using the standard Android SDK build tools, no Gradle downloads."""
from pathlib import Path
import os
import shutil
import subprocess
import sys
import tempfile
import zipfile
import xml.etree.ElementTree as ET

from stage import ROOT, OUTPUT, stage


def first(paths, required):
    for path in paths:
        if path and (Path(path) / required).is_file():
            return Path(path).resolve()
    raise SystemExit(f"Missing {required}. See android/README.md for setup.")


def run(*args):
    subprocess.run([str(arg) for arg in args], check=True)


def build():
    os.chdir(ROOT)
    sdk = first([os.getenv("ANDROID_HOME"), os.getenv("ANDROID_SDK_ROOT"),
                 Path(os.getenv("LOCALAPPDATA", ""))/"Android/Sdk"], "platforms/android-35/android.jar")
    tools = sdk/"build-tools/35.0.0"
    java = first([os.getenv("JAVA_HOME"), Path(os.getenv("ProgramFiles",""))/"Android/Android Studio/jbr",
                  Path(shutil.which('javac')).parent.parent if shutil.which('javac') else None], "bin/javac.exe")/"bin"
    platform = sdk/"platforms/android-35/android.jar"
    source = ROOT/"app/src/main"
    signing = ROOT/".local-signing"
    out = ROOT/"output"
    out.mkdir(exist_ok=True)
    tools_needed = ["aapt2.exe", "lib/d8.jar", "zipalign.exe", "lib/apksigner.jar"]
    if not all((tools / item).is_file() for item in tools_needed):
        raise SystemExit("Install Android SDK Build-Tools 35.0.0 in SDK Manager.")
    stage()
    (ROOT/"build").mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=ROOT/"build") as folder:
        work = Path(folder)
        classes = work/"classes"
        classes.mkdir()
        dex = work/"dex"
        dex.mkdir()
        android = "http://schemas.android.com/apk/res/android"
        ET.register_namespace("android",android)
        manifest = ET.parse(source/"AndroidManifest.xml")
        manifest.getroot().set("package","cn.diabetes.daily")
        manifest.write(work/"AndroidManifest.xml",encoding="utf-8",xml_declaration=True)
        run(tools/"aapt2.exe","compile","--dir",source/"res","-o",work/"res.zip")
        unsigned = work/"unsigned.apk"
        run(tools/"aapt2.exe","link","--manifest",work/"AndroidManifest.xml",
            "-I",platform,"-A",OUTPUT,"--min-sdk-version",26,"--target-sdk-version",34,
            "--version-code",7,"--version-name","0.2.5","-o",unsigned,work/"res.zip")
        run(java/"javac.exe","-encoding","UTF-8","-source",8,"-target",8,"-bootclasspath",platform,
            "-d",classes,*sorted((source/"java").rglob("*.java")))
        run(java/"java.exe","-cp",tools/"lib/d8.jar","com.android.tools.r8.D8",
            "--min-api",26,"--lib",platform,"--output",dex,*sorted(classes.rglob("*.class")))
        with zipfile.ZipFile(unsigned,"a") as apk:
            apk.write(dex/"classes.dex","classes.dex")
        aligned = work/"aligned.apk"
        run(tools/"zipalign.exe","-f",4,unsigned,aligned)
        signer = [java/"java.exe","-jar",tools/"lib/apksigner.jar"]
        pk,cert = signing/"test.pk8",signing/"test.der"
        if pk.is_file() and cert.is_file():
            args = ["--key",pk,"--cert",cert]
        elif pk.exists() or cert.exists():
            raise SystemExit("Incomplete test key pair. Restore the missing file before rebuilding.")
        else:
            signing.mkdir(exist_ok=True)
            store = signing/"android-test.p12"
            if not store.exists():
                run(java/"keytool.exe","-genkeypair","-keystore",store,"-storetype","PKCS12",
                    "-alias","androidtest","-storepass","android","-keyalg","RSA","-keysize",2048,
                    "-validity",3650,"-dname","CN=Local Debug Only")
            args = ["--ks",store,"--ks-pass","pass:android","--ks-key-alias","androidtest"]
        signed = work/"signed.apk"
        run(*signer,"sign",*args,"--out",signed,aligned)
        run(*signer,"verify","--verbose",signed)
        run(tools/"zipalign.exe","-c",4,signed)
        dest=out/"Diabetes-0.2.5-test.apk"
        shutil.copyfile(signed,dest)
        print(dest)


if __name__=="__main__":
    build()
