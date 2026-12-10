const { app, BrowserWindow, ipcMain, nativeImage, shell } = require("electron");
const http = require("node:http");
const path = require("node:path");

const SERVER_URL = "http://127.0.0.1:4820/";
const APP_DISPLAY_NAME = "E-Raport WanDrone APP Database Backup Server";
const ICON_PATH = path.join(
  __dirname,
  "..",
  "public",
  process.platform === "win32" ? "favicon.ico" : "favicon.png"
);

process.title = APP_DISPLAY_NAME;
app.setName(APP_DISPLAY_NAME);
if (typeof app.setDesktopName === "function") {
  app.setDesktopName("eraport-backup-server.desktop");
}
if (process.platform === "win32") {
  app.setAppUserModelId("com.wandrone.eraport.backupserver");
}

// Pastikan layanan server HTTP lokal berjalan (jika service systemd belum berjalan)
async function ensureLocalServerRunning() {
  const isUp = await new Promise((resolve) => {
    const req = http.get(SERVER_URL + "api/server/status", (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on("error", () => resolve(false));
    req.setTimeout(1000, () => {
      req.destroy();
      resolve(false);
    });
  });

  if (!isUp) {
    const { startBackupServer } = await import("./server.mjs");
    startBackupServer(4820);
  }
}

let mainWindow = null;

async function createWindow() {
  await ensureLocalServerRunning();

  const appIcon = nativeImage.createFromPath(ICON_PATH);

  mainWindow = new BrowserWindow({
    title: APP_DISPLAY_NAME,
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 600,
    frame: false,
    autoHideMenuBar: true,
    backgroundColor: "#0A0E16",
    icon: appIcon.isEmpty() ? ICON_PATH : appIcon,
    webPreferences: {
      preload: path.join(__dirname, "electron-preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (!appIcon.isEmpty()) {
    mainWindow.setIcon(appIcon);
  }
  mainWindow.maximize();
  mainWindow.loadURL(SERVER_URL);

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    // Buka tautan seperti E-Raport Offline di browser utama sistem
    if (url && /^https?:\/\//i.test(url)) {
      void shell.openExternal(url);
    }
    return { action: "deny" };
  });

  const sendState = () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("window-state", {
        maximized: mainWindow.isMaximized() || mainWindow.isFullScreen(),
      });
    }
  };
  mainWindow.on("maximize", sendState);
  mainWindow.on("unmaximize", sendState);
  mainWindow.on("enter-full-screen", sendState);
  mainWindow.on("leave-full-screen", sendState);

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

ipcMain.handle("window:minimize", () => {
  mainWindow?.minimize();
});

ipcMain.handle("window:toggle-maximize", () => {
  if (!mainWindow) return false;
  if (mainWindow.isFullScreen()) {
    mainWindow.setFullScreen(false);
    return mainWindow.isMaximized();
  }
  if (mainWindow.isMaximized()) {
    mainWindow.unmaximize();
    return false;
  }
  mainWindow.maximize();
  return true;
});

ipcMain.handle("window:close", () => {
  mainWindow?.close();
});

ipcMain.handle("window:is-maximized", () => {
  if (!mainWindow) return false;
  return mainWindow.isMaximized() || mainWindow.isFullScreen();
});

ipcMain.handle("window:open-external", async (_event, targetUrl) => {
  if (typeof targetUrl === "string" && /^https?:\/\//i.test(targetUrl)) {
    await shell.openExternal(targetUrl);
    return true;
  }
  return false;
});

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
  app.whenReady().then(createWindow);
}

app.on("window-all-closed", () => {
  app.quit();
});
