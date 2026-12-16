from __future__ import annotations

import os
import socket
import sys
import urllib.request
from pathlib import Path

import uvicorn
from asgiref.typing import ASGIReceiveCallable, ASGISendCallable, Scope

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from librephotos import home_network, web_port

THIS_COMPUTER = "127.0.0.1"


async def hello(
    scope: Scope, receive: ASGIReceiveCallable, send: ASGISendCallable
) -> None:
    await send(
        {
            "type": "http.response.start",
            "status": 200,
            "headers": [],
            "trailers": False,
        }
    )
    await send({"type": "http.response.body", "body": b"others", "more_body": False})


def small_server() -> uvicorn.Server:
    return uvicorn.Server(uvicorn.Config(hello, lifespan="off", log_level="warning"))


def answers(address: str, port: int) -> bool:
    try:
        with urllib.request.urlopen(f"http://{address}:{port}/", timeout=3) as got:
            return bool(got.read() == b"others")
    except OSError:
        return False


def expect(what: str, holds: bool) -> None:
    print(f"{'ok' if holds else 'FAILED'}: {what}")
    if not holds:
        raise SystemExit(1)


def reaches(own: socket.socket, port: int) -> bool:
    own.settimeout(3)
    with socket.create_connection((THIS_COMPUTER, port), 3) as visitor:
        try:
            accepted, peer = own.accept()
        except TimeoutError:
            return False
        accepted.close()
        return bool(peer == visitor.getsockname())


def check_a_start_for_everybody() -> None:
    [everybody] = web_port.listen(home_network.EVERY_ADDRESS, 0)
    claim = web_port.Claim(everybody.getsockname()[1], [everybody])
    expect("a start with --host 0.0.0.0 also holds 127.0.0.1", claim.hold_own_address())
    expect("this computer reaches that one", reaches(claim.sockets[-1], claim.port))
    claim.close()


def main() -> None:
    if os.environ.get("CI") != "true":
        raise SystemExit("This opens a port on every address. It only runs in CI.")
    outside = home_network.home_address()
    if outside is None:
        raise SystemExit("This computer has no address in a network.")
    [own] = web_port.listen(THIS_COMPUTER, 0)
    port = own.getsockname()[1]
    claim = web_port.Claim(port, [own])
    expect("the claimed port is this program's own", claim.hold_own_address())
    network = home_network.HomeNetwork(port, server=small_server)
    expect("closed for others at first", not answers(outside, port))
    for _ in range(2):
        network.open()
        expect(f"open for others at {outside}", answers(outside, port))
        expect("this computer still reaches its own listener", reaches(own, port))
        network.close()
        expect("closed for others again", not answers(outside, port))
    network.stop()
    claim.close()
    check_a_start_for_everybody()


if __name__ == "__main__":
    main()
