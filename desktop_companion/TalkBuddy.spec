# PyInstaller one-directory build. Run from the repository root on Windows.
from pathlib import Path

root = Path(SPECPATH).parent
icon = root / "build-assets" / "talkbuddy.ico"

analysis = Analysis(
    [str(root / "desktop_companion" / "__main__.py")],
    pathex=[str(root)],
    binaries=[],
    datas=[
        (str(root / "shared" / "languages.json"), "shared"),
        (str(root / "build-assets" / "THIRD_PARTY_NOTICES.txt"), "."),
        (str(root / "desktop_companion" / "RELEASE_NOTES.md"), "."),
    ],
    hiddenimports=["pyaudiowpatch", "sounddevice", "cffi"],
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=["pytest", "pip", "setuptools", "backend", "frontend", "PySide6.QtWebEngineCore", "PySide6.QtWebEngineWidgets"],
    noarchive=False,
)

pyz = PYZ(analysis.pure)
exe = EXE(
    pyz,
    analysis.scripts,
    [],
    exclude_binaries=True,
    name="TalkBuddy",
    console=False,
    icon=str(icon),
    version=str(root / "desktop_companion" / "windows_version.txt"),
)
coll = COLLECT(exe, analysis.binaries, analysis.datas, strip=False, upx=False, name="TalkBuddy")
