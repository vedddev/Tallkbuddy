"""Bounded, content-free startup diagnostics for windowed Windows launches."""

import logging
import os
from logging.handlers import RotatingFileHandler
from pathlib import Path


def log_startup_category(category: str) -> None:
    if category not in {"invalid_launch", "qt_unavailable", "local_channel_unavailable", "unexpected_startup_error"}:
        return
    try:
        folder = Path(os.environ.get("LOCALAPPDATA", "")) / "TalkBuddy" / "logs"
        if not os.environ.get("LOCALAPPDATA"):
            return
        folder.mkdir(parents=True, exist_ok=True)
        logger = logging.getLogger("talkbuddy.desktop.startup")
        if not logger.handlers:
            handler = RotatingFileHandler(folder / "startup.log", maxBytes=131072, backupCount=1, encoding="utf-8")
            handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(message)s"))
            logger.addHandler(handler)
            logger.setLevel(logging.WARNING)
            logger.propagate = False
        logger.warning(category)
    except OSError:
        pass
