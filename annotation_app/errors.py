"""API errors. Every error response is JSON: {"error": "<message>", ...extra}."""

import logging
import traceback

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException

import db

log = logging.getLogger("app")


class ApiError(Exception):
    """An expected failure with a message the user can act on."""

    def __init__(self, status: int, message: str, **extra):
        super().__init__(message)
        self.status = status
        self.message = message
        self.extra = extra


def bad_request(message: str) -> ApiError:
    return ApiError(400, message)


def not_found(what: str = "Not found") -> ApiError:
    return ApiError(404, what if what.endswith(".") else f"{what} not found.")


def conflict(message: str, **extra) -> ApiError:
    return ApiError(409, message, **extra)


def forbidden(message: str = "You don't have access to this.") -> ApiError:
    return ApiError(403, message)


def install(app: FastAPI):
    @app.exception_handler(ApiError)
    async def _api_error(_: Request, e: ApiError):
        return JSONResponse({"error": e.message, **e.extra}, status_code=e.status)

    @app.exception_handler(RequestValidationError)
    async def _validation(_: Request, e: RequestValidationError):
        first = (e.errors() or [{}])[0]
        field = ".".join(str(p) for p in first.get("loc", ()) if p != "body")
        message = first.get("msg", "Invalid request.")
        return JSONResponse({"error": f"{field}: {message}" if field else message}, status_code=400)

    @app.exception_handler(HTTPException)
    async def _http(_: Request, e: HTTPException):
        return JSONResponse({"error": str(e.detail)}, status_code=e.status_code)

    @app.exception_handler(db.DatabaseError)
    async def _database(_: Request, e: db.DatabaseError):
        log.error("Database error: %s", e)
        return JSONResponse({"error": "A database error occurred. Please try again."}, status_code=503)

    @app.exception_handler(Exception)
    async def _unexpected(_: Request, e: Exception):
        log.error("Unhandled error: %s\n%s", e, traceback.format_exc())
        return JSONResponse({"error": "Something went wrong on the server."}, status_code=500)
