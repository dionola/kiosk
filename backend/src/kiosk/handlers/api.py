"""FastAPI app for local development and the API Gateway Lambda."""

from __future__ import annotations

import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from mangum import Mangum

from kiosk import __version__
from kiosk.api.errors import install_error_handlers
from kiosk.api.middleware import install_request_id
from kiosk.api.routers import board, cart, health, menu, orders
from kiosk.config import Settings, get_settings


def create_app(settings: Settings | None = None) -> FastAPI:
    """Build the app. Tests call this with a controlled environment."""
    resolved = settings or get_settings()
    logging.basicConfig(level=resolved.log_level)
    app = FastAPI(title="Kiosk API", version=__version__)
    app.state.settings = resolved
    app.add_middleware(
        CORSMiddleware,
        allow_origins=resolved.cors_origin_list,
        allow_origin_regex=r"http://localhost:\d+" if resolved.is_local else None,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["x-request-id"],
    )
    install_request_id(app)
    install_error_handlers(app)
    app.include_router(health.router)
    app.include_router(menu.router)
    app.include_router(cart.router)
    app.include_router(orders.router)
    app.include_router(board.router)
    return app


app = create_app()
handler: Mangum = Mangum(app, lifespan="off")
