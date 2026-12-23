"""Block construction. The record shape is defined in /schema/block.schema.json."""

from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass, field

from .text import Box

TENANT = "open_library"


@dataclass
class Block:
    key: str
    type: str
    page: int
    bbox: Box
    text: str
    parent: Block | None = None
    data: dict = field(default_factory=dict)
    fields: dict = field(default_factory=dict)
    links: list[dict] = field(default_factory=list)
    continued: list[dict] = field(default_factory=list)
    public: bool = True
    rights_note: str | None = None
    id: str = ""
    order: int = 0

    def link(self, type_: str, target: Block | None, ref: str | None = None) -> None:
        entry: dict = {"type": type_, "target": target}
        if ref is not None:
            entry["ref"] = ref
        self.links.append(entry)


class Document:
    def __init__(self, document_id: str, revision: str):
        self.document_id = document_id
        self.revision = revision
        self.blocks: list[Block] = []
        self._keys: set[str] = set()
        self._children: dict[str, int] = {}

    def add(self, block: Block) -> Block:
        base, n = block.key, 2
        while block.key in self._keys:
            block.key = f"{base}~{n}"
            n += 1
        self._keys.add(block.key)
        seed = f"{self.document_id}\n{self.revision}\n{block.key}"
        block.id = "blk_" + hashlib.sha256(seed.encode()).hexdigest()[:20]
        parent = block.parent.key if block.parent else ""
        block.order = self._children.get(parent, 0)
        self._children[parent] = block.order + 1
        self.blocks.append(block)
        return block

    def of(self, *types: str) -> list[Block]:
        return [b for b in self.blocks if b.type in types]

    def records(self) -> list[dict]:
        return [self._record(b) for b in self.blocks]

    def _record(self, b: Block) -> dict:
        annotation = {
            "block_id": b.id,
            "document_id": self.document_id,
            "revision": self.revision,
            "key": b.key,
            "type": b.type,
            "parent_id": b.parent.id if b.parent else None,
            "order": b.order,
            "anchor": {"page": b.page, "bbox": b.bbox},
            "links": [{**link, "target": link["target"].id if link["target"] else None} for link in b.links],
            "data": b.data,
            "content_hash": "sha256:" + hashlib.sha256(b.text.encode()).hexdigest(),
            "trust": "ai_parsed",
            "public": b.public,
        }
        if b.continued:
            annotation["continued"] = b.continued
        if b.rights_note:
            annotation["rights_note"] = b.rights_note
        content = {"block_id": b.id, "tenant_id": TENANT, "text": b.text}
        if b.fields:
            content["fields"] = b.fields
        return {"annotation": annotation, "content": content}


def normalize_part_number(value: str) -> str:
    """Search key: `88-20260-22`, `88 20260 22` and `882026022` all match."""
    return re.sub(r"[^A-Z0-9]", "", value.upper())
