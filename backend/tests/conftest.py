"""Test wiring: moto, a real table, and a seeded menu."""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path

import pytest
from boto3.dynamodb.table import TableResource
from fastapi.testclient import TestClient
from moto import mock_aws

from kiosk.adapters.dynamodb.menu_repository import MenuRepository
from kiosk.adapters.dynamodb.table import create_table_if_missing, get_table
from kiosk.config import get_settings
from kiosk.domain.menu.catalog import Catalog
from kiosk.handlers.api import create_app

TABLE_NAME = "kiosk-test"
BRANCH_ID = "demo"
MENU_PATH = Path(__file__).resolve().parents[1] / "data" / "menu.json"


@pytest.fixture(autouse=True)
def _environment(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    monkeypatch.setenv("APP_ENV", "test")
    monkeypatch.setenv("AWS_DEFAULT_REGION", "ap-southeast-1")
    monkeypatch.setenv("AWS_ACCESS_KEY_ID", "testing")
    monkeypatch.setenv("AWS_SECRET_ACCESS_KEY", "testing")
    monkeypatch.setenv("AWS_SECURITY_TOKEN", "testing")
    monkeypatch.setenv("AWS_SESSION_TOKEN", "testing")
    monkeypatch.setenv("KIOSK_TABLE_NAME", TABLE_NAME)
    monkeypatch.setenv("BRANCH_ID", BRANCH_ID)
    monkeypatch.setenv("MENU_DATA_PATH", str(MENU_PATH))
    monkeypatch.setenv("LOG_LEVEL", "WARNING")
    get_settings.cache_clear()
    get_table.cache_clear()
    yield
    get_settings.cache_clear()
    get_table.cache_clear()


@pytest.fixture
def table() -> Iterator[TableResource]:
    with mock_aws():
        create_table_if_missing(TABLE_NAME, region_name="ap-southeast-1")
        yield get_table()


@pytest.fixture
def catalog() -> Catalog:
    return Catalog.from_file(MENU_PATH)


@pytest.fixture
def seeded(table: TableResource, catalog: Catalog) -> MenuRepository:
    repository = MenuRepository(table, BRANCH_ID)
    repository.put_menu(catalog)
    return repository


@pytest.fixture
def client(seeded: MenuRepository) -> Iterator[TestClient]:
    with TestClient(create_app()) as test_client:
        yield test_client
