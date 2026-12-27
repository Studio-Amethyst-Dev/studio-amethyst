# Starts this checkout's desktop app (T3 Code Studio Amethyst) beside an installed T3 Code.
# It keeps its own data in ~/.t3-studio, so ~/.t3 is never opened.
$ErrorActionPreference = 'Stop'

try {
  $repo = Split-Path -Parent $PSScriptRoot
  $desktop = Join-Path $repo 'apps\desktop'
  foreach ($built in 'apps\desktop\dist-electron\main.cjs', 'apps\server\dist\bin.mjs', 'apps\server\dist\client\index.html') {
    if (-not (Test-Path (Join-Path $repo $built))) {
      throw "Build missing: $built. Run 'pnpm install' then 'pnpm run build' in $repo."
    }
  }

  $data = Join-Path $env:USERPROFILE '.t3-studio'
  New-Item -ItemType Directory -Force $data | Out-Null
  # Values inherited from another T3 Code or a dev shell would point this one at their data.
  Get-ChildItem env: | Where-Object { $_.Name -match '^(T3CODE_|VITE_)' -or $_.Name -eq 'ELECTRON_RUN_AS_NODE' } |
    ForEach-Object { Remove-Item "env:$($_.Name)" }
  $env:T3CODE_HOME = $data
  $env:T3CODE_DESKTOP_USER_DATA_DIR = Join-Path $data 'electron'
  $env:T3CODE_DESKTOP_APP_USER_MODEL_ID = 'com.t3tools.t3code.studio-violet'
  $env:T3CODE_DISABLE_AUTO_UPDATE = '1'

  Set-Location $desktop
  $electron = node -p "require('electron')"
  if ($LASTEXITCODE -ne 0) { throw 'Node.js or Electron was not found.' }

  # Every T3 Code claims t3code:// links when it starts. Give them back to the installed app.
  $linkKey = 'HKCU:\Software\Classes\t3code\shell\open\command'
  $owner = (Get-ItemProperty $linkKey -ErrorAction SilentlyContinue).'(default)'

  $app = Start-Process -FilePath $electron -ArgumentList 'dist-electron/main.cjs' -WorkingDirectory $desktop -PassThru

  if ($owner -and $owner -notlike "*$electron*") {
    for ($i = 0; $i -lt 120 -and -not $app.HasExited; $i++) {
      Start-Sleep -Milliseconds 500
      $app.Refresh()
      if ($app.MainWindowHandle -ne 0) { break }
    }
    Start-Sleep -Seconds 2
    Set-ItemProperty $linkKey -Name '(default)' -Value $owner
  }
} catch {
  Add-Type -AssemblyName System.Windows.Forms
  [System.Windows.Forms.MessageBox]::Show("$_", 'T3 Code Studio Amethyst') | Out-Null
  exit 1
}
