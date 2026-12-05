"""FastAPI dependencies. Thin wiring only."""

from kiosk.adapters.dynamodb.menu_repository import MenuRepository
from kiosk.adapters.dynamodb.table import get_table
from kiosk.config import get_settings


def get_menu_repository() -> MenuRepository:
    """Return a repository bound to the configured branch."""
    settings = get_settings()
    return MenuRepository(get_table(), settings.branch_id)
