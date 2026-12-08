const { app, BrowserWindow, session } = require("electron");
const path = require("path");
const fs = require("fs");

function createWindow() {
  const icon = path.join(__dirname, "../site/icons/icon-512.png");
  const win = new BrowserWindow({
    width: 1320, height: 860, title: "JoinKit", autoHideMenuBar: true,
    ...(fs.existsSync(icon) ? { icon } : {}),
    webPreferences: { contextIsolation: true, nodeIntegration: false }
  });
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => cb(["media", "notifications"].includes(permission)));
  win.loadFile(path.join(__dirname, "../site/index.html"));
}
app.whenReady().then(createWindow);
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
