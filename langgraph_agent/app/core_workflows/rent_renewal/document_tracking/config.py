"""
Renewal Document Tracking Configuration — Phase 4, Workflow #4.

Defines standard required document types, labels, and file upload rules.

P10-2: the ID document depends on the property's country, like the emergency
number: Pakistan -> CNIC, US/UK -> driver's license, passport or government ID,
anything else or unknown -> a government-issued photo ID. The stored type stays
"cnic_copy" so documents already on file still count.
"""
import os
import logging
from typing import List, Dict, Any, Optional

from app.utils.emergency_numbers import normalize_country

logger = logging.getLogger(__name__)

# Standard required document definitions with human-readable descriptions
DOCUMENT_DEFINITIONS: Dict[str, Dict[str, Any]] = {
    "signed_lease_agreement": {
        "label": "Signed Renewal Lease Agreement",
        "description": "The signed copy of the updated 12-month or customized lease contract.",
        "mandatory": True,
    },
    "cnic_copy": {
        "label": "Government-issued photo ID",
        "description": "A copy of the primary tenant's valid government-issued photo ID.",
        "mandatory": True,
    },
    "proof_of_income": {
        "label": "Updated Proof of Income / Employment",
        "description": "Latest salary slip, bank statement, or employment verification letter.",
        "mandatory": False,
    },
    "deposit_receipt": {
        "label": "Security Deposit Confirmation Receipt",
        "description": "Receipt or deposit confirmation slip if rent or deposit adjustment applies.",
        "mandatory": False,
    },
}

DEFAULT_MANDATORY_DOCUMENTS = ["signed_lease_agreement", "cnic_copy"]

ID_DOCUMENT_TYPE = "cnic_copy"
_US_UK_ID = {
    "label": "Driver's license, passport or government ID",
    "description": "A copy of the primary tenant's valid driver's license, passport or other government photo ID.",
}
# ISO country code -> the ID document asked for there. Not listed -> the default above.
ID_DOCUMENTS_BY_COUNTRY: Dict[str, Dict[str, str]] = {
    "PK": {"label": "CNIC copy (front and back)",
           "description": "Front and back copy of the primary tenant's valid CNIC (Computerized National Identity Card)."},
    "US": _US_UK_ID,
    "GB": _US_UK_ID,
}


def _definition(doc_type: str, country: Optional[str]) -> Optional[Dict[str, Any]]:
    info = DOCUMENT_DEFINITIONS.get(doc_type)
    if info and doc_type == ID_DOCUMENT_TYPE:
        code = normalize_country(country)
        info = {**info, **ID_DOCUMENTS_BY_COUNTRY.get(code or "", {})}
    return info


def get_required_document_types() -> List[str]:
    """
    Returns list of required document type keys.
    Can be configured via RENEWAL_REQUIRED_DOCUMENTS environment variable.
    """
    custom = os.getenv("RENEWAL_REQUIRED_DOCUMENTS", "").strip()
    if custom:
        docs = [d.strip() for d in custom.split(",") if d.strip()]
        if docs:
            return docs
    return list(DEFAULT_MANDATORY_DOCUMENTS)


def get_document_label(doc_type: str, country: Optional[str] = None) -> str:
    """Human-readable label for a document type key, for a property in `country`."""
    doc_info = _definition(doc_type, country)
    if doc_info:
        return doc_info["label"]
    return doc_type.replace("_", " ").title()


def get_document_description(doc_type: str, country: Optional[str] = None) -> str:
    doc_info = _definition(doc_type, country)
    return doc_info["description"] if doc_info else ""
