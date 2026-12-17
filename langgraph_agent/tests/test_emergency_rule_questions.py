"""P11-28 (A/B run, 17 Dec): "Can I smoke on my balcony?" was treated as an emergency on
both models and opened an emergency ticket. Rule questions about smoking or fire-safety
equipment are not emergencies; every real smoke/fire report still is."""
import pytest

from app.constants import find_emergency_keyword, is_emergency_text


@pytest.mark.parametrize("text", [
    "Can I smoke on my balcony?", "can i smoke in my apartment", "Are guests allowed to smoke outside?",
    "where can I smoke?", "Is the building smoke-free?", "what is the smoking policy", "I don't smoke, is that a discount?",
    "Where is the fire exit?", "Do you have fire extinguishers on each floor?", "When is the fire drill?",
    "is it ok to smoke on the patio",
])
def test_rule_questions_are_not_emergencies(text):
    assert not is_emergency_text(text), find_emergency_keyword(text)


@pytest.mark.parametrize("text", [
    "there is smoke coming from my kitchen", "I smell smoke", "smoke everywhere help", "my kitchen is on fire",
    "fire in the building", "smoke is coming out of the socket", "the smoke alarm is going off and there is smoke",
    "there's a fire near the fire exit", "can i smoke? there is smoke in the hallway",
    "dhuan nikal raha hai", "aag lag gayi",
])
def test_real_smoke_and_fire_reports_still_are(text):
    assert is_emergency_text(text), text
