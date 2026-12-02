"""Turn raw OCR / PDF lines into clean, listenable blocks (headings + paragraphs)
and split them into sentences for the player."""
import re
import statistics
from collections import Counter
from dataclasses import dataclass


@dataclass
class Line:
    text: str
    height: float  # font size (PDF text layer) or box height in px (OCR)
    top: float     # y position on the page, used to detect paragraph gaps
    page: int
    bold: bool = False


PAGE_NUM = re.compile(r"^(page\s*)?\d{1,4}(\s*(of|/)\s*\d{1,4})?$", re.I)
END_PUNCT = re.compile(r"[.!?:;\"”')\]]$")


def _norm(text: str) -> str:
    """Normalise a line so running headers like 'Chapter 3 | 12' match across pages."""
    return re.sub(r"\d+", "#", text.lower()).strip()


def _drop_noise(lines: list[Line]) -> list[Line]:
    lines = [l for l in lines if l.text.strip() and not PAGE_NUM.match(l.text.strip())]
    pages = {l.page for l in lines}
    if len(pages) >= 3:
        # Running headers/footers: same short text in the top/bottom 2 lines of at least half the pages
        seen = Counter()
        for p in pages:
            on_page = sorted((l for l in lines if l.page == p), key=lambda l: l.top)
            edges = on_page[:2] + on_page[-2:]
            for t in {_norm(l.text) for l in edges if len(l.text.split()) <= 10}:
                seen[t] += 1
        repeated = {t for t, n in seen.items() if n >= max(3, 0.6 * len(pages))}
        lines = [l for l in lines if _norm(l.text) not in repeated]
    return lines


def _join(prev: str, nxt: str) -> str:
    # Rejoin words split across lines: "inter-\naction" -> "interaction"
    if prev.endswith("-") and nxt[:1].islower():
        return prev[:-1] + nxt
    return prev + " " + nxt


def build_blocks(lines: list[Line]) -> list[dict]:
    lines = _drop_noise(lines)
    if not lines:
        return []
    lines.sort(key=lambda l: (l.page, l.top))
    body_h = statistics.median(l.height for l in lines)

    def is_heading(l: Line) -> bool:
        words = len(l.text.split())
        if words == 0 or words > 14 or l.text.rstrip().endswith((".", ",")):
            return False
        return l.height >= body_h * 1.2 or (l.bold and words <= 10)

    blocks: list[dict] = []
    prev: Line | None = None
    for l in lines:
        text = l.text.strip()
        heading = is_heading(l)
        cur = blocks[-1] if blocks else None

        if cur and prev:
            same_kind = (cur["type"] == "heading") == heading
            if l.page == prev.page:
                gap = l.top - prev.top
                close = gap < max(prev.height, l.height) * 1.9
            else:
                # A paragraph continues onto the next page if it didn't end a sentence
                close = cur["type"] == "paragraph" and not END_PUNCT.search(cur["text"])
            if same_kind and close:
                cur["text"] = _join(cur["text"], text)
                prev = l
                continue

        blocks.append({"type": "heading" if heading else "paragraph", "text": text, "page": l.page})
        prev = l

    out = []
    for i, b in enumerate(blocks):
        b["text"] = re.sub(r"\s+", " ", b["text"]).strip()
        b["sentences"] = split_sentences(b["text"]) if b["type"] == "paragraph" else [b["text"]]
        b["id"] = i
        if b["sentences"]:
            out.append(b)
    return out


ABBREVIATIONS = ["e.g", "i.e", "et al", "etc", "fig", "figs", "eq", "dr", "mr", "mrs", "ms",
                 "prof", "vs", "cf", "no", "pp", "vol", "ch", "approx", "st"]
_ABBR_RE = re.compile(r"\b(" + "|".join(re.escape(a) for a in ABBREVIATIONS) + r")\.", re.I)
_SPLIT_RE = re.compile(r"(?<=[.!?])[\"”')\]]*\s+(?=[A-Z0-9\"“(\[])")
MAX_CHARS = 280  # very long utterances get cut off in some browsers' speech engines


def split_sentences(text: str) -> list[str]:
    protected = _ABBR_RE.sub(lambda m: m.group(1) + "§", text)
    protected = re.sub(r"\b([A-Z])\.", r"\1§", protected)  # initials: "J. Smith"
    parts = [p.replace("§", ".").strip() for p in _SPLIT_RE.split(protected)]
    out = []
    for p in filter(None, parts):
        while len(p) > MAX_CHARS:
            cut = max(p.rfind("; ", 0, MAX_CHARS), p.rfind(", ", 0, MAX_CHARS))
            if cut < 80:
                cut = p.rfind(" ", 0, MAX_CHARS)
            out.append(p[: cut + 1].strip())
            p = p[cut + 1 :].strip()
        out.append(p)
    return out