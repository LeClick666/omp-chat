param(
    [Parameter(Mandatory = $true)]
    [string] $Base,
    [Parameter(Mandatory = $true)]
    [string] $Bun
)

$ErrorActionPreference = 'Stop'
$desktop = $env:OMP_UI_DESKTOP
if (!$desktop) { $desktop = [Environment]::GetFolderPath('DesktopDirectory') }
if (!$desktop -or !(Test-Path -LiteralPath $desktop -PathType Container)) { exit 0 }

$shell = New-Object -ComObject WScript.Shell
$powershell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$tray = Join-Path $Base 'tray.ps1'
$description = 'OMP Chat — запуск локального интерфейса'
$arguments = '-NoLogo -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + $tray + '" -Bun "' + $Bun + '"'

Get-ChildItem -LiteralPath $desktop -Filter '*.lnk' -File -ErrorAction SilentlyContinue | ForEach-Object {
    try {
        $link = $shell.CreateShortcut($_.FullName)
        if ($link.Description -ne $description) { return }
        $link.TargetPath = $powershell
        $link.Arguments = $arguments
        $link.WorkingDirectory = $Base
        $icon = Join-Path $Base 'app.ico'
        if (Test-Path -LiteralPath $icon -PathType Leaf) { $link.IconLocation = "$icon,0" }
        $link.Save()
    } catch {
        Write-Warning "Не удалось обновить ярлык $($_.FullName): $($_.Exception.Message)"
    }
}
