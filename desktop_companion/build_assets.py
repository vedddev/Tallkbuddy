"""Generate a small Windows icon on the remote builder, without image packages."""

from pathlib import Path
import struct

from desktop_companion.palette import SKY_PRIMARY, DARK


def create_icon(path: Path) -> None:
    from PySide6.QtCore import QByteArray, QBuffer, QIODevice, Qt
    from PySide6.QtGui import QColor, QImage, QPainter, QPen

    images: list[bytes] = []
    for size in (16, 32, 48, 64, 256):
        image = QImage(size, size, QImage.Format.Format_ARGB32)
        image.fill(Qt.GlobalColor.transparent)
        painter = QPainter(image)
        painter.setRenderHint(QPainter.RenderHint.Antialiasing)
        painter.setBrush(QColor(SKY_PRIMARY))
        painter.setPen(Qt.PenStyle.NoPen)
        painter.drawRoundedRect(0, 0, size, size, size * .23, size * .23)
        painter.setPen(QPen(QColor(DARK.primary_foreground), max(2, size // 12), Qt.PenStyle.SolidLine, Qt.PenCapStyle.RoundCap))
        for x, height in ((.18, .12), (.34, .38), (.5, .65), (.66, .38), (.82, .12)):
            center = size * .5
            painter.drawLine(round(size*x), round(center-size*height/2), round(size*x), round(center+size*height/2))
        painter.end()
        buffer = QBuffer()
        buffer.open(QIODevice.OpenModeFlag.WriteOnly)
        image.save(buffer, "PNG")
        images.append(bytes(buffer.data()))
    header = struct.pack("<HHH", 0, 1, len(images))
    offset = 6 + len(images) * 16
    entries = []
    for size, payload in zip((16, 32, 48, 64, 256), images):
        entries.append(struct.pack("<BBBBHHII", size % 256, size % 256, 0, 0, 1, 32, len(payload), offset))
        offset += len(payload)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(header + b"".join(entries) + b"".join(images))


if __name__ == "__main__":
    create_icon(Path("build-assets/talkbuddy.ico"))
