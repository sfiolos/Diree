' Avvia Diree in modo silenzioso (senza finestra PowerShell).
' Apre il server e il browser tramite scripts\avvia.ps1.
Option Explicit

Dim fso, shell, scriptDir, ps1, command
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
ps1 = fso.BuildPath(scriptDir, "avvia.ps1")
command = "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & ps1 & """"

shell.Run command, 0, False
