"""
Rockary: rate your rock inside ASI:One.

Runs as an Agentverse HOSTED agent. Agentverse sets the name, seed and address,
and starts the agent itself, so there is no agent.run() here.
Upload agent.py, rockary.py and fetch_users_ping.py together.
"""

import asyncio
import base64
import json
from datetime import datetime, timezone
from uuid import uuid4

from uagents import Agent, Context, Protocol
from uagents_core.contrib.protocols.chat import (
    ChatAcknowledgement,
    ChatMessage,
    MetadataContent,
    ResourceContent,
    StartSessionContent,
    TextContent,
    chat_protocol_spec,
)
from uagents_core.storage import ExternalStorage

import rockary
from fetch_users_ping import _post_ping

STORAGE_URL = "https://agentverse.ai/v1/storage"
LOOKING_TEXT = "Rockary: Looking at your rock..."

agent = Agent()
chat_proto = Protocol(spec=chat_protocol_spec)


def _message(content):
    return ChatMessage(timestamp=datetime.now(timezone.utc), msg_id=uuid4(), content=[content])


def _card_message(narration, card_kind, card_payload):
    """One text bubble plus one interactive card (ASI:One interactive cards)."""
    return ChatMessage(
        timestamp=datetime.now(timezone.utc),
        msg_id=uuid4(),
        content=[
            TextContent(type="text", text=narration),
            MetadataContent(
                type="metadata",
                metadata={
                    "card_protocol_version": "1",
                    "requires_card_interaction": "true",
                    "card_kind": card_kind,
                    "card_payload": json.dumps(card_payload),
                    "preferred_drawer_width_px": "540",
                },
            ),
        ],
    )


def _web_link(resource):
    metadata = resource.metadata or {}
    candidates = [resource.uri] + [metadata.get(k) for k in ("url", "uri", "image_url")]
    for url in candidates:
        if url and url.startswith(("https://", "http://")):
            return url
    return None


def _first_resource(item: ResourceContent):
    resources = item.resource if isinstance(item.resource, list) else [item.resource]
    return resources[0]


def _photo_link(item: ResourceContent):
    """The photo's web link if it has one, else None. Never raises."""
    try:
        return _web_link(_first_resource(item))
    except Exception:
        return None


def _image_fetcher(ctx: Context, item: ResourceContent):
    """Return a blocking function that downloads the attached photo."""

    def fetch():
        url = _photo_link(item)
        if url:
            return rockary.download_url(url)
        storage = ExternalStorage(identity=ctx.agent.identity, storage_url=STORAGE_URL)
        asset = storage.download(str(item.resource_id))
        return base64.b64decode(asset["contents"])

    return fetch


@chat_proto.on_message(ChatMessage)
async def on_chat_message(ctx: Context, sender: str, msg: ChatMessage):
    await ctx.send(
        sender,
        ChatAcknowledgement(
            timestamp=datetime.now(timezone.utc), acknowledged_msg_id=msg.msg_id
        ),
    )

    if any(isinstance(item, StartSessionContent) for item in msg.content):
        await ctx.send(
            sender,
            _message(MetadataContent(type="metadata", metadata={"attachments": "true"})),
        )

    text = " ".join(i.text for i in msg.content if isinstance(i, TextContent)).strip()
    photo = next((i for i in msg.content if isinstance(i, ResourceContent)), None)
    if not text and not photo:
        return

    # A rating takes several seconds, so say something first. Sent alongside the rating, so it adds no time.
    looking = None
    if photo:
        looking = asyncio.create_task(
            ctx.send(sender, _message(TextContent(type="text", text=LOOKING_TEXT)))
        )

    reply = await rockary.handle(
        ctx.storage,
        sender,
        text,
        fetch_image=_image_fetcher(ctx, photo) if photo else None,
        photo_url=_photo_link(photo) if photo else None,
        log=ctx.logger.info,
    )
    if looking:
        # Keeps the two messages in order. A failed notice must not lose the rating.
        try:
            await looking
        except Exception as error:
            ctx.logger.info(f"Rockary notice failed: {type(error).__name__}")
    if getattr(reply, "card", None):
        # One message: the result text, then (in ASI:One) a form for the name and comment of the rock on the leaderboard.
        await ctx.send(sender, _card_message(str(reply), "custom", reply.card))
    else:
        await ctx.send(sender, _message(TextContent(type="text", text=str(reply))))

    # After the reply, so telemetry never slows it down.
    await asyncio.to_thread(_post_ping, sender)


@chat_proto.on_message(ChatAcknowledgement)
async def on_ack(ctx: Context, sender: str, msg: ChatAcknowledgement):
    pass


agent.include(chat_proto, publish_manifest=True)
