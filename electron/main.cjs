const { app, BrowserWindow, Menu, ipcMain, session, shell } = require('electron');
const fs = require('fs');
const http = require('http');
const path = require('path');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};

let staticServer = null;

function probeLoopbackJson(urlString) {
  return new Promise((resolve) => {
    try {
      const parsed = new URL(urlString);
      if (parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost') {
        resolve(null);
        return;
      }
      const req = http.get(
        {
          hostname: parsed.hostname,
          port: Number(parsed.port),
          path: parsed.pathname,
          timeout: 1500,
        },
        (res) => {
          let raw = '';
          res.on('data', (chunk) => {
            if (raw.length < 32768) raw += chunk;
          });
          res.on('end', () => {
            if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
              try {
                resolve(JSON.parse(raw));
              } catch {
                resolve({});
              }
            } else {
              resolve(null);
            }
          });
        }
      );
      req.on('error', () => resolve(null));
      req.on('timeout', () => {
        req.destroy();
        resolve(null);
      });
    } catch {
      resolve(null);
    }
  });
}

ipcMain.handle('prowessify:probe-local-inference', async () => {
  const [ollamaRes, llamaRes] = await Promise.all([
    probeLoopbackJson('http://127.0.0.1:11434/api/tags'),
    probeLoopbackJson('http://127.0.0.1:8080/health'),
  ]);
  const models = Array.isArray(ollamaRes?.models)
    ? ollamaRes.models.map((m) => String(m?.name || '')).filter(Boolean).slice(0, 12)
    : [];
  return {
    ollamaAvailable: Boolean(ollamaRes),
    llamaCppAvailable: Boolean(llamaRes),
    models,
    probedAt: new Date().toISOString(),
  };
});

function startStaticServer(distDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      try {
        const reqPath = decodeURIComponent((req.url || '/').split('?')[0]);
        const normalized = path.posix.normalize(reqPath).replace(/^(\.\.(\/|\\|$))+/, '');
        let filePath = path.join(distDir, normalized === '/' ? 'index.html' : normalized);

        if (!filePath.startsWith(distDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
          filePath = path.join(distDir, 'index.html');
        }

        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(200, {
          'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'no-referrer',
        });
        fs.createReadStream(filePath).pipe(res);
      } catch {
        res.writeHead(500);
        res.end('Internal error');
      }
    });

    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (address && typeof address === 'object') {
        resolve({ server, port: address.port });
      } else {
        reject(new Error('Unable to bind desktop UI server.'));
      }
    });
  });
}

async function createMainWindow() {
  const distDir = path.resolve(__dirname, '..', 'dist');
  const iconPath = path.resolve(__dirname, '..', 'public', 'pwa-512x512.png');

  const { server, port } = await startStaticServer(distDir);
  staticServer = server;

  Menu.setApplicationMenu(null);

  const mainWindow = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 390,
    minHeight: 680,
    title: 'Prowessify',
    backgroundColor: '#37003C',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        shell.openExternal(url);
      }
    } catch {
      // ignore invalid URLs
    }
    return { action: 'deny' };
  });

  await mainWindow.loadURL(`http://127.0.0.1:${port}/`);
}

app.whenReady().then(async () => {
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    callback(permission === 'media' || permission === 'clipboard-read' || permission === 'clipboard-sanitized-write');
  });

  await createMainWindow();

  app.on('activate', async () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      await createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (staticServer) {
    staticServer.close();
    staticServer = null;
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
