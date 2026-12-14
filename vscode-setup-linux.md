# Setup VS Code di Linux (disalin dari Windows 11)

Sumber: VS Code 1.150.0 (x64).

## Instruksi untuk Claude

Terapkan konfigurasi di dokumen ini ke mesin Linux ini.

1. Cek distro (`/etc/os-release`), arsitektur, dan apakah `code` sudah ada.
2. Bila belum ada, pasang VS Code dari repo resmi Microsoft (.deb/.rpm), jangan Snap atau Flatpak karena sandbox-nya sering mengganggu terminal dan toolchain. Di Arch gunakan paket `visual-studio-code-bin` (AUR).
3. Untuk perintah yang butuh `sudo`, tampilkan perintahnya dan minta saya menjalankannya sendiri.
4. Bila `~/.config/Code/User/settings.json` atau `mcp.json` sudah ada, buat backup `.bak` dengan timestamp dulu, lalu **gabungkan**. Kalau ada nilai yang bentrok, tanyakan ke saya.
5. Pasang extension dari daftar di bawah. Bila ada yang gagal, lanjutkan dan laporkan di akhir.
6. Verifikasi dengan `code --list-extensions`, pastikan `settings.json` valid (format JSONC), lalu laporkan yang berhasil, gagal, dan dilewati.

## 1. settings.json

Lokasi: `~/.config/Code/User/settings.json`

```jsonc
{
  "workbench.colorTheme": "Dark Modern",
  "workbench.iconTheme": "vscode-icons",
  "workbench.startupEditor": "none",
  "workbench.activityBar.location": "top",
  "workbench.sideBar.location": "right",
  "workbench.secondarySideBar.defaultVisibility": "hidden",
  "workbench.externalBrowser": "google-chrome",
  "material-icon-theme.folders.theme": "classic",

  "editor.fontSize": 13,
  "editor.minimap.enabled": false,
  "editor.glyphMargin": false,
  "editor.formatOnSave": true,
  "editor.defaultFormatter": "esbenp.prettier-vscode",
  "files.autoSave": "afterDelay",
  "diffEditor.ignoreTrimWhitespace": false,

  "prettier.semi": false,
  "prettier.singleQuote": true,
  "prettier.jsxSingleQuote": true,

  "[php]": {
    "editor.defaultFormatter": "esbenp.prettier-vscode",
    "editor.formatOnSave": true
  },
  "[blade]": {
    "editor.defaultFormatter": "shufo.vscode-blade-formatter"
  },
  "[javascript]": {
    "editor.formatOnSave": true,
    "editor.defaultFormatter": "vscode.typescript-language-features"
  },
  "[python]": {
    "diffEditor.ignoreTrimWhitespace": false,
    "editor.defaultColorDecorators": "never",
    "gitlens.codeLens.symbolScopes": ["!Module"],
    "editor.formatOnType": true,
    "editor.formatOnSave": true,
    "editor.wordBasedSuggestions": "off",
    "editor.defaultFormatter": "ms-python.black-formatter"
  },
  "[go]": {
    "editor.insertSpaces": false,
    "editor.formatOnSave": true,
    "editor.defaultFormatter": "golang.go",
    "editor.formatOnSaveMode": "file",
    "editor.codeActionsOnSave": {
      "source.organizeImports": "explicit"
    }
  },
  "go.toolsManagement.autoUpdate": true,

  "git.autofetch": true,
  "git.confirmSync": false,
  "gitlens.graph.details.location": "auto",

  "liveServer.settings.AdvanceCustomBrowserCmdLine": "",
  "liveServer.settings.CustomBrowser": "chrome",

  "github.copilot.nextEditSuggestions.enabled": true,
  "github.copilot.enable": {
    "*": false,
    "plaintext": false,
    "markdown": false,
    "scminput": false,
    "go": false,
    "typescriptreact": false,
    "typescript": false,
    "json": true,
    "javascript": false
  },
  "chat.viewSessions.orientation": "stacked",
  "chat.instructionsFilesLocations": {
    ".github/instructions": true,
    ".claude/rules": true,
    "~/.copilot/instructions": true,
    "~/.claude/rules": true
  },

  "console-ninja.featureSet": "Community",
  "mdb.mcp.server": "autoStartEnabled"
}
```

Yang sengaja diubah atau dibuang dari versi Windows:

- `workbench.externalBrowser`: `chrome` menjadi `google-chrome` (nama binary di Linux). Bila Chrome tidak dipakai, hapus baris ini.
- Enam entri `C:\Users\...\Temp\postman-*.instructions.md` dibuang (file sementara milik extension Postman).
- `codeiumEnterprise.portalUrl` dibuang (sisa Codeium, extension-nya tidak terpasang).
- `[cuda-cpp]: {}` dibuang (kosong).

## 2. Extension

```bash
for ext in \
  dbaeumer.vscode-eslint esbenp.prettier-vscode usernamehw.errorlens yoavbls.pretty-ts-errors \
  eamodio.gitlens bradlc.vscode-tailwindcss formulahendry.auto-rename-tag \
  christian-kohler.npm-intellisense christian-kohler.path-intellisense \
  dsznajder.es7-react-js-snippets rodrigovallades.es7-react-js-snippets ms-vscode.vscode-typescript-next \
  wallabyjs.console-ninja ritwickdey.liveserver \
  vscode-icons-team.vscode-icons pkief.material-icon-theme emmanuelbeziat.vscode-great-icons file-icons.file-icons \
  bmewburn.vscode-intelephense-client zobo.php-intellisense xdebug.php-debug xdebug.php-pack \
  mehedidracula.php-namespace-resolver laravel.vscode-laravel amiralizadeh9480.laravel-extra-intellisense \
  onecentlin.laravel-blade onecentlin.laravel5-snippets ryannaddy.laravel-artisan shufo.vscode-blade-formatter \
  golang.go \
  ms-python.python ms-python.vscode-pylance ms-python.debugpy ms-python.vscode-python-envs ms-python.black-formatter \
  ms-azuretools.vscode-containers ms-vscode-remote.remote-containers ms-vscode.powershell \
  mongodb.mongodb-vscode damms005.devdb rangav.vscode-thunder-client postman.postman-for-vscode \
  fuzionix.devtool-plus tomoki1207.pdf hostinger-official.hostinger-connector google.google-antigravity
do
  code --install-extension "$ext" || echo "GAGAL: $ext"
done
```

Opsional, tanyakan ke saya sebelum melewati:

- `ms-vscode.powershell` hanya perlu bila menulis skrip PowerShell di Linux.
- Ada tumpang tindih: 4 icon theme (yang aktif hanya `vscode-icons`), 2 React snippet, 2 PHP IntelliSense (`intelephense` dan `zobo`).

## 3. mcp.json

Lokasi: `~/.config/Code/User/mcp.json`. Versi Windows memakai `powershell.exe`, jadi di Linux:

```json
{
  "servers": {
    "console-ninja": {
      "type": "stdio",
      "command": "node",
      "args": ["${userHome}/.console-ninja/mcp/"]
    }
  },
  "inputs": []
}
```

Folder `~/.console-ninja/mcp/` dibuat oleh extension Console Ninja, jadi buka VS Code sekali setelah extension terpasang.

## 4. Lain-lain

- Keybindings: kosong (memakai default).
- Snippet buatan sendiri: tidak ada.

## 5. Toolchain

Versi di Windows: Node 24.20.0, npm 11.19.0, Git 2.53.0, Go 1.27.0, Python 3.14.7, Docker 29.9.3.

Paket npm global: `pnpm`, `bun`, `@github/copilot`, `@caveman-ai/cli`, `appium`, `heroui-cli`, `supabase`. Catatan: `supabase` tidak mendukung pemasangan lewat `npm -g`, pakai cara resmi untuk Linux.

Dibutuhkan extension, tetapi tidak ditemukan di PATH Windows (tanyakan dulu sebelum memasang):

- PHP dan Composer, untuk extension PHP/Laravel.
- `black` (extension Black membawa versi bawaannya sendiri).
- `@prettier/plugin-php` di project, agar Prettier bisa memformat PHP.

Identitas Git (`user.name`, `user.email`) dan login akun (GitHub, Copilot, Postman, dll.) diatur sendiri, tanyakan ke saya.
