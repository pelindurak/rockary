"""
Tests the real on_chat_message in agent.py with stand-ins for the Agentverse packages (not installed
locally), so the order of acknowledgement, rating and reply is checked. Run: python agent-tests/test_agent_handler.py
"""

import asyncio
import os
import sys
import types
import unittest

# Kept outside fetch-agent/ on purpose: `avctl hosting deploy` uploads every .py file in that folder,
# and this test fakes the Agentverse packages, which would break the hosted agent.
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "fetch-agent"))


def _stub_agentverse():
    class Model:
        def __init__(self, **kwargs):
            self.__dict__.update(kwargs)

    class Protocol:
        def __init__(self, spec=None):
            pass

        def on_message(self, model):
            return lambda fn: fn

    class Agent:
        def include(self, *args, **kwargs):
            pass

    modules = {
        "uagents": types.ModuleType("uagents"),
        "uagents_core": types.ModuleType("uagents_core"),
        "uagents_core.contrib": types.ModuleType("uagents_core.contrib"),
        "uagents_core.contrib.protocols": types.ModuleType("uagents_core.contrib.protocols"),
        "uagents_core.contrib.protocols.chat": types.ModuleType("uagents_core.contrib.protocols.chat"),
        "uagents_core.storage": types.ModuleType("uagents_core.storage"),
    }
    modules["uagents"].Agent, modules["uagents"].Context, modules["uagents"].Protocol = Agent, object, Protocol
    chat = modules["uagents_core.contrib.protocols.chat"]
    for name in (
        "ChatAcknowledgement", "ChatMessage", "MetadataContent", "ResourceContent",
        "StartSessionContent", "TextContent",
    ):
        setattr(chat, name, type(name, (Model,), {}))
    chat.chat_protocol_spec = object()
    modules["uagents_core.storage"].ExternalStorage = object
    sys.modules.update(modules)


_stub_agentverse()
import agent  # noqa: E402
import rockary  # noqa: E402

chat = sys.modules["uagents_core.contrib.protocols.chat"]
JPEG = b"\xff\xd8\xff" + b"0" * 100


class Ctx:
    def __init__(self, events, ack_delay=0.2, ack_error=None):
        self.events, self.ack_delay, self.ack_error = events, ack_delay, ack_error
        self.storage = {}
        self.logger = types.SimpleNamespace(info=lambda line: events.append(f"log: {line}"))

    async def send(self, sender, message):
        kind = type(message).__name__
        if kind == "ChatAcknowledgement":
            self.events.append("ack start")
            await asyncio.sleep(self.ack_delay)
            if self.ack_error:
                raise self.ack_error
            self.events.append("ack done")
        elif kind == "ChatMessage":
            item = message.content[0]
            self.events.append("send metadata" if type(item).__name__ == "MetadataContent" else f"send reply: {item.text}")


def message(*content):
    return chat.ChatMessage(timestamp=None, msg_id="m1", content=list(content))


def photo():
    resource = types.SimpleNamespace(uri="https://example.test/p.jpg", metadata={})
    return chat.ResourceContent(resource_id="r1", resource=resource)


class HandlerTest(unittest.TestCase):
    def run_handler(self, msg, ack_error=None, resource=None):
        events = []
        seen = {}

        async def fake_handle(storage, sender, text, fetch_image=None, photo_url=None, log=print, **kwargs):
            events.append("rating start")
            seen["photo_url"] = photo_url
            seen["has_fetch"] = fetch_image is not None
            return "Rockary: reply"

        saved = rockary.handle, rockary.download_url, agent._post_ping
        rockary.handle, rockary.download_url, agent._post_ping = fake_handle, (lambda url: JPEG), (lambda s: None)
        try:
            asyncio.run(agent.on_chat_message(Ctx(events, 0.01, ack_error), "user", msg))
        except Exception as error:
            events.append(f"raised {type(error).__name__}")
        finally:
            rockary.handle, rockary.download_url, agent._post_ping = saved
        return [e for e in events if not e.startswith("log:")], seen

    def test_ack_is_sent_before_the_photo_is_rated_and_the_reply_goes_last(self):
        events, _ = self.run_handler(message(photo()))
        self.assertEqual(
            events,
            ["ack start", "ack done", "rating start", f"send reply: {agent.LOOKING_TEXT}", "send reply: Rockary: reply"],
        )

    def test_photo_link_is_passed_to_the_rating(self):
        _, seen = self.run_handler(message(photo()))
        self.assertEqual(seen["photo_url"], "https://example.test/p.jpg")
        self.assertTrue(seen["has_fetch"])

    def test_photo_without_a_web_link_passes_no_link(self):
        item = photo()
        item.resource.uri = "agent-storage://asset"
        _, seen = self.run_handler(message(item))
        self.assertIsNone(seen["photo_url"])

    def test_text_message_is_acknowledged_then_answered(self):
        events, seen = self.run_handler(message(chat.TextContent(type="text", text="hello")))
        self.assertEqual(events, ["ack start", "ack done", "rating start", "send reply: Rockary: reply"])
        self.assertIsNone(seen["photo_url"])

    def test_session_start_acknowledges_then_allows_attachments(self):
        events, _ = self.run_handler(message(chat.StartSessionContent(type="start-session")))
        self.assertEqual(events, ["ack start", "ack done", "send metadata"])

    def test_empty_message_is_only_acknowledged(self):
        events, _ = self.run_handler(message())
        self.assertEqual(events, ["ack start", "ack done"])


if __name__ == "__main__":
    unittest.main()
