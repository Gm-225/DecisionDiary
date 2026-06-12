const fs = require('fs');
const path = require('path');

const releaseDir = 'D:/27296/Desktop/DecisionDiary/release/DecisionDiary-win32-x64';
const appDir = path.join(releaseDir, 'resources', 'app');

// Ensure directories
fs.mkdirSync(appDir, { recursive: true });

// Copy electron dist
const electronDist = 'D:/27296/Desktop/DecisionDiary/electron-dist';
const electronFiles = ['main.js', 'preload.js', 'main.js.map'];
for (const f of electronFiles) {
  const src = path.join(electronDist, f);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(releaseDir, f));
  }
}

// Copy app dist
function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

copyDir('D:/27296/Desktop/DecisionDiary/dist', appDir);

// Copy package.json
const pkg = JSON.parse(fs.readFileSync('D:/27296/Desktop/DecisionDiary/package.json', 'utf8'));
fs.writeFileSync(path.join(appDir, 'package.json'), JSON.stringify(pkg, null, 2));

console.log('Packaging complete:', releaseDir);
