const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

const execFileAsync = promisify(execFile);

let mainWindow;
// Keep reading existing data from the project directory.
const ROOT_DIR = __dirname;
const ACTIVITY_FILE = path.join(ROOT_DIR, 'activity.json');
const PROJECTS_FILE = path.join(ROOT_DIR, 'projects.json');
const CATEGORIES_FILE = path.join(ROOT_DIR, 'categories.json');
const ACTIVE_PROJECT_FILE = path.join(ROOT_DIR, 'active_project.json');

// CONFIG
const TRACKING_INTERVAL = 30000; // 30 seconds
const NUDGE_COOLDOWN = 10 * 60 * 1000; // 10 minutes
let lastNudgeTime = 0;

function ensureFiles() {
  [ACTIVITY_FILE, PROJECTS_FILE, CATEGORIES_FILE].forEach(file => {
    if (!fs.existsSync(file)) {
      const initial = file.includes('activity') ? [] : file.includes('projects') ? [] : {};
      fs.writeFileSync(file, JSON.stringify(initial));
    }
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1100,
    height: 800,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
    },
    titleBarStyle: 'hiddenInset',
  });

  mainWindow.on('closed', () => { mainWindow = null; });
  mainWindow.loadFile(path.join(ROOT_DIR, 'public', 'index.html')).catch(console.error);
}

async function readActiveWindow() {
  if (process.platform === 'darwin') {
    // Use the bundled macOS helper directly. The package entry point also loads
    // a native Windows binding that fails to register in this Electron runtime.
    const helper = path.join(path.dirname(require.resolve('active-win')), 'main');
    const { stdout } = await execFileAsync(helper, { timeout: 5000 });
    return JSON.parse(stdout);
  }

  const { activeWindow } = await import('active-win');
  return activeWindow();
}

async function trackActivity() {
  try {
    const window = await readActiveWindow();
    if (!window) return;

    const { title } = window;
    const appName = window.owner?.name || '';
    const activeProject = await getActiveProject();

    // Hierarchy of Truth Logic
    const categories = JSON.parse(fs.readFileSync(CATEGORIES_FILE, 'utf8'));
    let isProductive = false;

    if (activeProject) {
      isProductive = true;
    } else {
      const lowerTitle = (title || '').toLowerCase();
      const lowerApp = (appName || '').toLowerCase();

      for (const data of Object.values(categories)) {
        if (data.keywords.some(k => lowerTitle.includes(k.toLowerCase()) || lowerApp.includes(k.toLowerCase()))) {
          isProductive = true;
          break;
        }
      }
    }

    // Log activity
    const activity = JSON.parse(fs.readFileSync(ACTIVITY_FILE, 'utf8'));
    activity.push({
      timestamp: new Date().toISOString(),
      app: appName,
      title: title,
      project: activeProject || null,
      productive: isProductive
    });
    fs.writeFileSync(ACTIVITY_FILE, JSON.stringify(activity));

    // UI Nudge Logic
    if (isProductive && !activeProject) {
      const now = Date.now();
      if (now - lastNudgeTime > NUDGE_COOLDOWN) {
        if (mainWindow) {
          mainWindow.webContents.send('nudge-alert', {
            app: appName,
            message: `Work detected in ${appName}. Start a session to track this productivity!`
          });
          mainWindow.flashFrame(true);
        }
        lastNudgeTime = now;
      }
    }
  } catch (e) {
    console.error('Tracking error:', e);
  }
}

// IPC Handlers
ipcMain.handle('get-activity', () => JSON.parse(fs.readFileSync(ACTIVITY_FILE, 'utf8')));
ipcMain.handle('get-projects', () => JSON.parse(fs.readFileSync(PROJECTS_FILE, 'utf8')));
ipcMain.handle('save-projects', (e, p) => { fs.writeFileSync(PROJECTS_FILE, JSON.stringify(p)); return true; });
ipcMain.handle('get-active-project', () => {
  try { return JSON.parse(fs.readFileSync(ACTIVE_PROJECT_FILE, 'utf8')); }
  catch { return null; }
});
ipcMain.handle('set-active-project', (e, p) => {
  fs.writeFileSync(ACTIVE_PROJECT_FILE, JSON.stringify(p));
  return true;
});
ipcMain.handle('get-categories', () => JSON.parse(fs.readFileSync(CATEGORIES_FILE, 'utf8')));
ipcMain.handle('save-categories', (e, c) => { fs.writeFileSync(CATEGORIES_FILE, JSON.stringify(c)); return true; });

async function getActiveProject() {
  try { return JSON.parse(fs.readFileSync(ACTIVE_PROJECT_FILE, 'utf8')); }
  catch { return null; }
}

app.whenReady().then(() => {
  ensureFiles();
  createWindow();
  setInterval(trackActivity, TRACKING_INTERVAL);
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
}).catch(console.error);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
