# AI Warehouse Assistant (Google Gemini Integration)

## Overview
The **AI Warehouse Assistant** integrates Google's official `google-genai` SDK into the Intelligent Warehouse AIoT Software to provide real-time, evidence-based operational analysis, RFID/BLE diagnostics, ML prediction interpretation, software troubleshooting, and Documentation RAG.

## Backend Environment Variables
Configure the following variables in `.env` (never expose `GEMINI_API_KEY` in frontend code):

```env
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-2.5-flash
GEMINI_EMBEDDING_MODEL=gemini-embedding-001
GEMINI_TIMEOUT_SEC=45.0
GEMINI_MAX_RETRIES=2
AI_ASSISTANT_CACHE_TTL_SEC=20
AI_ASSISTANT_RATE_LIMIT_PER_MIN=30
```

## Architecture
- **Models** (`backend/app/models/assistant.py`): `AIConversation`, `AIMessage`, `AIActionProposal`, `AIDocument`, `AIDocumentChunk`.
- **RAG Knowledge Base** (`backend/app/ai/rag_service.py`): Ingests `.md`, `.txt`, `.pdf`, and `.docx` files, chunks text, generates embeddings via Gemini (`gemini-embedding-001` with local deterministic fallback), and performs hybrid vector + lexical search.
- **Secure Function Calling** (`backend/app/ai/assistant_tools.py`): 15 validated, RBAC-protected, tenant-scoped tools (`get_inventory_status`, `get_misplaced_items`, `get_inventory_discrepancies`, `get_rfid_read_history`, `get_ble_telemetry`, `get_gateway_status`, `get_reader_performance`, `get_warehouse_alerts`, `get_item_movement_history`, `get_demand_forecast`, `get_ai_predictions`, `get_system_errors`, `generate_inventory_report`, `search_documentation`, `propose_warehouse_action`).
- **Gemini Service** (`backend/app/ai/gemini_assistant.py`): Multi-turn conversation history, tool-calling loop, SSE streaming, rate limiting, audit logging, and graceful fallback when offline or unconfigured.
- **API Router** (`backend/app/api/v1/assistant.py`): Endpoints under `/api/v1/ai/assistant/*`.
- **Frontend UI** (`frontend/src/components/assistant/AIWarehouseAssistantTab.tsx`): Accessible via the **AI Warehouse Assistant** sidebar navigation item.
