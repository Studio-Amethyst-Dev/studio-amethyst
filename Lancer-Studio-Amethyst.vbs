Set WshShell = CreateObject("WScript.Shell")
WshShell.CurrentDirectory = "C:\Studio-Amethyst-T3code"
WshShell.Run "cmd /c pnpm --filter @t3tools/desktop start", 0, False
