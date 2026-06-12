import fs from "node:fs";
import path from "node:path";
import { app, BrowserWindow, dialog, ipcMain, shell } from "electron";
import { fileURLToPath } from "node:url";
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ROOT = app.getPath("userData");
const DATA_FILE = path.join(ROOT, "decision-diary.json");
const EXPORT_DIR = path.join(ROOT, "exports");
const BACKUP_DIR = path.join(ROOT, "backups");

function ensureDir(target: string): void {
  fs.mkdirSync(target, { recursive: true });
}

function readData(): unknown {
  try {
    const raw = fs.readFileSync(DATA_FILE, "utf8");
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") return parsed;
    return null;
  } catch {
    return null;
  }
}

function writeData(data: unknown): void {
  if (!data || typeof data !== "object") throw new Error("Invalid data format");
  ensureDir(path.dirname(DATA_FILE));
  const json = JSON.stringify(data, null, 2);
  fs.writeFileSync(DATA_FILE, json, "utf8");
}

function autoBackup(): void {
  try {
    if (!fs.existsSync(DATA_FILE)) return;
    ensureDir(BACKUP_DIR);
    const date = new Date().toISOString().slice(0, 10);
    const backupFile = path.join(BACKUP_DIR, `backup-${date}.json`);
    if (!fs.existsSync(backupFile)) {
      fs.copyFileSync(DATA_FILE, backupFile);
    }
    const files = fs.readdirSync(BACKUP_DIR).filter((f) => f.startsWith("backup-")).sort();
    while (files.length > 7) {
      const oldest = files.shift()!;
      fs.unlinkSync(path.join(BACKUP_DIR, oldest));
    }
  } catch {
    // Backup failure is non-critical
  }
}

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1280,
    height: 880,
    minWidth: 960,
    minHeight: 680,
    title: "Decision Diary",
    backgroundColor: "#0b1120",
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    win.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    win.loadFile(path.join(__dirname, "../dist/index.html"));
  }

  win.once("ready-to-show", () => win.show());
}

function createOffscreenWindow(): BrowserWindow {
  return new BrowserWindow({
    show: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
}

function safeHandle(channel: string, handler: (...args: unknown[]) => Promise<unknown> | unknown): void {
  ipcMain.handle(channel, async (event, ...args) => {
    try {
      return await handler(event, ...args);
    } catch (err) {
      console.error(`IPC handler error [${channel}]:`, err);
      return null;
    }
  });
}

app.whenReady().then(() => {
  autoBackup();

  safeHandle("load-data", () => readData());

  safeHandle("save-data", (_event, payload: unknown) => {
    writeData(payload);
    return true;
  });

  safeHandle("export-html", async (_event, html: string) => {
    if (typeof html !== "string" || !html.trim()) throw new Error("Invalid HTML content");
    ensureDir(EXPORT_DIR);
    const filename = `decision-plan-${new Date().toISOString().replace(/[:]/g, "-")}.html`;
    const target = path.join(EXPORT_DIR, filename);
    fs.writeFileSync(target, html, "utf8");
    await shell.openPath(target);
    return target;
  });

  safeHandle("choose-and-export-text", async (_event, content: string) => {
    if (typeof content !== "string" || !content.trim()) throw new Error("Invalid text content");
    const result = await dialog.showSaveDialog({
      title: "导出计划文本",
      defaultPath: path.join(app.getPath("desktop"), "decision-plan.txt"),
      filters: [{ name: "Text", extensions: ["txt"] }],
    });
    if (result.canceled || !result.filePath) return null;
    fs.writeFileSync(result.filePath, content, "utf8");
    return result.filePath;
  });

  safeHandle("choose-and-export-pdf", async (_event, html: string) => {
    if (typeof html !== "string" || !html.trim()) throw new Error("Invalid HTML content");
    const saveResult = await dialog.showSaveDialog({
      title: "导出计划 PDF",
      defaultPath: path.join(app.getPath("desktop"), "decision-plan.pdf"),
      filters: [{ name: "PDF", extensions: ["pdf"] }],
    });
    if (saveResult.canceled || !saveResult.filePath) return null;

    const tempHtml = path.join(EXPORT_DIR, `decision-plan-${Date.now()}.html`);
    ensureDir(EXPORT_DIR);
    fs.writeFileSync(tempHtml, html, "utf8");

    const win = createOffscreenWindow();
    try {
      await win.loadFile(tempHtml);
      const pdfData: Uint8Array = await win.webContents.printToPDF({
        printBackground: true,
        pageSize: "A4",
        margins: { top: 16, bottom: 16, left: 16, right: 16 },
      });
      fs.writeFileSync(saveResult.filePath, Buffer.from(pdfData));
      return saveResult.filePath;
    } finally {
      if (!win.isDestroyed()) win.destroy();
      try { fs.unlinkSync(tempHtml); } catch { /* ignore */ }
    }
  });

  safeHandle("export-data-json", async (_event, content: string) => {
    if (typeof content !== "string") throw new Error("Invalid content");
    const result = await dialog.showSaveDialog({
      title: "导出数据备份",
      defaultPath: path.join(app.getPath("desktop"), "decision-diary-backup.json"),
      filters: [{ name: "JSON", extensions: ["json"] }],
    });
    if (result.canceled || !result.filePath) return null;
    fs.writeFileSync(result.filePath, content, "utf8");
    return result.filePath;
  });

  safeHandle("import-data-json", async () => {
    const result = await dialog.showOpenDialog({
      title: "导入数据备份",
      filters: [{ name: "JSON", extensions: ["json"] }],
      properties: ["openFile"],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    const filePath = result.filePaths[0];
    const raw = fs.readFileSync(filePath, "utf8");
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") throw new Error("Invalid backup file format");
    writeData(parsed);
    return parsed;
  });

  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
