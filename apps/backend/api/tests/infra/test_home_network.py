import socket
import threading
import urllib.request
from typing import Any
from unittest import skipIf
from unittest.mock import patch

import uvicorn
from django.test import SimpleTestCase

from librephotos import home_network, web_port

THIS_COMPUTER = "127.0.0.1"
OTHER_ADDRESS = "127.0.0.2"


async def hello(scope: Any, receive: Any, send: Any) -> None:
    await send({"type": "http.response.start", "status": 200, "headers": []})
    await send({"type": "http.response.body", "body": b"hello"})


def small_server() -> uvicorn.Server:
    return uvicorn.Server(
        uvicorn.Config(hello, lifespan="off", log_config=None, log_level="critical")
    )


def answers(port: int) -> bool:
    try:
        with urllib.request.urlopen(
            f"http://{OTHER_ADDRESS}:{port}/", timeout=2
        ) as got:
            return bool(got.read() == b"hello")
    except OSError:
        return False


@skipIf(web_port.sys.platform == "darwin", "macOS has no second loopback address")
class HomeNetworkTest(SimpleTestCase):
    def setUp(self):
        self.own = socket.socket()
        self.addCleanup(self.own.close)
        self.own.bind((THIS_COMPUTER, 0))
        self.own.listen()
        self.port = self.own.getsockname()[1]
        self.network = home_network.HomeNetwork(self.port, OTHER_ADDRESS, small_server)
        self.addCleanup(self.network.stop)

    def test_it_opens_the_same_port_next_to_this_computer_and_closes_again(self):
        self.assertFalse(self.network.is_open)
        self.assertFalse(answers(self.port))

        self.network.open()
        self.network.open()
        self.assertTrue(self.network.is_open)
        self.assertTrue(answers(self.port))

        self.network.close()
        self.network.close()
        self.assertFalse(self.network.is_open)
        self.assertFalse(answers(self.port))

        self.network.open()
        self.assertTrue(answers(self.port))

    def test_a_taken_port_is_an_error_and_stays_closed(self):
        with socket.socket() as other:
            other.bind((OTHER_ADDRESS, self.port))
            other.listen()

            with self.assertRaises(OSError):
                self.network.open()

        self.assertFalse(self.network.is_open)

    def test_a_server_that_ends_at_once_is_an_error(self):
        class Broken(uvicorn.Server):
            def run(self, sockets: list[socket.socket] | None = None) -> None:
                for held in sockets or []:
                    held.close()

        network = home_network.HomeNetwork(
            self.port,
            OTHER_ADDRESS,
            lambda: Broken(uvicorn.Config(hello, log_config=None)),
        )

        with self.assertRaises(OSError):
            network.open()

        self.assertFalse(network.is_open)

    def test_it_never_opens_after_the_program_stopped(self):
        self.network.stop()

        self.network.open()

        self.assertFalse(answers(self.port))

    def test_the_program_does_not_wait_for_it(self):
        self.network.open()

        threads = [
            each for each in threading.enumerate() if each.name == "home-network"
        ]

        self.assertTrue(threads)
        self.assertTrue(all(thread.daemon for thread in threads))


class AddressForOthersTest(SimpleTestCase):
    def test_the_address_in_the_home_network_replaces_the_one_of_this_computer(self):
        with patch.object(home_network, "home_address", lambda: "192.168.1.20"):
            for url in ("http://localhost:8020/", "http://127.0.0.1:8020/"):
                self.assertEqual(
                    "http://192.168.1.20:8020", home_network.address_for_others(url)
                )
            self.assertEqual(
                "http://10.0.0.4:8000",
                home_network.address_for_others("http://10.0.0.4:8000/"),
            )

    def test_without_a_network_there_is_none(self):
        with patch.object(home_network, "home_address", lambda: None):
            self.assertIsNone(home_network.address_for_others("http://localhost:8000/"))

    def test_a_loopback_answer_is_not_an_address_for_others(self):
        with patch.object(home_network, "OUTSIDE", (THIS_COMPUTER, 9)):
            self.assertIsNone(home_network.home_address())
