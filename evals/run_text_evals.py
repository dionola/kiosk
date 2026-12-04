"""Deterministic text evals for the local agent.

Runs every case in evals/text/cases.jsonl through the planner + AgentService
against a moto DynamoDB table, then gates on cart match, clarification quality
and task success.

Usage (from the repo root):
    (cd backend && uv run python ../evals/run_text_evals.py)
"""

from __future__ import annotations

import json
import os
import sys
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend" / "src"))
sys.path.insert(0, str(ROOT / "backend"))

TABLE_NAME = "kiosk-evals"
BRANCH_ID = "demo"
MENU_PATH = ROOT / "backend" / "data" / "menu.json"
CASES_PATH = ROOT / "evals" / "text" / "cases.jsonl"
RESULTS_PATH = ROOT / "evals" / "results" / "latest.json"

GATES = {"cartMatch": 0.9, "clarificationRecall": 0.9, "clarificationPrecision": 0.9, "taskSuccess": 0.9}


@dataclass
class CaseResult:
    case_id: str
    cart_match: bool
    expected_clarification: bool
    clarified: bool
    unknown: bool
    expected_items: list[tuple[str, int, str]] = field(default_factory=list)
    actual_items: list[tuple[str, int, str]] = field(default_factory=list)

    @property
    def success(self) -> bool:
        return (
            self.cart_match
            and self.clarified == self.expected_clarification
            and not (self.unknown and not self.expected_clarification)
        )


def _load_cases() -> list[dict]:
    return [json.loads(line) for line in CASES_PATH.read_text(encoding="utf-8").splitlines() if line]


def _canonical(lines: list[dict], notes_key: str = "notes") -> list[tuple[str, int, str]]:
    return sorted(
        (str(line["itemId"]), int(line["quantity"]), str(line.get(notes_key) or "")) for line in lines
    )


def _services() -> tuple[object, object, object]:
    from moto import mock_aws

    from kiosk.adapters.clock import FixedClock
    from kiosk.adapters.dynamodb.audit_repository import AuditRepository
    from kiosk.adapters.dynamodb.cart_repository import CartRepository
    from kiosk.adapters.dynamodb.counter_repository import CounterRepository
    from kiosk.adapters.dynamodb.menu_repository import MenuRepository
    from kiosk.adapters.dynamodb.order_repository import OrderRepository
    from kiosk.adapters.dynamodb.table import create_table_if_missing, get_table
    from kiosk.adapters.events_bus import InMemoryEventPublisher
    from kiosk.adapters.tokens import OrderTokenCodec
    from kiosk.domain.agent.service import AgentService
    from kiosk.domain.cart.service import CartService
    from kiosk.domain.menu.catalog import Catalog
    from kiosk.domain.notifications import FakeSmsProvider
    from kiosk.domain.orders.commands import OrderServiceConfig, OrderServiceDeps
    from kiosk.domain.orders.service import OrderService

    mock = mock_aws()
    mock.start()
    create_table_if_missing(TABLE_NAME, region_name="ap-southeast-1")
    table = get_table()
    catalog = Catalog.from_file(MENU_PATH)
    MenuRepository(table, BRANCH_ID).put_menu(catalog)
    clock = FixedClock(datetime(2026, 12, 4, 3, 0, tzinfo=UTC))
    carts = CartService(CartRepository(table, BRANCH_ID), catalog, clock, BRANCH_ID, ttl_hours=2)
    orders = OrderService(
        OrderServiceDeps(
            orders=OrderRepository(table, BRANCH_ID),
            carts=CartRepository(table, BRANCH_ID),
            counter=CounterRepository(table, BRANCH_ID),
            audit=AuditRepository(table, BRANCH_ID),
            catalog=catalog,
            clock=clock,
            tokens=OrderTokenCodec("eval-secret"),
            sms=FakeSmsProvider(),
            publisher=InMemoryEventPublisher(),
            config=OrderServiceConfig(
                branch_id=BRANCH_ID,
                timezone_name="Asia/Manila",
                token_ttl_hours=24,
            ),
        )
    )
    return AgentService(carts, orders, catalog), carts, mock


def _expected_items(case: dict) -> list[tuple[str, int, str]]:
    return _canonical(case["expected"]["items"])


def run() -> dict:
    os.environ.setdefault("AWS_DEFAULT_REGION", "ap-southeast-1")
    os.environ.setdefault("AWS_ACCESS_KEY_ID", "testing")
    os.environ.setdefault("AWS_SECRET_ACCESS_KEY", "testing")
    os.environ["KIOSK_TABLE_NAME"] = TABLE_NAME
    os.environ["BRANCH_ID"] = BRANCH_ID
    os.environ["MENU_DATA_PATH"] = str(MENU_PATH)

    agent, carts, mock = _services()  # type: ignore[misc]
    results: list[CaseResult] = []
    try:
        for case in _load_cases():
            session = carts.create_session()
            for line in case.get("initial_cart", []):
                carts.add_line(session.session_id, line["itemId"], line["quantity"])
            outcome = agent.handle(session_id=session.session_id, message=case["utterance"])
            cart = carts.get(session.session_id)
            actual = _canonical(
                [
                    {"itemId": line.item_id, "quantity": line.quantity, "notes": line.notes}
                    for line in cart.lines
                ]
            )
            expected = _expected_items(case)
            results.append(
                CaseResult(
                    case_id=case["id"],
                    cart_match=actual == expected,
                    expected_clarification=bool(case["expected"].get("clarification", False)),
                    clarified=bool(outcome.clarification),
                    unknown="couldn't find" in outcome.message,
                    expected_items=expected,
                    actual_items=actual,
                )
            )
    finally:
        mock.stop()

    total = len(results)
    cart_matches = sum(result.cart_match for result in results)
    expected_clarifications = [result for result in results if result.expected_clarification]
    clarified = [result for result in results if result.clarified]
    true_clarifications = [result for result in clarified if result.expected_clarification]
    metrics = {
        "cases": total,
        "cartMatch": round(cart_matches / total, 4),
        "clarificationRecall": round(
            sum(result.clarified for result in expected_clarifications) / max(len(expected_clarifications), 1),
            4,
        ),
        "clarificationPrecision": round(len(true_clarifications) / max(len(clarified), 1), 4),
        "taskSuccess": round(sum(result.success for result in results) / total, 4),
    }
    failures = [
        {
            "id": result.case_id,
            "expected": result.expected_items,
            "actual": result.actual_items,
            "clarified": result.clarified,
            "unknown": result.unknown,
        }
        for result in results
        if not result.success
    ]
    return {
        "generatedAt": datetime.now(UTC).isoformat(),
        "agent": "local-deterministic-v0",
        "metrics": metrics,
        "gates": GATES,
        "failures": failures,
    }


def main() -> int:
    report = run()
    RESULTS_PATH.parent.mkdir(parents=True, exist_ok=True)
    RESULTS_PATH.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    metrics = report["metrics"]
    print("Text evals — local deterministic agent")
    for name, value in metrics.items():
        print(f"  {name:24s} {value}")
    if report["failures"]:
        print(f"  failures: {len(report['failures'])}")
        for failure in report["failures"][:10]:
            print(f"   - {failure['id']}: expected {failure['expected']} got {failure['actual']}")
    failed = [
        name
        for name, gate in GATES.items()
        if float(metrics[name]) < float(gate)  # type: ignore[literal-required]
    ]
    if failed:
        print(f"GATE FAILED: {', '.join(failed)}")
        return 1
    print("All gates passed")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
