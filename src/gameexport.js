// Game Studio exports: a web game (one HTML file that plays anywhere, offline too) and a desktop
// package ready for Steam (an Electron app around the same HTML, with a step-by-step README).
import { helperAsset } from "./helperpages.js"; // jumpstart-3d: the game player (210 KB gzipped) loads the first time a game is exported (tools/helper-files.mjs "on-use"); the single file keeps it inline
let PLAYER = "";
export const loadPlayer = async () => { PLAYER = PLAYER || await helperAsset("gameplayer.bundle.txt"); }; // jumpstart-3d: call before gameHTML
import { makeZip } from "./util.js";

const safe = (s) => String(s || "game").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-") || "game";
const escH = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export function gameHTML(game) {
  const title = game.settings.title || game.name || "My game";
  // the game's data goes in as JSON; "</" is broken up so it can't end the script early
  const data = JSON.stringify(game).replace(/<\//g, "<\\/").replace(/<\x21--/g, "<\\!--"); // jumpstart-3d: written as \x21: a literal "<!--" inside the single file's inline module script makes the browser never end that script
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="generator" content="JumpStart 3D Game Studio">
<title>${escH(title)}</title>
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden;overscroll-behavior:none}#game{position:fixed;inset:0}</style>
</head><body><div id="game"></div>
<script>${PLAYER.replace(/<\/script/gi, "<\\/script")}</script>
<script id="game-data" type="application/json">${data}</script>
<script>JS3DGame.start(document.getElementById("game"), JSON.parse(document.getElementById("game-data").textContent));</script>
</body></html>
`;
}

export async function steamZip(game) {
  await loadPlayer(); // jumpstart-3d: the player loads on first use
  const name = safe(game.settings.title || game.name), title = game.settings.title || game.name || "My game";
  const enc = new TextEncoder(), f = (n, s) => ({ name: name + "/" + n, data: enc.encode(s) });
  const pkg = {
    name: name.toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/^-+|-+$/g, "") || "my-game", productName: title, version: "1.0.0", description: title + ", made with JumpStart 3D Game Studio", main: "main.js",
    scripts: { start: "electron .", dist: "electron-builder", "dist:win": "electron-builder --win", "dist:mac": "electron-builder --mac", "dist:linux": "electron-builder --linux" },
    devDependencies: { electron: "^33.0.0", "electron-builder": "^25.0.0" },
    build: { appId: "com.example." + (name.toLowerCase().replace(/[^a-z0-9]/g, "") || "mygame"), productName: title, files: ["main.js", "game/**", "steam_appid.txt"], directories: { output: "release" },
      win: { target: "dir" }, mac: { target: "dir" }, linux: { target: "dir" } },
  };
  const main = `// The desktop app: one full-screen window that plays the game.
const { app, BrowserWindow, Menu } = require("electron");
const path = require("path");
// Steam's in-game overlay needs these on some computers
app.commandLine.appendSwitch("in-process-gpu");
app.commandLine.appendSwitch("disable-direct-composition");
function createWindow() {
  const win = new BrowserWindow({ width: 1280, height: 720, fullscreen: true, backgroundColor: "#000000", title: ${JSON.stringify(title)}, autoHideMenuBar: true, webPreferences: { contextIsolation: true, sandbox: true } });
  Menu.setApplicationMenu(null);
  win.loadFile(path.join(__dirname, "game", "index.html"));
  // F11 switches full screen; Alt+F4 / Cmd+Q quit
  win.webContents.on("before-input-event", (e, i) => { if (i.type === "keyDown" && i.key === "F11") win.setFullScreen(!win.isFullScreen()); });
}
app.whenReady().then(createWindow);
app.on("window-all-closed", () => app.quit());
`;
  const readme = `# ${title}: desktop and Steam package

Made with JumpStart 3D Game Studio. This folder turns your game into a desktop app
(Windows, macOS, Linux) that you can sell on Steam. The game itself is \`game/index.html\`:
it already runs in any browser, so you can test it by opening that file.

## 1. Make the desktop app

1. Install **Node.js** (the LTS version) from nodejs.org.
2. Open a terminal in this folder and run:

   \`\`\`
   npm install
   npm start          # plays the game in a desktop window
   npm run dist       # builds the app for this computer into release/
   \`\`\`

   \`npm run dist:win\`, \`dist:mac\` and \`dist:linux\` build for one system. (Building a Mac
   app needs a Mac; Windows apps build best on Windows.)
3. Put your own icon in \`build/icon.png\` (512 × 512) before building, if you like.

## 2. Put it on Steam

1. **Join Steamworks** at partner.steamgames.com: sign the agreements, give tax and bank
   details, and pay the Steam Direct fee for your game. You get an **App ID**.
2. Write your App ID into \`steam_appid.txt\` (replacing the 480, Valve's test game).
3. **Store page**: in Steamworks, add the description, screenshots (take them while playing),
   a trailer if you can, tags, price and system requirements. Say the game supports
   **controllers** (it works with Xbox, PlayStation and most other controllers).
4. **Upload the build**: make a depot for each system (Windows, macOS, Linux) and upload the
   folders from \`release/\` with SteamPipe (the steamcmd tool or the Steamworks upload page).
   Set the launch option to the app's .exe (Windows), .app (macOS) or the executable (Linux).
5. **Review**: Valve checks the store page and the build (this takes a few days). Then set a
   release date and press the button.

## 3. Optional: achievements and the Steam overlay

The game works on Steam as it is. For achievements, cloud saves or the Steam overlay's
friend list, add the free **steamworks.js** package (\`npm install steamworks.js\`) and call
it from \`main.js\`; its README shows how. Steam Input (controller settings) works without
any code.

## Checklist

- [ ] The game plays well with a keyboard, a controller and a mouse
- [ ] There's a title screen (yours: "${title.replace(/"/g, "'")}") and a way to quit (Alt+F4 / Cmd+Q)
- [ ] App ID in steam_appid.txt
- [ ] Screenshots, capsule images and description ready
- [ ] Tested the built app (not only the HTML) on each system you sell for

Good luck with your launch!
`;
  const files = [
    f("game/index.html", gameHTML(game)),
    f("package.json", JSON.stringify(pkg, null, 2) + "\n"),
    f("main.js", main),
    f("steam_appid.txt", "480\n"),
    f("README-STEAM.md", readme),
    f("game/" + name + ".js3dgame", JSON.stringify(game)),
  ];
  return { name: name + "-desktop-steam.zip", bytes: new Uint8Array(await makeZip(files).arrayBuffer()) };
}

export const gameFileName = (game, ext) => safe(game.settings.title || game.name) + ext;
