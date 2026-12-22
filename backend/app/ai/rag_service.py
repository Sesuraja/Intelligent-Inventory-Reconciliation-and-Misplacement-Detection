import hashlib
import io
import math
import os
import re
import zipfile
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.logging import logger
from app.models.assistant import AIDocument, AIDocumentChunk

LOCAL_EMBED_DIM = 128

_INJECTION_PATTERNS = [
    re.compile(r"(?i)ignore\s+(all\s+)?previous\s+instructions"),
    re.compile(r"(?i)system\s+prompt\s*:"),
    re.compile(r"(?i)you\s+are\s+now\s+in\s+developer\s+mode"),
    re.compile(r"(?i)disregard\s+(all\s+)?rules"),
]


def sanitize_untrusted_text(text: str) -> str:
    """Neutralizes prompt-injection patterns in retrieved documents or DB text."""
    if not text:
        return ""
    cleaned = text
    for pat in _INJECTION_PATTERNS:
        cleaned = pat.sub("[FILTERED_INSTRUCTION]", cleaned)
    return cleaned


def extract_text_from_bytes(filename: str, raw_bytes: bytes) -> Tuple[str, str]:
    """
    Extracts plain text and normalized doc_type from uploaded/local files.
    Supports .md, .txt, .pdf, .docx.
    """
    ext = Path(filename).suffix.lower().lstrip(".")
    if ext in ("md", "markdown", "txt", "log", "json", "csv", "yaml", "yml"):
        doc_type = "md" if ext in ("md", "markdown") else "txt"
        return raw_bytes.decode("utf-8", errors="replace"), doc_type

    if ext == "pdf":
        try:
            from pypdf import PdfReader

            reader = PdfReader(io.BytesIO(raw_bytes))
            pages = []
            for idx, page in enumerate(reader.pages):
                txt = page.extract_text() or ""
                if txt.strip():
                    pages.append(f"[Page {idx + 1}]\n{txt.strip()}")
            return "\n\n".join(pages), "pdf"
        except Exception as exc:
            raise ValueError(f"Failed to extract PDF text from '{filename}': {exc}") from exc

    if ext == "docx":
        try:
            with zipfile.ZipFile(io.BytesIO(raw_bytes)) as zf:
                xml_bytes = zf.read("word/document.xml")
            root = ET.fromstring(xml_bytes)
            paragraphs: List[str] = []
            for para in root.iter():
                if para.tag.endswith("}p"):
                    texts = [node.text for node in para.iter() if node.tag.endswith("}t") and node.text]
                    if texts:
                        paragraphs.append("".join(texts))
            return "\n\n".join(paragraphs), "docx"
        except Exception as exc:
            raise ValueError(f"Failed to extract DOCX text from '{filename}': {exc}") from exc

    raise ValueError(f"Unsupported document type '.{ext}'. Supported formats: .md, .txt, .pdf, .docx")


def chunk_text(text: str, chunk_size: int = 900, overlap: int = 150) -> List[str]:
    """Splits document text into meaningful overlapping chunks."""
    normalized = re.sub(r"\r\n?", "\n", (text or "").strip())
    if not normalized:
        return []

    paragraphs = [p.strip() for p in re.split(r"\n{2,}", normalized) if p.strip()]
    chunks: List[str] = []
    current = ""

    for para in paragraphs:
        if len(para) > chunk_size:
            if current:
                chunks.append(current.strip())
                current = ""
            start = 0
            while start < len(para):
                end = min(len(para), start + chunk_size)
                chunks.append(para[start:end].strip())
                if end >= len(para):
                    break
                start = max(0, end - overlap)
            continue

        if len(current) + len(para) + 2 <= chunk_size:
            current = f"{current}\n\n{para}".strip() if current else para
        else:
            if current:
                chunks.append(current.strip())
                tail = current[-overlap:] if len(current) > overlap else current
                current = f"{tail}\n\n{para}".strip()
            else:
                current = para

    if current.strip():
        chunks.append(current.strip())

    return chunks


def _local_hash_embedding(text: str, dim: int = LOCAL_EMBED_DIM) -> List[float]:
    """Deterministic local feature-hashed embedding for offline/fallback vector search."""
    vec = [0.0] * dim
    tokens = re.findall(r"[a-z0-9_]{2,}", (text or "").lower())
    if not tokens:
        return vec
    for i, tok in enumerate(tokens):
        digest = hashlib.sha256(tok.encode("utf-8")).digest()
        idx = int.from_bytes(digest[:4], "big") % dim
        sign = 1.0 if (digest[4] & 1) == 0 else -1.0
        vec[idx] += sign
        if i + 1 < len(tokens):
            bigram = f"{tok}_{tokens[i + 1]}"
            bdigest = hashlib.sha256(bigram.encode("utf-8")).digest()
            bidx = int.from_bytes(bdigest[:4], "big") % dim
            vec[bidx] += 0.5
    norm = math.sqrt(sum(v * v for v in vec)) or 1.0
    return [round(v / norm, 6) for v in vec]


def _cosine_similarity(a: List[float], b: List[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0.0 or nb == 0.0:
        return 0.0
    return dot / (na * nb)


def _has_valid_gemini_key() -> bool:
    key = (settings.GEMINI_API_KEY or "").strip()
    return bool(key and not key.startswith("your_gemini"))


def generate_embedding(text: str) -> Tuple[List[float], str]:
    """
    Generates an embedding via Google Gemini Embeddings API when configured,
    falling back to deterministic local vector embedding if unavailable.
    """
    if _has_valid_gemini_key():
        try:
            from google import genai

            client = genai.Client(api_key=settings.GEMINI_API_KEY.strip())
            res = client.models.embed_content(
                model=settings.GEMINI_EMBEDDING_MODEL,
                contents=text[:6000],
            )
            if res and getattr(res, "embeddings", None):
                values = list(res.embeddings[0].values)
                if values:
                    return values, settings.GEMINI_EMBEDDING_MODEL
        except Exception as exc:
            logger.warning(f"Gemini embedding fallback to local hash vector: {exc}")

    return _local_hash_embedding(text), "local-hash-v1"


class RAGService:
    """Software Documentation Knowledge Base (RAG) ingestion and retrieval."""

    @staticmethod
    def ingest_document(
        db: Session,
        *,
        title: str,
        filename: str,
        raw_bytes: bytes,
        uploaded_by: str = "system",
        source_path: Optional[str] = None,
        is_system_doc: bool = False,
    ) -> AIDocument:
        text, doc_type = extract_text_from_bytes(filename, raw_bytes)
        content_hash = hashlib.sha256(raw_bytes).hexdigest()

        existing = db.query(AIDocument).filter(AIDocument.filename == filename).first()
        if existing and existing.content_hash == content_hash and existing.chunk_count > 0:
            return existing

        if existing:
            db.delete(existing)
            db.flush()

        chunks = chunk_text(text)
        doc = AIDocument(
            title=title or filename,
            filename=filename,
            doc_type=doc_type,
            source_path=source_path,
            content_hash=content_hash,
            chunk_count=len(chunks),
            uploaded_by=uploaded_by,
            is_system_doc=is_system_doc,
        )
        db.add(doc)
        db.flush()

        for idx, chunk in enumerate(chunks):
            vec, emb_model = generate_embedding(chunk)
            db.add(
                AIDocumentChunk(
                    document_id=doc.id,
                    chunk_index=idx,
                    chunk_text=chunk,
                    embedding_json=vec,
                    embedding_model=emb_model,
                    metadata_json={"filename": filename, "title": title or filename, "doc_type": doc_type},
                )
            )

        db.commit()
        db.refresh(doc)
        return doc

    @staticmethod
    def index_workspace_docs(db: Session) -> Dict[str, Any]:
        """Auto-indexes existing docs/ markdown, README.md, and hardware/reconciliation guides."""
        root = Path(__file__).resolve().parents[3]
        candidates: List[Path] = []
        docs_dir = root / "docs"
        if docs_dir.exists():
            candidates.extend(sorted(docs_dir.glob("*.md")))
        for extra_name in ("README.md", "RFID Inventory Reconciliation Report.docx"):
            p = root / extra_name
            if p.exists():
                candidates.append(p)

        indexed = 0
        skipped = 0
        errors: List[str] = []

        for path in candidates:
            try:
                raw = path.read_bytes()
                chash = hashlib.sha256(raw).hexdigest()
                existing = db.query(AIDocument).filter(AIDocument.filename == path.name).first()
                if existing and existing.content_hash == chash and existing.chunk_count > 0:
                    skipped += 1
                    continue
                RAGService.ingest_document(
                    db,
                    title=path.stem.replace("_", " "),
                    filename=path.name,
                    raw_bytes=raw,
                    uploaded_by="system",
                    source_path=str(path),
                    is_system_doc=True,
                )
                indexed += 1
            except Exception as exc:
                errors.append(f"{path.name}: {exc}")

        return {"indexed": indexed, "skipped": skipped, "errors": errors}

    @staticmethod
    def search(db: Session, query: str, top_k: int = 5) -> List[Dict[str, Any]]:
        """Hybrid vector + lexical search over ingested documentation chunks."""
        chunks = db.query(AIDocumentChunk).join(AIDocument).all()
        if not chunks:
            RAGService.index_workspace_docs(db)
            chunks = db.query(AIDocumentChunk).join(AIDocument).all()

        if not chunks:
            return []

        q_vec, q_model = generate_embedding(query)
        q_local = _local_hash_embedding(query)
        q_tokens = set(re.findall(r"[a-z0-9_]{2,}", (query or "").lower()))

        scored: List[Tuple[float, AIDocumentChunk]] = []
        for ch in chunks:
            chunk_tokens = set(re.findall(r"[a-z0-9_]{2,}", (ch.chunk_text or "").lower()))
            lexical = len(q_tokens & chunk_tokens) / max(1, len(q_tokens))

            vec_score = 0.0
            if ch.embedding_json:
                if ch.embedding_model == q_model and len(ch.embedding_json) == len(q_vec):
                    vec_score = _cosine_similarity(q_vec, ch.embedding_json)
                elif ch.embedding_model == "local-hash-v1":
                    vec_score = _cosine_similarity(q_local, ch.embedding_json)
                else:
                    vec_score = _cosine_similarity(q_local, _local_hash_embedding(ch.chunk_text))

            combined = (0.65 * vec_score) + (0.35 * lexical)
            if combined > 0.05 or lexical > 0:
                scored.append((combined, ch))

        scored.sort(key=lambda item: item[0], reverse=True)
        results: List[Dict[str, Any]] = []
        for score, ch in scored[: max(1, min(top_k, 10))]:
            doc = ch.document
            results.append(
                {
                    "source_type": "Documentation",
                    "document_id": doc.id if doc else ch.document_id,
                    "title": doc.title if doc else "Documentation",
                    "filename": doc.filename if doc else "unknown",
                    "doc_type": doc.doc_type if doc else "md",
                    "chunk_index": ch.chunk_index,
                    "relevance_score": round(float(score), 4),
                    "excerpt": sanitize_untrusted_text(ch.chunk_text),
                }
            )
        return results

    @staticmethod
    def list_documents(db: Session) -> List[Dict[str, Any]]:
        docs = db.query(AIDocument).order_by(AIDocument.is_system_doc.desc(), AIDocument.created_at.desc()).all()
        return [
            {
                "id": d.id,
                "title": d.title,
                "filename": d.filename,
                "doc_type": d.doc_type,
                "chunk_count": d.chunk_count,
                "uploaded_by": d.uploaded_by,
                "is_system_doc": d.is_system_doc,
                "created_at": d.created_at.isoformat() if d.created_at else None,
            }
            for d in docs
        ]
