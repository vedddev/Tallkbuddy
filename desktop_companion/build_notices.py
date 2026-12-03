"""Collect exact wheel license metadata and included license files for review."""

from importlib.metadata import distribution
from pathlib import Path


RUNTIME_PACKAGES = (
    "PySide6-Essentials", "shiboken6", "PyAudioWPatch", "numpy", "sounddevice",
    "httpx", "httpcore", "h11", "anyio", "idna", "certifi", "cffi",
    "pycparser", "typing_extensions", "websockets", "PyInstaller",
)


def create_notices(path: Path) -> None:
    sections = [Path("desktop_companion/THIRD_PARTY_NOTICES.txt").read_text(encoding="utf-8")]
    for name in RUNTIME_PACKAGES:
        dist = distribution(name)
        metadata = dist.metadata
        sections.append(f"\n{'=' * 60}\n{name} {dist.version}\n"
                        f"License metadata: {metadata.get('License-Expression') or metadata.get('License') or 'Not specified'}\n"
                        f"Project URL: {metadata.get('Home-page') or metadata.get('Project-URL') or 'Not specified'}\n")
        files = [file for file in (dist.files or ()) if "license" in str(file).lower()
                 and str(file).lower().endswith((".txt", ".md", ".rst", "license"))]
        for file in files:
            location = dist.locate_file(file)
            if location.is_file():
                sections.append(f"\n--- {file} ---\n{location.read_text(encoding='utf-8', errors='replace')}\n")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(sections), encoding="utf-8")


if __name__ == "__main__":
    create_notices(Path("build-assets/THIRD_PARTY_NOTICES.txt"))
