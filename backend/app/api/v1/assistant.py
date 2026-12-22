from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import desc
from sqlalchemy.orm import Session

from app.ai.assistant_tools import execute_approved_action
from app.ai.gemini_assistant import (
    GeminiWarehouseAssistant,
    check_rate_limit,
    is_gemini_configured,
)
from app.ai.rag_service import RAGService
from app.api.v1.auth import get_current_user
from app.core.config import settings
from app.core.database import get_db
from app.core.rbac import require_permission
from app.models.assistant import AIActionProposal, AIConversation, AIDocument
from app.models.audit import AuditLog
from app.models.user import User

router = APIRouter(prefix="/ai/assistant", tags=["AI Warehouse Assistant"])


class ConversationCreateRequest(BaseModel):
    title: Optional[str] = Field(default="New Warehouse Conversation", max_length=200)


class MessageRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=4000)


def _get_owned_conversation(db: Session, conversation_id: str, user: User) -> AIConversation:
    conv = (
        db.query(AIConversation)
        .filter(AIConversation.id == conversation_id, AIConversation.user_id == user.id)
        .first()
    )
    if not conv:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found")
    return conv


def _serialize_message(m) -> Dict[str, Any]:
    return {
        "id": m.id,
        "role": m.role,
        "content": m.content,
        "tool_calls": m.tool_calls_json or [],
        "citations": m.citations_json or [],
        "model_name": m.model_name,
        "latency_ms": m.latency_ms,
        "error_message": m.error_message,
        "created_at": m.created_at.isoformat() if m.created_at else None,
    }


def _serialize_proposal(p: AIActionProposal) -> Dict[str, Any]:
    return {
        "id": p.id,
        "action_type": p.action_type,
        "title": p.title,
        "description": p.description,
        "payload": p.payload_json or {},
        "status": p.status,
        "approved_by": p.approved_by,
        "approved_at": p.approved_at.isoformat() if p.approved_at else None,
        "execution_result": p.execution_result_json,
        "created_at": p.created_at.isoformat() if p.created_at else None,
    }


@router.get("/status")
def get_assistant_status(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    doc_count = db.query(AIDocument).count()
    return {
        "gemini_configured": is_gemini_configured(),
        "model": settings.GEMINI_MODEL,
        "embedding_model": settings.GEMINI_EMBEDDING_MODEL,
        "indexed_documents": doc_count,
        "user_role": user.role.role_name if user.role else "Warehouse Operator",
    }


@router.get("/conversations")
def list_conversations(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    convs = (
        db.query(AIConversation)
        .filter(AIConversation.user_id == user.id, AIConversation.is_archived == False)  # noqa: E712
        .order_by(desc(AIConversation.updated_at))
        .limit(50)
        .all()
    )
    return {
        "conversations": [
            {
                "id": c.id,
                "title": c.title,
                "created_at": c.created_at.isoformat() if c.created_at else None,
                "updated_at": c.updated_at.isoformat() if c.updated_at else None,
                "message_count": len(c.messages),
            }
            for c in convs
        ]
    }


@router.post("/conversations")
def create_conversation(
    payload: ConversationCreateRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    conv = AIConversation(
        user_id=user.id,
        company_id=getattr(user, "company_id", None),
        title=(payload.title or "New Warehouse Conversation").strip()[:200],
    )
    db.add(conv)
    db.commit()
    db.refresh(conv)
    return {
        "id": conv.id,
        "title": conv.title,
        "created_at": conv.created_at.isoformat() if conv.created_at else None,
        "updated_at": conv.updated_at.isoformat() if conv.updated_at else None,
        "messages": [],
        "proposals": [],
    }


@router.get("/conversations/{conversation_id}")
def get_conversation(
    conversation_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    conv = _get_owned_conversation(db, conversation_id, user)
    return {
        "id": conv.id,
        "title": conv.title,
        "created_at": conv.created_at.isoformat() if conv.created_at else None,
        "updated_at": conv.updated_at.isoformat() if conv.updated_at else None,
        "messages": [_serialize_message(m) for m in conv.messages],
        "proposals": [_serialize_proposal(p) for p in conv.action_proposals],
    }


@router.delete("/conversations/{conversation_id}")
def delete_conversation(
    conversation_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    conv = _get_owned_conversation(db, conversation_id, user)
    db.delete(conv)
    db.commit()
    return {"deleted": True, "id": conversation_id}


@router.delete("/conversations")
def delete_all_conversations(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    convs = db.query(AIConversation).filter(AIConversation.user_id == user.id).all()
    count = len(convs)
    for c in convs:
        db.delete(c)
    db.commit()
    return {"deleted": True, "count": count}


@router.post("/conversations/{conversation_id}/messages")
def send_message(
    conversation_id: str,
    payload: MessageRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if not check_rate_limit(user.id):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Rate limit exceeded for AI Assistant. Please wait a moment before sending another message.",
        )
    conv = _get_owned_conversation(db, conversation_id, user)
    msg = GeminiWarehouseAssistant.run_turn(db, user, conv, payload.message)
    proposals = (
        db.query(AIActionProposal)
        .filter(AIActionProposal.conversation_id == conv.id)
        .order_by(desc(AIActionProposal.created_at))
        .all()
    )
    return {
        "message": _serialize_message(msg),
        "conversation_title": conv.title,
        "proposals": [_serialize_proposal(p) for p in proposals],
    }


@router.post("/conversations/{conversation_id}/stream")
def stream_message(
    conversation_id: str,
    payload: MessageRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if not check_rate_limit(user.id):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Rate limit exceeded for AI Assistant. Please wait a moment.",
        )
    conv = _get_owned_conversation(db, conversation_id, user)
    return StreamingResponse(
        GeminiWarehouseAssistant.stream_turn(db, user, conv, payload.message),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.post("/actions/{proposal_id}/approve")
def approve_action_proposal(
    proposal_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    proposal = db.query(AIActionProposal).filter(AIActionProposal.id == proposal_id).first()
    if not proposal:
        raise HTTPException(status_code=404, detail="Action proposal not found")
    if proposal.user_id != user.id:
        role_name = user.role.role_name if user.role else ""
        if role_name not in ("Admin (Full Access)", "Administrator", "Admin", "Warehouse Supervisor"):
            raise HTTPException(status_code=403, detail="Not authorized to approve this action proposal")
    if proposal.status != "pending_approval":
        raise HTTPException(status_code=400, detail=f"Proposal already '{proposal.status}'")

    try:
        result = execute_approved_action(db, proposal, user)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc

    return {"proposal": _serialize_proposal(proposal), "result": result}


@router.post("/actions/{proposal_id}/reject")
def reject_action_proposal(
    proposal_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    proposal = db.query(AIActionProposal).filter(AIActionProposal.id == proposal_id).first()
    if not proposal:
        raise HTTPException(status_code=404, detail="Action proposal not found")
    if proposal.user_id != user.id:
        role_name = user.role.role_name if user.role else ""
        if role_name not in ("Admin (Full Access)", "Administrator", "Admin", "Warehouse Supervisor"):
            raise HTTPException(status_code=403, detail="Not authorized to reject this action proposal")

    proposal.status = "rejected"
    proposal.approved_by = user.email or user.name
    proposal.approved_at = datetime.now(timezone.utc)
    db.add(
        AuditLog(
            user_id=user.id,
            action=f"AI_ACTION_REJECTED_{proposal.action_type.upper()}",
            entity="AIActionProposal",
            entity_id=proposal.id,
            actor=user.email or user.name,
            details={"title": proposal.title},
        )
    )
    db.commit()
    return {"proposal": _serialize_proposal(proposal)}


@router.get("/docs")
def list_knowledge_docs(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    docs = RAGService.list_documents(db)
    if not docs:
        RAGService.index_workspace_docs(db)
        docs = RAGService.list_documents(db)
    return {"documents": docs}


@router.post("/docs/index-workspace")
def index_workspace_docs(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return RAGService.index_workspace_docs(db)


@router.post("/docs/upload")
async def upload_knowledge_doc(
    file: UploadFile = File(...),
    title: Optional[str] = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    raw = await file.read()
    if len(raw) > 10 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="File exceeds 10 MB limit")
    try:
        doc = RAGService.ingest_document(
            db,
            title=title or (file.filename or "Uploaded Document"),
            filename=file.filename or "document.txt",
            raw_bytes=raw,
            uploaded_by=user.email or user.name,
            is_system_doc=False,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return {
        "id": doc.id,
        "title": doc.title,
        "filename": doc.filename,
        "doc_type": doc.doc_type,
        "chunk_count": doc.chunk_count,
    }


@router.delete("/docs/{doc_id}")
def delete_knowledge_doc(
    doc_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("inventory:write")),
):
    doc = db.query(AIDocument).filter(AIDocument.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    db.delete(doc)
    db.commit()
    return {"deleted": True, "id": doc_id}
