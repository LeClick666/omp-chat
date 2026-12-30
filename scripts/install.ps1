$ErrorActionPreference = 'Stop'
$env:BUN_BE_BUN = $null
$version = '1.4.5'

function Test-Bun([string] $exe) {
    if (!$exe -or ![IO.File]::Exists($exe)) { return $false }
    try {
        $reported = & $exe --version 2>$null
        return $LASTEXITCODE -eq 0 -and $reported -match '^\d+\.\d+\.\d+$' -and [version]$reported -ge [version]$version
    } catch [System.Management.Automation.ApplicationFailedException] {
        return $false
    }
}

function Get-LocalBun {
    $arch = $env:PROCESSOR_ARCHITEW6432
    if (!$arch) { $arch = $env:PROCESSOR_ARCHITECTURE }
    if ($arch -ne 'AMD64') { throw 'Для автоматической установки нужна 64-разрядная Windows на процессоре x64.' }

    $runtime = Join-Path $base 'runtime'
    $destination = Join-Path $runtime "bun-v$version-windows-x64"
    $exe = Join-Path $destination 'bun.exe'
    if (Test-Bun $exe) { return $exe }
    if ([IO.Directory]::Exists($destination)) { throw 'Не удалось запустить локальный Bun. Проверьте папку runtime или установите Bun отдельно.' }

    Write-Host "Загрузка Bun $version для OMP Chat…"
    # https://github.com/oven-sh/bun/releases/download/bun-v1.4.5/SHASUMS256.txt
    $target = 'bun-windows-x64-baseline'
    $sha256 = '3c081c73865e7a3453a9d514cc2ba3d699880621bcf67bb17241ff5194cb1d4b'
    $stage = Join-Path $runtime ([Guid]::NewGuid().ToString('N'))
    [void][IO.Directory]::CreateDirectory($stage)
    try {
        $archive = Join-Path $stage 'bun.zip'
        $ProgressPreference = 'SilentlyContinue'
        [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
        Invoke-WebRequest -UseBasicParsing -Uri "https://github.com/oven-sh/bun/releases/download/bun-v$version/$target.zip" -OutFile $archive
        if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne $sha256) {
            throw 'Проверка SHA-256 не пройдена. Загруженный Bun не будет запущен.'
        }
        Add-Type -AssemblyName System.IO.Compression.FileSystem
        [IO.Compression.ZipFile]::ExtractToDirectory($archive, $stage)
        $unpacked = Join-Path $stage $target
        if (!(Test-Bun (Join-Path $unpacked 'bun.exe'))) { throw 'Не удалось запустить Bun. Нужна Windows 10 1809 или новее и процессор с SSE4.2.' }
        [IO.Directory]::Move($unpacked, $destination)
    } finally {
        [IO.Directory]::Delete($stage, $true)
    }
    return $exe
}

function New-ChatShortcut {
    $desktop = $env:OMP_UI_DESKTOP
    if (!$desktop) { $desktop = [Environment]::GetFolderPath('DesktopDirectory') }
    if (!$desktop) { throw 'Рабочий стол не найден. Укажите папку через OMP_UI_DESKTOP.' }
    $desktop = [IO.Directory]::CreateDirectory($desktop).FullName
    $shell = New-Object -ComObject WScript.Shell
    $description = 'OMP Chat — запуск локального интерфейса'
    for ($i = 1; ; $i++) {
        $name = if ($i -eq 1) { 'OMP Chat.lnk' } else { "OMP Chat ($i).lnk" }
        $path = Join-Path $desktop $name
        if (Test-Path -LiteralPath $path) {
            $item = Get-Item -LiteralPath $path -Force
            if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { continue }
            try {
                $link = $shell.CreateShortcut($path)
            } catch [System.Runtime.InteropServices.COMException] {
                # An unrelated file with the same extension may not be a valid link.
                continue
            }
            if ($link.Description -ne $description -or $link.WorkingDirectory -ne $base) { continue }
        } else {
            $link = $shell.CreateShortcut($path)
        }
        $powershell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
        $tray = Join-Path $base 'tray.ps1'
        $link.TargetPath = $powershell
        $link.Arguments = '-NoLogo -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + $tray + '" -Bun "' + $bun + '"'
        $link.WorkingDirectory = $base
        $link.IconLocation = (Join-Path $base 'app.ico') + ',0'
        $link.Description = $description
        $link.Save()
        return
    }
}

$base = $env:OMP_UI_HOME
if (!$base) { $base = Join-Path $env:LOCALAPPDATA 'OMP Chat' }
$base = [IO.Directory]::CreateDirectory($base).FullName
$bun = (Get-Command -Name bun.exe -CommandType Application -ErrorAction SilentlyContinue).Source
if (!(Test-Bun $bun)) { $bun = Get-LocalBun }
& $bun (Join-Path $PSScriptRoot 'install.mjs') $base
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$launcher = Join-Path $base 'launch.mjs'
New-ChatShortcut
Write-Host 'OMP Chat установлен. Ярлык добавлен на рабочий стол.'
if ($env:OMP_UI_NO_LAUNCH -ne '1') {
    Set-Location -LiteralPath $base
    & $bun $launcher
    exit $LASTEXITCODE
}
