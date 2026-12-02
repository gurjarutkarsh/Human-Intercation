"""OCR / text extraction. Swap in your own model in `ocr_custom()` and set OCR_ENGINE=custom."""
import io
import os
import statistics

import pymupdf
from PIL import Image, ImageOps

from .layout import Line

OCR_ENGINE = os.getenv("OCR_ENGINE", "tesseract")  # "tesseract" | "custom"
MAX_PAGES = int(os.getenv("MAX_PAGES", "30"))
MIN_TEXT_CHARS = 50  # below this a PDF page is treated as a scan and OCR'd


def prepare_image(img: Image.Image) -> Image.Image:
    img = ImageOps.exif_transpose(img)  # phone photos are often stored sideways
    img = img.convert("L")
    if img.width < 1500:  # small photos OCR badly; upscale
        scale = 1500 / img.width
        img = img.resize((int(img.width * scale), int(img.height * scale)), Image.LANCZOS)
    return ImageOps.autocontrast(img)


def ocr_image(img: Image.Image, page: int) -> list[Line]:
    img = prepare_image(img)
    if OCR_ENGINE == "custom":
        return ocr_custom(img, page)
    return ocr_tesseract(img, page)


def ocr_tesseract(img: Image.Image, page: int) -> list[Line]:
    import pytesseract

    d = pytesseract.image_to_data(img, output_type=pytesseract.Output.DICT)
    groups: dict[tuple, list[int]] = {}
    for i, word in enumerate(d["text"]):
        if word.strip() and float(d["conf"][i]) > 30:
            key = (d["block_num"][i], d["par_num"][i], d["line_num"][i])
            groups.setdefault(key, []).append(i)
    lines = []
    for idx in groups.values():
        lines.append(Line(
            text=" ".join(d["text"][i] for i in idx),
            height=statistics.median(d["height"][i] for i in idx),
            top=min(d["top"][i] for i in idx),
            page=page,
        ))
    return lines


def ocr_custom(img: Image.Image, page: int) -> list[Line]:
    """Plug your own OCR model in here.

    Return one Line per text line, e.g. for a model that gives (box, text, confidence)
    where box = [[x1,y1],[x2,y2],[x3,y3],[x4,y4]]:

        results = MY_MODEL.run(numpy.array(img))
        return [
            Line(text=text,
                 height=box[3][1] - box[0][1],
                 top=box[0][1],
                 page=page)
            for box, text, conf in results if conf > 0.5
        ]
    """
    raise NotImplementedError("Connect your OCR model in backend/app/ocr_engine.py:ocr_custom")


def pdf_lines(data: bytes) -> tuple[list[Line], str]:
    """Use the PDF's own text layer when it has one (fast, exact); OCR scanned pages."""
    doc = pymupdf.open(stream=data, filetype="pdf")
    if doc.page_count > MAX_PAGES:
        raise ValueError(f"This PDF has {doc.page_count} pages. Up to {MAX_PAGES} pages can be read at once, so try splitting it into chapters.")
    lines: list[Line] = []
    used_ocr = False
    for pno, page in enumerate(doc, start=1):
        if len(page.get_text("text").strip()) >= MIN_TEXT_CHARS:
            for block in page.get_text("dict")["blocks"]:
                for ln in block.get("lines", []):
                    spans = [s for s in ln["spans"] if s["text"].strip()]
                    if not spans:
                        continue
                    lines.append(Line(
                        text="".join(s["text"] for s in ln["spans"]).strip(),
                        height=max(s["size"] for s in spans),
                        top=ln["bbox"][1],
                        page=pno,
                        bold=all(s["flags"] & 16 for s in spans),
                    ))
        else:
            used_ocr = True
            pix = page.get_pixmap(dpi=200)
            img = Image.open(io.BytesIO(pix.tobytes("png")))
            lines.extend(ocr_image(img, pno))
    return lines, ("ocr" if used_ocr else "text-layer")