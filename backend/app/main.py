import io
import time

from fastapi import FastAPI, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from PIL import Image, UnidentifiedImageError

from .layout import build_blocks
from .ocr_engine import ocr_image, pdf_lines

MAX_BYTES = 20 * 1024 * 1024

app = FastAPI(title="Listen Reader API")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


@app.get("/health")
def health():
    return {"ok": True}


@app.post("/ocr")
async def ocr(file: UploadFile):
    start = time.perf_counter()
    data = await file.read()
    if not data:
        raise HTTPException(400, "This file is empty. Try choosing it again.")
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "Files up to 20 MB can be read, so try a single chapter instead.")

    try:
        if data[:4] == b"%PDF":
            lines, source = pdf_lines(data)
        else:
            lines, source = ocr_image(Image.open(io.BytesIO(data)), page=1), "ocr"
    except UnidentifiedImageError:
        raise HTTPException(415, "This file type can't be read. Upload a PDF, or a photo in JPG or PNG format.")
    except ValueError as e:
        raise HTTPException(413, str(e))

    blocks = build_blocks(lines)
    if not blocks:
        raise HTTPException(422, "No text could be found. A sharper, well-lit photo of the page usually works.")

    first_heading = next((b["text"] for b in blocks if b["type"] == "heading"), None)
    name = (file.filename or "Untitled").rsplit(".", 1)[0]
    return {
        "title": (first_heading or name)[:80],
        "source": source,
        "pages": max(b["page"] for b in blocks),
        "blocks": blocks,
        "processing_ms": round((time.perf_counter() - start) * 1000),
    }