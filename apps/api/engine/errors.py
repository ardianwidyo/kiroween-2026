"""Errors raised while fetching or reading a source (shared by sources and engine)."""

from __future__ import annotations

from http import HTTPStatus


class SourceError(Exception):
    """A problem fetching or reading a source.

    ``message`` is a phrase that continues "Source '<name>' ..." and ``hint`` tells the
    user how to recover. Neither contains internal details.
    """

    code = "internal"
    default_message = "could not be read"
    default_hint = "Try again later."

    def __init__(self, message: str | None = None, hint: str | None = None) -> None:
        self.message = message or self.default_message
        self.hint = hint or self.default_hint
        super().__init__(self.message)


class BlockedUrl(SourceError):
    code = "blocked_url"
    default_message = "was blocked: only public http(s) addresses can be summoned"
    default_hint = "Use a public web address that starts with http:// or https://."


class HttpStatus(SourceError):
    code = "http_status"
    default_hint = "The source may be down. Try again later or replace it."

    def __init__(self, status: int) -> None:
        try:
            reason = HTTPStatus(status).phrase
        except ValueError:
            reason = "Error"
        self.status = status
        super().__init__(f"returned {status} {reason}")


class FetchTimeout(SourceError):
    code = "timeout"
    default_message = "took too long to respond"
    default_hint = "Try again, or pick a faster source."


class TooLarge(SourceError):
    code = "too_large"
    default_message = "sent more data than allowed"
    default_hint = "Use a smaller feed or file."


class FetchFailed(SourceError):
    code = "fetch_failed"
    default_message = "could not be reached"
    default_hint = "Check that the address opens in your browser."


class ParseError(SourceError):
    code = "parse_error"
    default_message = "could not be understood"
    default_hint = "Check that the address points to a feed, JSON or CSV file, not a web page."
