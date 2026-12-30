param(
    [Parameter(Mandatory = $true)]
    [string] $Bun
)

$ErrorActionPreference = 'Stop'
$base = $PSScriptRoot
$launcher = Join-Path $base 'launch.mjs'
$port = if ($env:OMP_UI_PORT) { $env:OMP_UI_PORT } else { '30178' }
$url = "http://127.0.0.1:$port/"

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()

$notify = New-Object System.Windows.Forms.NotifyIcon
$iconPath = Join-Path $base 'app.ico'
if ([IO.File]::Exists($iconPath)) {
    $notify.Icon = [Drawing.Icon]::ExtractAssociatedIcon($iconPath)
}
if (!$notify.Icon) { $notify.Icon = [Drawing.SystemIcons]::Application }
$notify.Text = 'OMP Chat'
$notify.Visible = $true

$menu = New-Object System.Windows.Forms.ContextMenuStrip
$open = $menu.Items.Add('Открыть OMP Chat')
$exit = $menu.Items.Add('Выйти')
$notify.ContextMenuStrip = $menu

$script:stopping = $false
$script:child = $null

function Open-Chat {
    Start-Process $url | Out-Null
}

function Start-Chat {
    if (![IO.File]::Exists($Bun)) { throw "Bun не найден: $Bun" }
    Start-Process -FilePath $Bun -ArgumentList @('"' + $launcher + '"') `
        -WorkingDirectory $base -WindowStyle Hidden -PassThru
}

$open.Add_Click({ Open-Chat })
$notify.Add_DoubleClick({ Open-Chat })
$exit.Add_Click({
    $script:stopping = $true
    if ($script:child -and !$script:child.HasExited) {
        $script:child.Kill()
        $script:child.WaitForExit(3000)
    }
    [Windows.Forms.Application]::Exit()
})

$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 1000
$timer.Add_Tick({
    if ($script:stopping) { return }
    if (!$script:child -or $script:child.HasExited) {
        try {
            $script:child = Start-Chat
        } catch {
            $notify.ShowBalloonTip(5000, 'OMP Chat', $_.Exception.Message, [Windows.Forms.ToolTipIcon]::Error)
            $script:stopping = $true
            [Windows.Forms.Application]::Exit()
        }
    }
})

try {
    $script:child = Start-Chat
    [Windows.Forms.Application]::Run()
} finally {
    $timer.Stop()
    $timer.Dispose()
    $notify.Visible = $false
    $notify.Dispose()
    $menu.Dispose()
    if ($script:child -and !$script:child.HasExited) {
        $script:child.Kill()
        $script:child.WaitForExit(3000)
    }
}
