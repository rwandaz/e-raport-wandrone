const { app, BrowserWindow, ipcMain } = require("electron");
const http = require("node:http");
const path = require("node:path");

const SERVER_URL = "http://127.0.0.1:4820/";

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

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 600,
    frame: false,
    autoHideMenuBar: true,
    backgroundColor: "#0A0E16",
    icon: path.join(__dirname, "..", "public", "favicon.png"),
    webPreferences: {
      preload: path.join(__dirname, "electron-preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.maximize();
  mainWindow.loadURL(SERVER_URL);

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    const child = new BrowserWindow({
      width: 1280,
      height: 820,
      autoHideMenuBar: true,
      icon: path.join(__dirname, "..", "public", "favicon.png"),
    });
    child.maximize();
    child.loadURL(url);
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
