"""
Document Verification Node — Phase 4, Workflow #4.

Handles document verification state updates (e.g. following property manager review of submitted files).
"""
import logging
from typing import Dict, Any, List

from app.core_workflows.rent_renewal.state import RentRenewalState

logger = logging.getLogger(__name__)


def document_verification_node(state: RentRenewalState) -> Dict[str, Any]:
    """
    NODE: document_verification_node
    Every required document is on file (document_check_node read the database).
    The bot does not verify documents: a person does (renewal_documents.status
    VERIFIED, set from the dashboard in Phase 8). Until then they are under review.
    """
    logs = state.get("logs", [])
    doc_status = state.get("document_status", "PENDING")
    complete = doc_status == "COMPLETE"
    logs.append(f"[document_verification_node] documents on file, status={doc_status}")
    return {
        "renewal_status": "DOCUMENTS_COMPLETE" if complete else "DOCUMENTS_UNDER_REVIEW",
        "final_response": ("Our records show your renewal documents have been checked by our team. "
                           "We'll be in touch about signing.") if complete else
                          ("Our records show your renewal documents on file. Our team is checking them "
                           "and will confirm."),
        "logs": logs,
    }
