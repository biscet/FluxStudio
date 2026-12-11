"""Resolve the browser modules and styles installed under the Studio directory."""

from pathlib import Path


def studio_asset_path(root, asset):
    parts = Path(asset).parts
    if not parts or Path(asset).is_absolute() or any(part.startswith('.') or '\\' in part for part in parts):
        return None
    if len(parts) > 1 and parts[0] not in {'app', 'entities', 'features', 'widgets', 'shared'}:
        return None
    if Path(asset).suffix not in {'.js', '.css', '.svg'}:
        return None
    root = root.resolve()
    target = (root / asset).resolve()
    return target if target.is_relative_to(root) and target.is_file() else None
