"""P10-2: the renewal checklist asks for the ID document of the property's country
(like the emergency number): PK -> CNIC; US/UK -> driver's license, passport or
government ID; anything else or unknown -> a government-issued photo ID."""
import pytest

from app import renewal_decisions as rd
from app.core_workflows.rent_renewal.document_tracking.checker import format_missing_documents_request
from app.core_workflows.rent_renewal.document_tracking.config import get_document_description, get_document_label
from app.core_workflows.rent_renewal.lease_context import lease_state
from app.core_workflows.rent_renewal.nodes.document_request_node import document_request_node

US_UK = "Driver's license, passport or government ID"
DEFAULT = "Government-issued photo ID"


@pytest.mark.parametrize("country,label", [
    ("PK", "CNIC copy (front and back)"), ("pakistan", "CNIC copy (front and back)"),
    ("US", US_UK), ("USA", US_UK), ("United States", US_UK),
    ("GB", US_UK), ("UK", US_UK), ("United Kingdom", US_UK), ("england", US_UK),
    ("AE", DEFAULT), ("FR", DEFAULT), ("Narnia", DEFAULT), ("", DEFAULT), (None, DEFAULT),
])
def test_id_label_per_country(country, label):
    assert get_document_label("cnic_copy", country) == label


def test_only_pakistan_mentions_cnic():
    for c in ("US", "GB", "AE", None):
        assert "CNIC" not in get_document_label("cnic_copy", c) + get_document_description("cnic_copy", c)
    assert "CNIC" in get_document_description("cnic_copy", "PK")


def test_other_documents_do_not_change_with_country():
    for c in ("PK", "US", None):
        assert get_document_label("signed_lease_agreement", c) == "Signed Renewal Lease Agreement"


def test_missing_documents_message_uses_the_country():
    msg = lambda c: format_missing_documents_request("Ann", "1 Main St", ["signed_lease_agreement", "cnic_copy"],  # noqa: E731
                                                     country=c)
    assert US_UK in msg("US") and "CNIC" not in msg("US")
    assert "CNIC copy" in msg("PK")
    assert DEFAULT in msg(None)


def test_request_node_reads_the_property_country():
    state = {"tenant_name": "Ann", "property_address": "1 Main St", "missing_documents": ["cnic_copy"], "logs": []}
    assert US_UK in document_request_node({**state, "property_country": "US"})["document_request_message"]


def test_lease_context_carries_the_country():
    row = {"lease_id": "L-1", "lease_end_date": None, "property_address": "1 Main St", "property_country": "GB"}
    assert lease_state(row)["property_country"] == "GB"


@pytest.mark.parametrize("country,expected,absent", [
    ("US", US_UK, "CNIC"), ("GB", US_UK, "CNIC"), ("PK", "CNIC copy", US_UK), (None, DEFAULT, "CNIC"),
])
def test_manager_approval_message_uses_the_country(country, expected, absent):
    req = {"tenant_name": "Ann Lee", "property_address": "1 Main St", "lease_end_date": "2027-01-31",
           "property_country": country}
    text = rd.tenant_text("approve", req, None)
    assert expected in text and absent not in text
