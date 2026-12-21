import re
from datetime import datetime, timezone
from typing import Dict, Any, List, Set
from collections import Counter
from sqlalchemy.orm import Session

from app.models.inventory import Inventory
from app.models.product import Product
from app.models.location import Warehouse, Zone, Shelf
from app.models.reader import Reader, Antenna
from app.models.rfid_event import RFIDEvent
from app.models.discrepancy import Discrepancy
from app.models.alert import Alert
from app.models.wms import WMSInventory, WMSOrder, WMSTransaction
from app.models.cycle_count import CountList
from app.models.ai_model import AIModel
from app.ai.discrepancy_prediction import DiscrepancyPredictionEngine
from app.ai.duplicate_detection import DuplicateDetectionEngine
from app.ai.movement_patterns import MovementPatternEngine
from app.ai.audit_scheduling import SmartAuditScheduler
from app.ai.search_intelligence import SearchIntelligenceEngine
from app.ai.demand_forecasting import demand_engine
from app.ai.root_cause import root_cause_model


class InventoryAssistantEngine:
    """
    Core AI #14: Conversational Software-Wide AI Inventory Assistant.
    Handles natural greetings, software how-to / conceptual questions,
    direct entity lookups, and live warehouse analytics with human-sense
    clarity and zero robotic data dumps on casual messages.
    """

    version = "assistant-v3.0-conversational"

    @staticmethod
    def _tokenize(text: str) -> Set[str]:
        return set(re.findall(r"[a-z0-9_-]+", (text or "").lower()))

    @classmethod
    def get_dynamic_suggestions(cls, db: Session) -> List[str]:
        """Generates context-aware starter/follow-up questions from live DB state."""
        suggestions: List[str] = []

        misplaced_cnt = db.query(Inventory).filter(Inventory.status == "MISPLACED").count()
        if misplaced_cnt > 0:
            suggestions.append("Which products are currently suspected to be misplaced?")

        open_disc = db.query(Discrepancy).filter(
            Discrepancy.status.in_(["NEW", "AI_ANALYZED", "PENDING_VERIFICATION"])
        ).count()
        if open_disc > 0:
            suggestions.append("Show all open discrepancies and their root causes")

        offline_readers = db.query(Reader).filter(Reader.status != "ONLINE").count()
        if offline_readers > 0:
            suggestions.append("Which RFID readers or antennas are currently offline?")

        active_alerts = db.query(Alert).filter(Alert.status == "active").count()
        if active_alerts > 0:
            suggestions.append("What active system alerts need attention?")

        pending_orders = db.query(WMSOrder).filter(WMSOrder.status.in_(["PENDING", "PROCESSING"])).count()
        if pending_orders > 0:
            suggestions.append("Which WMS orders are currently pending?")

        first_shelf = db.query(Shelf).first()
        if first_shelf and len(suggestions) < 4:
            suggestions.append(f"What is the status and discrepancy risk of {first_shelf.shelf_code}?")

        first_inv = db.query(Inventory).first()
        if first_inv and len(suggestions) < 4:
            suggestions.append(f"Where is {first_inv.epc} right now?")

        if len(suggestions) < 4:
            suggestions.append("What audits are recommended today?")
        if len(suggestions) < 4:
            suggestions.append("Give me a full warehouse health summary")

        return suggestions[:4]

    @classmethod
    def _match_db_entities(cls, db: Session, q_raw: str) -> Dict[str, Any]:
        """Dynamically matches any real DB entity mentioned in the question."""
        q_lower = q_raw.lower()
        q_tokens = cls._tokenize(q_raw)

        matched_epcs = [
            i for i in db.query(Inventory).all()
            if i.epc and (i.epc.lower() in q_lower or i.epc.lower() in q_tokens)
        ]
        matched_products = [
            p for p in db.query(Product).all()
            if (p.sku and p.sku.lower() in q_lower)
            or (p.name and len(p.name) >= 3 and p.name.lower() in q_lower)
            or (p.category and len(p.category) >= 3 and p.category.lower() in q_lower)
        ]
        matched_shelves = [
            s for s in db.query(Shelf).all()
            if (s.shelf_code and s.shelf_code.lower() in q_lower)
            or (s.name and len(s.name) >= 3 and s.name.lower() in q_lower)
        ]
        matched_zones = [
            z for z in db.query(Zone).all()
            if (z.name and len(z.name) >= 3 and z.name.lower() in q_lower)
            or (z.code and z.code.lower() in q_lower)
        ]
        matched_readers = [
            r for r in db.query(Reader).all()
            if (r.reader_code and r.reader_code.lower() in q_lower)
            or (r.name and len(r.name) >= 3 and r.name.lower() in q_lower)
        ]
        matched_antennas = [
            a for a in db.query(Antenna).all()
            if a.antenna_code and a.antenna_code.lower() in q_lower
        ]
        matched_orders = [
            o for o in db.query(WMSOrder).all()
            if o.order_number and o.order_number.lower() in q_lower
        ]

        return {
            "epcs": matched_epcs,
            "products": matched_products,
            "shelves": matched_shelves,
            "zones": matched_zones,
            "readers": matched_readers,
            "antennas": matched_antennas,
            "orders": matched_orders,
        }

    @classmethod
    def _handle_conversational(cls, q: str, dynamic_followups: List[str], now_iso: str, q_raw: str) -> Dict[str, Any] | None:
        q_clean = re.sub(r"[^\w\s]", "", q).strip()
        words = q_clean.split()

        greetings = {"hi", "hello", "hey", "hii", "helo", "hola", "yo", "sup", "good morning", "good afternoon", "good evening"}
        thanks = {"thanks", "thank you", "thx", "ty", "appreciate it", "great", "awesome", "nice", "ok", "okay", "cool", "got it"}
        farewells = {"bye", "goodbye", "see you", "later", "cya"}

        if q_clean in greetings or (len(words) <= 3 and any(g in words for g in ("hi", "hello", "hey", "hii"))):
            return {
                "question": q_raw,
                "intent": "GREETING",
                "answer": (
                    "Hi! I'm your **AI Inventory Assistant**.\n\n"
                    "How can I help you today? You can ask me anything about your warehouse, such as:\n"
                    "- **Live Status**: misplaced items, open discrepancies, or a full warehouse summary\n"
                    "- **Item Tracking**: where a specific EPC or SKU is likely located\n"
                    "- **Audits & Risk**: which shelves to audit first or where discrepancies may happen\n"
                    "- **Software Help**: how RFID reconciliation, read-reliability, or WMS sync works"
                ),
                "items": [],
                "suggested_followups": dynamic_followups,
                "generated_at": now_iso,
            }

        if q_clean in thanks:
            return {
                "question": q_raw,
                "intent": "ACKNOWLEDGEMENT",
                "answer": "You're welcome! Let me know anytime you want to check an item, shelf, audit schedule, or reader status.",
                "items": [],
                "suggested_followups": dynamic_followups,
                "generated_at": now_iso,
            }

        if q_clean in farewells:
            return {
                "question": q_raw,
                "intent": "FAREWELL",
                "answer": "Goodbye! I'll keep monitoring your live warehouse data whenever you need me.",
                "items": [],
                "suggested_followups": [],
                "generated_at": now_iso,
            }

        if any(p in q for p in ("how are you", "who are you", "what are you", "what can you do", "help me", "what do you do")):
            return {
                "question": q_raw,
                "intent": "CAPABILITIES",
                "answer": (
                    "I'm your **AI Inventory Assistant** for this RFID Warehouse Reconciliation system.\n\n"
                    "Here is what I can help you with:\n"
                    "- **Locate Items**: Find where a missing or misplaced EPC/SKU is most likely sitting\n"
                    "- **Explain Discrepancies**: Predict whether a tag is genuinely missing or just unread (RF shadowing) and why\n"
                    "- **Prioritize Audits**: Recommend which shelves to count first based on risk, value, and pending shipments\n"
                    "- **Detect Conflicts & Patterns**: Spot duplicate EPC mappings and unusual item movements\n"
                    "- **Monitor Operations**: Check RFID reader/antenna health, active alerts, and WMS orders\n"
                    "- **Explain the Software**: Answer *how* any feature or metric in this platform works"
                ),
                "items": [],
                "suggested_followups": dynamic_followups,
                "generated_at": now_iso,
            }

        return None

    @classmethod
    def _handle_how_to_or_concept(cls, q: str, dynamic_followups: List[str], now_iso: str, q_raw: str) -> Dict[str, Any] | None:
        is_conceptual = any(q.startswith(p) for p in ("how does ", "how do ", "how to ", "what is ", "what does ", "explain ", "why does "))
        if not is_conceptual:
            return None

        topics = [
            (("read reliability", "read-reliability", "unread", "rf shadowing"),
             "**How Read-Reliability Prediction Works**\n"
             "When an expected RFID tag isn't seen in the latest scan, the AI checks its **previous read stability**, **RSSI signal history**, **packaging class** (e.g., metal/liquid), and **reader/antenna health**.\n"
             "- If reads were stable before and the shelf has a history of missed reads or RF interference, it classifies the item as **Possible Unread** instead of falsely flagging it as stolen or missing."),
            (("misplace", "destination", "reconcil", "rssi"),
             "**How Misplacement & Reconciliation Work**\n"
             "The system compares each item's **Expected Shelf** (from WMS/inventory records) against **Live RFID Antenna Reads**.\n"
             "- If an EPC is consistently detected by antennas on a different shelf with stronger **RSSI signal**, it is marked **Misplaced**.\n"
             "- **Destination Inference** ranks the top candidate shelves using recent RSSI gradients, spatial shelf proximity, and co-occurring items."),
            (("root cause", "root-cause"),
             "**How Root-Cause Analysis Works**\n"
             "For every discrepancy, the AI evaluates reader health, unauthorized movements, cross-read patterns, packaging attenuation, and duplicate EPC checks to predict the most likely cause — such as **Physical Relocation**, **RF Shadowing**, **Reader Outage**, **Incorrect WMS Transaction**, or **Duplicate EPC Mapping**."),
            (("cycle count", "audit", "schedule"),
             "**How Risk-Based Cycle Counting & Smart Audit Scheduling Work**\n"
             "Instead of counting every shelf blindly, the AI scores each shelf dynamically using:\n"
             "- **Discrepancy history** and currently open exceptions\n"
             "- **Total inventory value** on that shelf\n"
             "- **Days since the last physical audit**\n"
             "- **Upcoming pending WMS shipments** so high-risk shelves are audited *before* orders ship."),
            (("duplicate", "cloned"),
             "**How Duplicate Inventory Detection Works**\n"
             "The AI continuously cross-checks **RFID Inventory**, **Tag Registry**, **WMS Inventory**, **Assignment History**, and **simultaneous multi-shelf reads** (within 5 seconds) to catch SKU mismatches or cloned/reused EPCs."),
            (("wms", "order", "transfer"),
             "**How WMS Integration Works**\n"
             "The **WMS Portal** manages expected stock, inbound/outbound orders, and authorized transfers. When an item moves physically without a matching WMS transfer record, the reconciliation engine flags it as an **unauthorized movement** or **misplacement**."),
            (("hardware", "reader", "antenna", "gateway"),
             "**How RFID Hardware Monitoring Works**\n"
             "Fixed UHF RFID readers stream tag EPCs and RSSI values through configured antennas mapped to shelves. You can inspect reader heartbeats, antenna TX power, and live scan streams under **Inventory → Readers / Antennas** and **Live Monitoring**."),
        ]

        for keywords, explanation in topics:
            if any(k in q for k in keywords):
                return {
                    "question": q_raw,
                    "intent": "SOFTWARE_EXPLANATION",
                    "answer": explanation,
                    "items": [],
                    "suggested_followups": dynamic_followups,
                    "generated_at": now_iso,
                }
        return None

    @classmethod
    def answer_question(cls, db: Session, question: str) -> Dict[str, Any]:
        q_raw = (question or "").strip()
        q = q_raw.lower()
        now_iso = datetime.now(timezone.utc).isoformat()
        dynamic_followups = cls.get_dynamic_suggestions(db)

        if not q:
            return {
                "question": q_raw,
                "intent": "EMPTY",
                "answer": "Please ask me any question about your warehouse — such as misplaced items, shelf risks, audits, readers, alerts, WMS orders, or a specific EPC or SKU.",
                "items": [],
                "suggested_followups": dynamic_followups,
                "generated_at": now_iso,
            }

        # 1. Conversational greetings / thanks / capabilities
        conv = cls._handle_conversational(q, dynamic_followups, now_iso, q_raw)
        if conv:
            return conv

        # 2. Conceptual / "How does X work?" software questions (when no specific DB entity is named)
        entities = cls._match_db_entities(db, q_raw)
        has_entities = any(entities.values())
        if not has_entities:
            howto = cls._handle_how_to_or_concept(q, dynamic_followups, now_iso, q_raw)
            if howto:
                return howto

        is_yes_no = any(q.startswith(p) for p in ("is ", "are ", "do ", "does ", "have ", "has ", "any "))
        is_action = any(p in q for p in ("what should", "recommend", "priority", "next step", "fix", "resolve"))
        is_summary = any(p in q for p in ("summary", "overview", "health", "everything", "status of the system", "full status"))

        sections: List[str] = []
        items_out: List[Dict[str, Any]] = []
        intents_triggered: List[str] = []

        # --- A. Direct Entity Resolutions (100% dynamic from DB) ---
        if entities["epcs"]:
            intents_triggered.append("EPC_LOOKUP")
            lines = ["**Exact Item Status & Location**"]
            for inv in entities["epcs"][:5]:
                search_res = SearchIntelligenceEngine.search_item_locations(db, inv.epc, limit=1)
                cands = search_res["results"][0]["candidate_locations"] if search_res["results"] else []
                cand_str = ", ".join(f"**{c['shelf_code']}** ({c['confidence_pct']}%)" for c in cands) or "No candidate locations yet"
                exp = inv.expected_shelf.shelf_code if inv.expected_shelf else "Unassigned"
                obs = inv.observed_shelf.shelf_code if inv.observed_shelf else "Not recently observed"
                sku = inv.product.sku if inv.product else "N/A"
                pname = inv.product.name if inv.product else "Unknown Product"
                if inv.status == "IN_PLACE":
                    summary_sentence = f"**{inv.epc}** (*{pname}*) is **in its expected location** on **{exp}**."
                elif inv.status == "MISPLACED":
                    top_loc = cands[0]["shelf_code"] if cands else obs
                    summary_sentence = f"**{inv.epc}** (*{pname}*) is **misplaced** — expected on **{exp}**, but most likely at **{top_loc}**."
                else:
                    summary_sentence = f"**{inv.epc}** (*{pname}*) is currently marked **{inv.status.replace('_', ' ')}** (expected on **{exp}**)."
                lines.append(
                    f"- {summary_sentence}\n"
                    f"  - SKU: `{sku}` · Confidence: **{round((inv.confidence or 0)*100, 1)}%**\n"
                    f"  - Last observed: **{obs}** · Ranked locations: {cand_str}"
                )
                items_out.append({
                    "type": "epc",
                    "epc": inv.epc,
                    "sku": sku,
                    "product_name": pname,
                    "status": inv.status,
                    "expected_shelf": exp,
                    "observed_shelf": obs,
                    "candidate_locations": cands,
                })
            sections.append("\n".join(lines))

        if entities["products"] and not entities["epcs"]:
            intents_triggered.append("PRODUCT_LOOKUP")
            lines = ["**Product Inventory Breakdown**"]
            for prod in entities["products"][:5]:
                prod_items = db.query(Inventory).filter(Inventory.product_id == prod.id).all()
                status_counts = Counter(i.status for i in prod_items)
                status_str = ", ".join(f"{k}: **{v}**" for k, v in status_counts.items()) or "None"
                shelves_here = sorted({i.expected_shelf.shelf_code for i in prod_items if i.expected_shelf})
                stock_note = "below minimum stock — **reorder recommended**" if len(prod_items) <= prod.min_stock else "at a healthy stock level"
                lines.append(
                    f"- **{prod.name}** (`{prod.sku}`, *{prod.category}*): There are **{len(prod_items)}** tracked unit(s), which is {stock_note} (min: **{prod.min_stock}**).\n"
                    f"  - Statuses: {status_str}\n"
                    f"  - Shelves: **{', '.join(shelves_here) or 'None'}**"
                )
                items_out.append({
                    "type": "product",
                    "sku": prod.sku,
                    "name": prod.name,
                    "category": prod.category,
                    "tracked_count": len(prod_items),
                    "min_stock": prod.min_stock,
                    "shelves": shelves_here,
                    "status_breakdown": dict(status_counts),
                })
            sections.append("\n".join(lines))

        if entities["shelves"]:
            intents_triggered.append("SHELF_LOOKUP")
            risks_by_id = {r["shelf_id"]: r for r in DiscrepancyPredictionEngine.predict_shelf_discrepancy_risks(db)}
            sched_by_id = {s["shelf_id"]: s for s in SmartAuditScheduler.generate_schedule(db)}
            lines = ["**Shelf Analysis (Assigned Inventory & Risk)**"]
            for sh in entities["shelves"][:5]:
                sh_items = db.query(Inventory).filter(Inventory.expected_location_id == sh.id).all()
                st_counts = Counter(i.status for i in sh_items)
                st_str = ", ".join(f"{k}: **{v}**" for k, v in st_counts.items()) or "Empty"
                risk = risks_by_id.get(sh.id, {})
                sched = sched_by_id.get(sh.id, {})
                ants = [f"**{a.antenna_code}** ({'Active' if a.is_active else 'Inactive'})" for a in sh.antennas]
                sh_open_discs = db.query(Discrepancy).filter(
                    Discrepancy.expected_location_id == sh.id,
                    Discrepancy.status.in_(["NEW", "AI_ANALYZED", "PENDING_VERIFICATION"])
                ).count()
                lines.append(
                    f"- **{sh.shelf_code}** (*{sh.zone.name if sh.zone else 'Unassigned'}*) has **{len(sh_items)}** assigned item(s) vs **{sh.capacity}** capacity ({st_str}).\n"
                    f"  - Open discrepancies on this shelf: **{sh_open_discs}**\n"
                    f"  - Discrepancy risk: **{risk.get('risk_level', 'N/A')}** (**{risk.get('risk_score', 0)}/100**) — {', '.join(risk.get('signals', ['Stable'])[:2])}\n"
                    f"  - Recommended audit: **{str(sched.get('recommended_window', 'N/A')).replace('_', ' ')}**\n"
                    f"  - Antennas: {', '.join(ants) or 'None'}"
                )
                items_out.append({
                    "type": "shelf",
                    "shelf_code": sh.shelf_code,
                    "items_count": len(sh_items),
                    "status_breakdown": dict(st_counts),
                    "risk_level": risk.get("risk_level"),
                    "risk_score": risk.get("risk_score"),
                    "recommended_audit": sched.get("recommended_window"),
                })
            sections.append("\n".join(lines))

        if entities["zones"]:
            intents_triggered.append("ZONE_LOOKUP")
            lines = ["**Zone Breakdown**"]
            for z in entities["zones"][:5]:
                z_shelves = db.query(Shelf).filter(Shelf.zone_id == z.id).all()
                z_shelf_ids = [s.id for s in z_shelves]
                z_items = db.query(Inventory).filter(Inventory.expected_location_id.in_(z_shelf_ids)).count() if z_shelf_ids else 0
                lines.append(
                    f"- **{z.name}** (`{z.code}`) contains **{len(z_shelves)}** shelf/shelves ({', '.join(s.shelf_code for s in z_shelves) or 'None'}) with **{z_items}** tracked item(s)."
                )
            sections.append("\n".join(lines))

        if entities["readers"]:
            intents_triggered.append("READER_LOOKUP")
            lines = ["**RFID Reader Details**"]
            for rd in entities["readers"][:5]:
                ants = [f"`{a.antenna_code}` → **{a.shelf.shelf_code if a.shelf else 'Unassigned'}**" for a in rd.antennas]
                lines.append(
                    f"- **{rd.reader_code}** (*{rd.model}*, `{rd.ip_address}:{rd.port}`) is currently **{rd.status}**.\n"
                    f"  - Last heartbeat: {rd.last_heartbeat.strftime('%Y-%m-%d %H:%M UTC') if rd.last_heartbeat else 'Never'}\n"
                    f"  - Antennas: {', '.join(ants) or 'None'}"
                )
            sections.append("\n".join(lines))

        if entities["antennas"]:
            intents_triggered.append("ANTENNA_LOOKUP")
            lines = ["**Antenna Details**"]
            for ant in entities["antennas"][:5]:
                ev_cnt = db.query(RFIDEvent).filter(RFIDEvent.antenna_id == ant.id).count()
                lines.append(
                    f"- **{ant.antenna_code}** (Port {ant.port_number}, Reader `{ant.reader.reader_code if ant.reader else 'N/A'}`) is **{'Active' if ant.is_active else 'Inactive'}** on **{ant.shelf.shelf_code if ant.shelf else 'Unassigned'}**.\n"
                    f"  - TX Power: **{ant.tx_power_dbm} dBm** · Recorded events: **{ev_cnt}**"
                )
            sections.append("\n".join(lines))

        if entities["orders"]:
            intents_triggered.append("WMS_ORDER_LOOKUP")
            lines = ["**WMS Order Details**"]
            for ord_obj in entities["orders"][:5]:
                lines_str = ", ".join(f"`{l.sku}` (req **{l.requested_quantity}**, ful **{l.fulfilled_quantity}**)" for l in ord_obj.lines)
                lines.append(
                    f"- **Order {ord_obj.order_number}** ({ord_obj.order_type}) is **{ord_obj.status}** for *{ord_obj.customer_or_vendor or 'N/A'}*.\n"
                    f"  - Items: {lines_str or 'None'}"
                )
            sections.append("\n".join(lines))

        # --- B. Domain-Wide Intent Recognition ---
        if any(k in q for k in ("misplaced", "wrong shelf", "relocat", "where is")) and not entities["epcs"]:
            intents_triggered.append("MISPLACED_ITEMS")
            misplaced = db.query(Inventory).filter(Inventory.status == "MISPLACED").all()
            open_discs = {
                d.epc: d for d in db.query(Discrepancy).filter(Discrepancy.discrepancy_type == "MISPLACED").all()
            }
            if misplaced:
                prefix = f"Yes — there are **{len(misplaced)}** misplaced product(s) right now:" if is_yes_no else f"There are currently **{len(misplaced)}** suspected misplaced product(s):"
                lines = [f"**Suspected Misplaced Products ({len(misplaced)})**\n{prefix}"]
                for inv in misplaced[:10]:
                    exp = inv.expected_shelf.shelf_code if inv.expected_shelf else "UNKNOWN"
                    obs = inv.observed_shelf.shelf_code if inv.observed_shelf else None
                    d = open_discs.get(inv.epc)
                    rc = d.root_cause if (d and d.root_cause) else root_cause_model.explain_discrepancy(
                        epc=inv.epc, discrepancy_type="MISPLACED", expected_shelf=exp, observed_shelf=obs
                    ).get("predicted_cause")
                    sr = SearchIntelligenceEngine.search_item_locations(db, inv.epc, limit=1)
                    cands = sr["results"][0]["candidate_locations"] if sr["results"] else []
                    top_c = f"**{cands[0]['shelf_code']}** ({cands[0]['confidence_pct']}% confidence)" if cands else f"**{obs or 'Unknown'}**"
                    lines.append(
                        f"- **{inv.epc}** (`{inv.product.sku if inv.product else 'N/A'}`) — Expected on **{exp}**, most likely at {top_c}. *Likely cause: {str(rc).replace('_', ' ').title()}.*"
                    )
                    items_out.append({"type": "misplaced", "epc": inv.epc, "expected_shelf": exp, "observed_shelf": obs, "candidate_locations": cands, "reason": rc})
                sections.append("\n".join(lines))
            else:
                ans = "No — **0 products** are currently suspected to be misplaced. Everything tracked is in its expected location." if is_yes_no else "**Misplaced Products**\nThere are **0 misplaced products** right now."
                sections.append(ans)

        if any(k in q for k in ("missing", "unread", "reliability", "not detected", "lost", "absent")):
            intents_triggered.append("UNREAD_OR_MISSING")
            suspects = db.query(Inventory).filter(
                Inventory.status.in_(["LIKELY_MISSING", "POSSIBLE_UNREAD", "AMBIGUOUS"])
            ).all()
            if suspects:
                lines = [f"**Read-Reliability & Missing Items ({len(suspects)})**\n**{len(suspects)}** item(s) are not being read cleanly:"]
                for i in suspects[:10]:
                    exp = i.expected_shelf.shelf_code if i.expected_shelf else "UNKNOWN"
                    advice = "likely just unread due to RF shadowing/reader gap — check shelf physically." if i.status == "POSSIBLE_UNREAD" else "may be missing or moved — verify on shelf."
                    lines.append(
                        f"- **{i.epc}** (`{i.product.sku if i.product else 'N/A'}`) — **{i.status.replace('_', ' ')}** at **{exp}** (**{round((i.confidence or 0)*100, 1)}%** confidence): *{advice}*"
                    )
                    items_out.append({"type": "unread_missing", "epc": i.epc, "status": i.status, "expected_shelf": exp})
                sections.append("\n".join(lines))
            else:
                sections.append("**Read-Reliability Check**\nAll tracked RFID items are being read normally — **0** items are missing or unread.")

        if any(k in q for k in ("discrepanc", "exception", "verif", "root cause", "fault")) and not is_summary and not entities["shelves"]:
            intents_triggered.append("DISCREPANCIES")
            open_discs = db.query(Discrepancy).filter(
                Discrepancy.status.in_(["NEW", "AI_ANALYZED", "PENDING_VERIFICATION"])
            ).order_by(Discrepancy.created_at.desc()).all()
            if open_discs:
                shown = open_discs[:10]
                trunc_note = f" (showing first {len(shown)} of {len(open_discs)})" if len(open_discs) > len(shown) else ""
                lines = [f"**Open Discrepancies ({len(open_discs)})**{trunc_note}\nThere are **{len(open_discs)}** open discrepancy(ies) awaiting verification:"]
                for d in shown:
                    exp = d.expected_shelf.shelf_code if d.expected_shelf else "UNKNOWN"
                    obs = d.observed_shelf.shelf_code if d.observed_shelf else "None"
                    cause_txt = str(d.root_cause or "Pending Analysis").replace("_", " ").title()
                    lines.append(
                        f"- **{d.epc}** — **{d.discrepancy_type.replace('_', ' ')}** (Expected: **{exp}**, Observed: **{obs}**). *Root cause: {cause_txt}.*"
                    )
                sections.append("\n".join(lines))
            else:
                sections.append("**Open Discrepancies**\nEverything is reconciled — there are **0 open discrepancies** right now.")

        if any(k in q for k in ("audit", "cycle count", "schedule", "inspect", "count first")) or (is_action and not sections):
            intents_triggered.append("AUDIT_SCHEDULE")
            sched = SmartAuditScheduler.generate_schedule(db)
            active_lists = db.query(CountList).filter(CountList.status.in_(["draft", "assigned", "in_progress"])).count()
            lines = [f"**Recommended Audit Priority**\nBased on discrepancy risk, time since last audit, and pending orders ({active_lists} active count list(s)):"]
            for idx, s in enumerate(sched[:6], start=1):
                win = s["recommended_window"].replace("_", " ")
                lines.append(
                    f"- **Priority {idx}: {s['shelf_code']}** — Audit **{win}** (Urgency **{s['urgency_score']}/100**, ~{s['estimated_minutes']} min)\n"
                    f"  - Reason: {', '.join(s['reasons'][:2])}"
                )
            sections.append("\n".join(lines))

        if any(k in q for k in ("risk", "predict", "develop", "high-risk", "high risk")) and not entities["shelves"]:
            intents_triggered.append("DISCREPANCY_RISK")
            risks = DiscrepancyPredictionEngine.predict_shelf_discrepancy_risks(db)
            high_cnt = sum(1 for r in risks if r["risk_level"] == "HIGH")
            lines = [f"**Shelf Discrepancy Risk Forecast**\nOut of **{len(risks)}** shelves, **{high_cnt}** currently have **HIGH** discrepancy risk:"]
            for r in risks[:6]:
                lines.append(
                    f"- **{r['shelf_code']}** (*{r['zone_name']}*) — **{r['risk_level']}** (**{r['risk_score']}/100**): {', '.join(r['signals'][:2])}"
                )
            sections.append("\n".join(lines))

        if any(k in q for k in ("duplicate", "conflict", "cloned", "same epc")):
            intents_triggered.append("DUPLICATE_DETECTION")
            dup = DuplicateDetectionEngine.detect_duplicates(db)
            if dup["conflicts"]:
                lines = [f"**Duplicate EPC Conflicts ({dup['conflicts_detected']})**\nYes — I found **{dup['conflicts_detected']}** conflict(s) that should be verified:"]
                for c in dup["conflicts"][:8]:
                    lines.append(
                        f"- **{c['epc']}** (**{c['conflict_type'].replace('_', ' ')}**) — {c['reason']} *Next step: {c['recommended_action']}*"
                    )
                sections.append("\n".join(lines))
            else:
                sections.append(f"**Duplicate Inventory Detection**\nNo duplicate EPC mappings or tag conflicts were found across **{dup['total_epcs_scanned']}** scanned EPCs.")

        if any(k in q for k in ("movement", "move", "pattern", "abnormal", "unusual", "transfer")):
            intents_triggered.append("MOVEMENT_PATTERNS")
            mp = MovementPatternEngine.analyze_patterns(db)
            lines = [
                f"**Movement Pattern Analysis**\nFrom **{mp['total_movements_analyzed']}** historical movement(s), I detected **{len(mp['abnormal_movements'])}** unusual move(s) and **{len(mp['learned_patterns'])}** recurring route(s):"
            ]
            for m in mp["abnormal_movements"][:5]:
                lines.append(
                    f"- **Unusual Move**: **{m['epc']}** went from **{m['from_shelf']}** → **{m['to_shelf']}** (*{', '.join(m['reasons'])}*)"
                )
            for p in mp["learned_patterns"][:3]:
                lines.append(
                    f"- **Normal Route**: `{p['sku']}` usually moves **{p['from_shelf']}** → **{p['to_shelf']}** during **{p['typical_time_window']}** ({p['occurrences']}x)"
                )
            sections.append("\n".join(lines))

        if any(k in q for k in ("product", "sku", "stock", "low stock", "reorder", "forecast", "demand", "catalog")) and not entities["products"]:
            intents_triggered.append("PRODUCT_STOCK_FORECAST")
            products = db.query(Product).all()
            if products:
                lines = [f"**Product Stock & Demand Forecast ({len(products)} SKUs)**"]
                for p in products[:10]:
                    stock = db.query(Inventory).filter(Inventory.product_id == p.id).count()
                    fc = demand_engine.forecast_product_demand(sku=p.sku, name=p.name, current_stock=stock, min_stock=p.min_stock)
                    reorder_txt = "**Reorder Recommended**" if fc["reorder_recommended"] else "Healthy"
                    lines.append(
                        f"- **{p.name}** (`{p.sku}`): **{stock}** in stock (min **{p.min_stock}**) — Stockout Risk: **{fc['stockout_risk']}** · {reorder_txt}"
                    )
                sections.append("\n".join(lines))
            else:
                sections.append("**Products**\nNo products are registered in the catalog yet.")

        if any(k in q for k in ("reader", "antenna", "hardware", "offline", "online", "rssi", "signal", "calibration")) and not entities["readers"] and not entities["antennas"]:
            intents_triggered.append("HARDWARE_HEALTH")
            readers = db.query(Reader).all()
            antennas = db.query(Antenna).all()
            online_r = sum(1 for r in readers if r.status == "ONLINE")
            offline_r = [r for r in readers if r.status != "ONLINE"]
            active_a = sum(1 for a in antennas if a.is_active)
            lead = (
                f"All **{len(readers)}** RFID reader(s) are **ONLINE**"
                if not offline_r
                else f"**{len(offline_r)}** of **{len(readers)}** reader(s) are currently **not online**"
            )
            lines = [f"**RFID Hardware Health**\n{lead}, with **{active_a} of {len(antennas)}** antennas active:"]
            for r in readers:
                lines.append(f"- **{r.reader_code}** (`{r.ip_address}:{r.port}`) — **{r.status}**")
            sections.append("\n".join(lines))

        if any(k in q for k in ("alert", "warning", "critical", "notification")):
            intents_triggered.append("ALERTS")
            alerts = db.query(Alert).filter(Alert.status == "active").order_by(Alert.created_at.desc()).all()
            if alerts:
                lines = [f"**Active System Alerts ({len(alerts)})**\nThese alerts currently need attention:"]
                for al in alerts[:8]:
                    lines.append(f"- **[{al.severity.upper()}] {al.title}** (*{al.source}*): {al.description}")
                sections.append("\n".join(lines))
            else:
                sections.append("**System Alerts**\nAll clear — there are **0 active alerts** right now.")

        if any(k in q for k in ("wms", "order", "shipment", "inbound", "outbound", "transaction")) and not entities["orders"]:
            intents_triggered.append("WMS_OPERATIONS")
            orders = db.query(WMSOrder).order_by(WMSOrder.created_at.desc()).all()
            wms_inv_cnt = db.query(WMSInventory).count()
            tx_cnt = db.query(WMSTransaction).count()
            pending = [o for o in orders if o.status in ("PENDING", "PROCESSING")]
            lines = [f"**WMS Operations**\nThere are **{len(pending)}** pending/processing order(s) out of **{len(orders)}** total (**{wms_inv_cnt}** WMS stock records, **{tx_cnt}** transactions):"]
            for o in pending[:6]:
                lines.append(f"- **Order {o.order_number}** ({o.order_type}, **{o.status}**) — {o.customer_or_vendor or 'N/A'}")
            sections.append("\n".join(lines))

        if any(k in q for k in ("model", "accuracy", "ai ", "version", "precision", "recall", "f1", "training")):
            intents_triggered.append("AI_MODELS")
            models = db.query(AIModel).all()
            if models:
                lines = [f"**AI Model Registry ({len(models)} Models)**"]
                for m in models:
                    lines.append(f"- **{m.model_name}** (`{m.model_type}`, v{m.version}) — **{m.status}**")
                sections.append("\n".join(lines))
            else:
                sections.append("**AI Models**\nAll AI inference engines are running in live mode.")

        if any(k in q for k in ("event", "scan", "stream", "recent", "last seen")):
            intents_triggered.append("RECENT_EVENTS")
            events = db.query(RFIDEvent).order_by(RFIDEvent.observed_at.desc()).limit(8).all()
            total_ev = db.query(RFIDEvent).count()
            if events:
                lines = [f"**Recent RFID Events** (showing latest {len(events)} of **{total_ev}** total)"]
                for ev in events:
                    sh_code = ev.antenna.shelf.shelf_code if (ev.antenna and ev.antenna.shelf) else "Unknown"
                    lines.append(f"- **{ev.epc}** read at **{sh_code}** (RSSI **{ev.rssi_dbm} dBm**, *{ev.source}*)")
                sections.append("\n".join(lines))
            else:
                sections.append("**RFID Events**\nNo RFID scan events have been recorded yet.")

        if any(k in q for k in ("zone", "shelf", "shelves", "location", "capacity", "layout")) and not is_summary and not entities["shelves"] and not entities["zones"]:
            intents_triggered.append("LOCATIONS_OVERVIEW")
            warehouses = db.query(Warehouse).all()
            zones = db.query(Zone).all()
            shelves = db.query(Shelf).all()
            lines = [f"**Warehouse Layout**\nYou have **{len(warehouses)}** warehouse(s), **{len(zones)}** zone(s), and **{len(shelves)}** shelf/shelves:"]
            for s in shelves[:12]:
                cnt = db.query(Inventory).filter(Inventory.expected_location_id == s.id).count()
                lines.append(f"- **{s.shelf_code}** (*{s.zone.name if s.zone else 'Unassigned'}*) — **{cnt}/{s.capacity}** items")
            sections.append("\n".join(lines))

        # --- C. Summary or Polite Clarification / Search Fallback ---
        if is_summary:
            intents_triggered.append("SYSTEM_OVERVIEW")
            total_items = db.query(Inventory).count()
            status_map = dict(Counter(i.status for i in db.query(Inventory).all()))
            status_str = ", ".join(f"{k}: **{v}**" for k, v in status_map.items()) or "None"
            shelves_cnt = db.query(Shelf).count()
            products_cnt = db.query(Product).count()
            readers_all = db.query(Reader).all()
            online_r = sum(1 for r in readers_all if r.status == "ONLINE")
            open_disc = db.query(Discrepancy).filter(
                Discrepancy.status.in_(["NEW", "AI_ANALYZED", "PENDING_VERIFICATION"])
            ).count()
            active_alerts = db.query(Alert).filter(Alert.status == "active").count()
            pending_wms = db.query(WMSOrder).filter(WMSOrder.status.in_(["PENDING", "PROCESSING"])).count()
            total_events = db.query(RFIDEvent).count()

            health_note = (
                "Your warehouse looks **healthy** overall."
                if (open_disc == 0 and active_alerts == 0 and online_r == len(readers_all))
                else f"Attention needed: you have **{open_disc}** open discrepancy(ies) and **{active_alerts}** active alert(s)."
            )

            sections.append(
                f"**Live Warehouse Health Summary**\n"
                f"{health_note}\n"
                f"- **Inventory**: **{total_items}** tracked EPC(s) across **{shelves_cnt}** shelves & **{products_cnt}** SKU(s) ({status_str})\n"
                f"- **Exceptions & Alerts**: **{open_disc}** open discrepancy(ies) · **{active_alerts}** active alert(s)\n"
                f"- **RFID Hardware**: **{online_r}/{len(readers_all)}** readers **ONLINE** · **{total_events}** recorded scan event(s)\n"
                f"- **WMS Orders**: **{pending_wms}** pending or processing order(s)"
            )
        elif not sections:
            # Try SearchIntelligenceEngine on any non-stopword tokens in the question
            stopwords = {"what", "which", "where", "when", "who", "how", "is", "are", "the", "a", "an", "in", "on", "of", "for", "to", "me", "show", "tell", "give", "all", "any", "this", "software", "system", "about", "status", "check", "currently", "many", "please", "can", "you"}
            keywords = [t for t in cls._tokenize(q_raw) if t not in stopwords and len(t) >= 3]
            matched_via_search = []
            for kw in keywords[:3]:
                sr = SearchIntelligenceEngine.search_item_locations(db, kw, limit=5)
                if sr["results"]:
                    matched_via_search.extend(sr["results"])

            if matched_via_search:
                intents_triggered.append("DYNAMIC_SEARCH_MATCH")
                seen_epcs = set()
                lines = ["**Matching Inventory Items**"]
                for it in matched_via_search:
                    if it["epc"] in seen_epcs:
                        continue
                    seen_epcs.add(it["epc"])
                    cands = ", ".join(f"**{c['shelf_code']}** ({c['confidence_pct']}%)" for c in it["candidate_locations"])
                    lines.append(
                        f"- **{it['epc']}** (*{it['product_name'] or it['sku']}*) — **{it['status']}** · Expected: **{it['expected_shelf']}** · Likely: {cands}"
                    )
                    items_out.append(it)
                sections.append("\n".join(lines))
            else:
                intents_triggered.append("CLARIFICATION")
                sections.append(
                    "I'm not sure what specific item or metric you're asking about — could you share a little more detail?\n\n"
                    "You can ask me things like:\n"
                    "- *\"Which products are currently suspected to be misplaced?\"*\n"
                    "- *\"How does read-reliability prediction work?\"*\n"
                    "- *\"What is the status of SHELF A?\"*\n"
                    "- *\"Give me a full warehouse summary\"*"
                )

        return {
            "question": q_raw,
            "intent": "+".join(dict.fromkeys(intents_triggered)),
            "answer": "\n\n".join(sections),
            "items": items_out,
            "suggested_followups": dynamic_followups,
            "generated_at": now_iso,
        }
