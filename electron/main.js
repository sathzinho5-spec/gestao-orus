const { app, BrowserWindow } = require("electron");
const { spawn, execFile } = require("child_process");
const path = require("path");
const http = require("http");

const BACKEND_DIR = path.join(__dirname, "..", "backend");
const BACKEND_ENTRY = path.join(BACKEND_DIR, "app.py");
const PORT = 5000;
const URL = `http://127.0.0.1:${PORT}`;

let backendProcess = null;
let janela = null;

function detectarPython(callback) {
  const candidatos = ["python", "python3", "py"];
  let idx = 0;

  const testar = () => {
    if (idx >= candidatos.length) {
      callback(null);
      return;
    }
    const cmd = candidatos[idx];
    idx += 1;
    execFile(cmd, ["--version"], { timeout: 8000 }, (erro) => {
      if (erro) {
        testar();
      } else {
        callback(cmd);
      }
    });
  };

  testar();
}

function iniciarBackend(pythonCmd) {
  if (!pythonCmd) {
    console.error("Python não encontrado. Instale o Python e tente novamente.");
    app.quit();
    return;
  }
  backendProcess = spawn(pythonCmd, [BACKEND_ENTRY], {
    cwd: BACKEND_DIR,
    stdio: ["ignore", "pipe", "pipe"],
  });

  backendProcess.stdout.on("data", (d) => console.log("[backend]", String(d).trim()));
  backendProcess.stderr.on("data", (d) => console.error("[backend]", String(d).trim()));
  backendProcess.on("exit", (code) => {
    console.log("Backend encerrado (código " + code + ")");
    if (!app.isQuitting) app.quit();
  });
}

function aguardarServidor(tentativa, callback) {
  const req = http.get(URL, { timeout: 1500 }, (res) => {
    res.resume();
    callback(true);
  });
  req.on("error", () => {
    resErro();
  });
  req.on("timeout", () => {
    req.destroy();
    resErro();
  });

  function resErro() {
    if (tentativa > 40) {
      callback(false);
      return;
    }
    setTimeout(() => aguardarServidor(tentativa + 1, callback), 500);
  }
}

function criarJanela() {
  janela = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 940,
    minHeight: 600,
    title: "Gestão Orus",
    icon: path.join(__dirname, "icone.png"),
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  janela.loadURL(URL);
  janela.on("closed", () => {
    janela = null;
  });
}

app.whenReady().then(() => {
  detectarPython((pythonCmd) => {
    iniciarBackend(pythonCmd);
    aguardarServidor(0, (ok) => {
      if (!ok) {
        console.error("Não foi possível iniciar o servidor backend.");
        app.quit();
        return;
      }
      criarJanela();
    });
  });

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) criarJanela();
  });
});

app.on("before-quit", () => {
  app.isQuitting = true;
  if (backendProcess && !backendProcess.killed) {
    backendProcess.kill();
  }
});

app.on("window-all-closed", () => {
  app.quit();
});