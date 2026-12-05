from collections.abc import Awaitable, Callable

from asgiref.sync import iscoroutinefunction, markcoroutinefunction
from django.http import HttpRequest, HttpResponseBase

from api.models.library_share import one_read_of_received_shares

type SyncHandler = Callable[[HttpRequest], HttpResponseBase]
type AsyncHandler = Callable[[HttpRequest], Awaitable[HttpResponseBase]]


class OneReadOfLibrarySharesMiddleware:
    sync_capable = True
    async_capable = True

    def __init__(self, get_response: SyncHandler | AsyncHandler) -> None:
        self.get_response = get_response
        self.is_async = iscoroutinefunction(get_response)
        if self.is_async:
            markcoroutinefunction(self)

    def __call__(
        self, request: HttpRequest
    ) -> HttpResponseBase | Awaitable[HttpResponseBase]:
        if self.is_async:
            return self._async_call(request)
        with one_read_of_received_shares():
            return self.get_response(request)

    async def _async_call(self, request: HttpRequest) -> HttpResponseBase:
        with one_read_of_received_shares():
            response = self.get_response(request)
            if isinstance(response, HttpResponseBase):
                return response
            return await response
