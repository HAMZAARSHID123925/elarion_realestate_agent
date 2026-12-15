"""P7-2: replies are rewritten for speech: no markdown, short lists, natural money,
dates, ticket ids and phone numbers, voice-appropriate phrasing."""
from app.voice.speech import sentences, to_speech


def test_markdown_and_source_become_plain_speech():
    s = to_speech("The pet deposit is **$400** per pet. (Source: SAMPLE Pet Policy, 2. Pet fees)")
    assert s == "The pet deposit is 400 dollars per pet. That's from our pet policy."


def test_long_lists_are_shortened():
    s = to_speech("Here's what I found:\n- one\n- two\n- three\n- four")
    assert s == "Here's what I found. One. Two. Three. And 1 more."


def test_money_in_codes_and_symbols():
    assert to_speech("You owe PKR 42,000.") == "You owe 42,000 rupees."
    assert to_speech("You owe $1,950, of which $1,950 is overdue.") == \
        "You owe 1,950 dollars, of which 1,950 dollars is overdue."
    assert to_speech("Rent is $3,150/month.") == "Rent is 3,150 dollars a month."


def test_dates_ticket_ids_and_phones():
    assert to_speech("Due on 2027-01-01.") == "Due on 1 January 2027."
    assert to_speech("It matches your open ticket #TKT-0aa03f0f.") == \
        "It matches your open ticket number ending in 3 F 0 F."
    assert to_speech("Call (512) 555-0199.") == "Call 5 1 2, 5 5 5, 0 1 9 9."


def test_chat_phrasing_is_fixed_for_a_call():
    s = to_speech("I've passed your question to our team, and someone will reply to you here.")
    assert s.endswith("someone will get back to you.")


def test_plain_text_is_unchanged_and_errors_never_raise():
    text = "This sounds like an emergency. If anyone is in danger, call 911."
    assert to_speech(text) == text
    assert to_speech("") == ""
    assert to_speech(None) is None


def test_sentences_split_for_streaming():
    assert sentences("Hello there. Your rent is due. Thanks!") == ["Hello there.", "Your rent is due.", "Thanks!"]
    assert sentences("It costs 1,950 dollars. OK.") == ["It costs 1,950 dollars.", "OK."]


def test_abbreviations_do_not_split_sentences():
    text = "Please give your unit number (e.g. Unit 204), and the request. Thanks."
    assert sentences(text) == ["Please give your unit number (e.g. Unit 204), and the request.", "Thanks."]
