const path = require("path");
const fs = require("fs");
const { execSync } = require("child_process");

const root = process.cwd();
const releaseDir = path.join(root, "release", "DecisionDiary-win64");
const resourcesDir = path.join(releaseDir, "resources", "app");
const electronDist = path.join(root, "node_modules", "electron", "dist");

if (!fs.existsSync(path.join(electronDist, "electron.exe"))) {
  console.error("Electron dist not found. Please ensure electron is installed.");
  process.exit(1);
}

if (!fs.existsSync(path.join(root, "dist", "index.html"))) {
  console.error("Frontend build missing. Please run `npm run build` first.");
  process.exit(1);
}

if (!fs.existsSync(path.join(root, "dist-electron", "main.js"))) {
  console.error("Electron build missing. Please run `npm run build` first.");
  process.exit(1);
}

fs.rmSync(releaseDir, { recursive: true, force: true });
fs.mkdirSync(resourcesDir, { recursive: true });

fs.cpSync(electronDist, releaseDir, { recursive: true });

for (const item of ["dist", "dist-electron", "package.json"]) {
  const src = path.join(root, item);
  const dest = path.join(resourcesDir, item);
  if (fs.existsSync(src)) {
    const stat = fs.statSync(src);
    if (stat.isDirectory()) {
      fs.cpSync(src, dest, { recursive: true });
    } else {
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(src, dest);
    }
  }
}

fs.renameSync(path.join(releaseDir, "electron.exe"), path.join(releaseDir, "DecisionDiary.exe"));

const readme = `Decision Diary

这是一个本地可运行的 Windows 桌面应用目录。

启动方式：
1. 双击运行 DecisionDiary.exe
2. 应用会读取本地用户数据目录，不会自动打开浏览器
3. 如需创建桌面快捷方式，可运行 release 目录中的 setup-installer.bat

开发方式：
1. npm install
2. npm run build
3. npm run pack:win
`;
fs.writeFileSync(path.join(releaseDir, "README.txt"), readme, "utf8");

const setupBat = `@echo off
setlocal
set "TARGET=%LOCALAPPDATA%\\Decision Diary"
if not exist "%TARGET%" mkdir "%TARGET%"
xcopy "%~dp0DecisionDiary-win64\\*" "%TARGET%\\" /E /I /Y /Q >nul
powershell -NoProfile -Command "$s=(New-Object -COM WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Desktop')+'\\Decision Diary.lnk'); $s.TargetPath='%TARGET%\\DecisionDiary.exe'; $s.WorkingDirectory='%TARGET%'; $s.Save()"
echo 已完成快捷安装，桌面已创建 Decision Diary 快捷方式。
pause
`;
fs.writeFileSync(path.join(root, "release", "setup-installer.bat"), setupBat, "utf8");

try {
  const zipBase = path.join(root, "release", "DecisionDiary-win64");
  const zipTarget = `${zipBase}.zip`;
  if (fs.existsSync(zipTarget)) {
    fs.unlinkSync(zipTarget);
  }
  execSync(`powershell -NoProfile -Command "Compress-Archive -Path '${releaseDir}' -DestinationPath '${zipTarget}' -Force"`, { stdio: "inherit" });
} catch (err) {
  console.warn("Warning: failed to create zip archive automatically.", err);
}

console.log(`Created: ${releaseDir}`);
