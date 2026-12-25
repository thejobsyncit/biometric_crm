// electron/provider-main.cjs
// Thin Electron Desktop Shell for Software 2: GoJobSync Provider Admin Portal.
// Loads the live Cloudflare Workers Provider Portal so every deploy updates automatically.
const { app, BrowserWindow, dialog, session, shell } = require("electron");
const path = require("node:path");

const PROVIDER_APP_URL =
  process.env.ELECTRON_PROVIDER_URL ||
  (app.isPackaged
    ? "https://biometric-crm.thejobsyncit.workers.dev/provider/login"
    : "http://localhost:3000/provider/login");

let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    title: "GoJobSync Provider Admin Portal",
    icon: path.join(__dirname, "icon.ico"),
    width: 1280,
    height: 760,
    minWidth: 1024,
    minHeight: 640,
    center: true,
    autoHideMenuBar: true,
    backgroundColor: "#ffffff",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });

  mainWindow.webContents.on("did-fail-load", (_event, errorCode, errorDescription) => {
    if (errorCode === -3) return;
    dialog
      .showMessageBox(mainWindow, {
        type: "warning",
        title: "Connection Issue",
        message: "Unable to reach GoJobSync Provider Admin Portal.",
        detail: `${errorDescription}\n\nPlease check your internet connection and click Retry.`,
        buttons: ["Retry", "Close"],
      })
      .then(({ response }) => {
        if (response === 0 && mainWindow) {
          // Clear stale HTTP asset cache on launch so cloud updates load fresh JS chunks without reinstalling
  session.defaultSession.clearCache().finally(() => {
    if (mainWindow) mainWindow.loadURL(PROVIDER_APP_URL);
  });
        }
      });
  });

  // Clear stale HTTP asset cache on launch so cloud updates load fresh JS chunks without reinstalling
  session.defaultSession.clearCache().finally(() => {
    if (mainWindow) mainWindow.loadURL(PROVIDER_APP_URL);
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
