"""
Shared clients for the FAQ subgraph's nodes: LLM, Gemini embeddings, Pinecone index.

All credentials are read from environment variables only -- nothing hardcoded.
Required env vars (add real values to langgraph_agent/.env):
    GOOGLE_API_KEY          -- Gemini embeddings (same provider used in Cubot)
    PINECONE_API_KEY        -- Pinecone vector DB
    PINECONE_INDEX_NAME     -- defaults to "elarion-faq" if not set
    PINECONE_NAMESPACE      -- defaults to "policy-docs" if not set

If these are missing, the FAQ knowledge path will raise a clear RuntimeError
at call time (not at import time), so the rest of the app / other departments
are unaffected until you actually hit the KNOWLEDGE or MIXED path.
"""
import os
import logging
from typing import Literal

from pydantic import BaseModel
from langchain_groq import ChatGroq
from app.utils.llm_cache import cached_llm

logger = logging.getLogger(__name__)

CONFIDENCE_THRESHOLD = 0.58  # P6-4: drops clearly unrelated text; rag_generate_node decides coverage
FAQ_MAX_TOKENS = 1500
TOP_K = 6                     # design doc section 4 -- retriever top-k (4-6)

PINECONE_INDEX_NAME = os.getenv("PINECONE_INDEX_NAME", "elarion-faq")
PINECONE_NAMESPACE = os.getenv("PINECONE_NAMESPACE", "policy-docs")
# text-embedding-004 is deprecated -- gemini-embedding-001 is the current model.
# It defaults to 3072 dimensions; we request 768 explicitly (one of Google's
# three supported sizes) to keep the Pinecone index small and fast. This must
# stay in sync with EMBEDDING_DIMENSION in ingestion/config.py.
GEMINI_EMBEDDING_MODEL = "models/gemini-embedding-001"
GEMINI_EMBEDDING_DIMENSION = 768


def get_llm():
    """Same convention as maintenance/nodes/common.py -- Groq, temperature 0."""
    model_name = os.getenv("GROQ_MODEL", "openai/gpt-oss-120b")
    # P6-12: the reasoning model spends part of max_tokens thinking; at 400 a longer
    # answer was cut off mid-sentence, its tool-call JSON broke and the tenant got
    # the "can't look that up" reply. Answers stay short through the prompt.
    return cached_llm(ChatGroq, model=model_name, temperature=0, max_tokens=FAQ_MAX_TOKENS)


# Reuse the same rate limiter as the rest of the orchestrator, so FAQ's Groq
# calls share the concurrency cap instead of adding a second uncoordinated queue.
try:
    from app.orchestrator.rate_limiter import groq_queue
    HAS_GROQ_QUEUE = True
except ImportError:
    HAS_GROQ_QUEUE = False
    groq_queue = None


RETRY_NOTE = ("Reply only by calling the {name} tool, filling every required field with exactly the allowed "
              "values. Required fields: {fields}.")


def _failed_generation(err: Exception):
    """The JSON arguments Groq rejected (tool_use_failed), if the error carries them."""
    import json
    import re
    text = str(err)
    if "tool_use_failed" not in text:
        return None
    m = re.search(r"'failed_generation': '(.*)'\}\}\s*$", text, re.S) or re.search(r'"failed_generation": "(.*)"\}\}', text, re.S)
    raw = m.group(1) if m else ""
    raw = raw.encode().decode("unicode_escape") if "\\n" in raw else raw
    try:
        data = json.loads(raw)
    except (ValueError, TypeError):
        return None
    return data.get("arguments", data) if isinstance(data, dict) else None


def repair_arguments(args: dict, schema: type[BaseModel]):
    """P6-10: the model sometimes puts a valid value under the wrong key
    ({"full": "none"} for coverage="none"). A missing required Literal field is
    filled only from a value that is exactly one of its allowed options; anything
    else is not guessed and returns None."""
    from typing import get_args, get_origin
    fixed = dict(args)
    for name, field in schema.model_fields.items():
        if name in fixed or not field.is_required():
            continue
        if get_origin(field.annotation) is not Literal:
            return None
        allowed = set(get_args(field.annotation))
        found = [k for k, v in fixed.items() if k not in schema.model_fields and v in allowed]
        if len(found) != 1:
            return None
        fixed[name] = fixed.pop(found[0])
    try:
        return schema.model_validate({k: v for k, v in fixed.items() if k in schema.model_fields})
    except Exception:
        return None


async def structured_call(prompt_messages, schema: type[BaseModel]):
    """
    Single shared helper: run a structured-output LLM call through the
    rate limiter if available, otherwise directly. Every node that needs
    structured output (classify_intent, groundedness check, slot extraction)
    goes through this one function.

    P6-10: a malformed tool call (tool_use_failed) is repaired when the only
    problem is a misnamed field, otherwise asked once more with a reminder; a
    second failure is raised (run_faq then hands off honestly).
    """
    llm = get_llm().with_structured_output(schema)

    async def _call(messages):
        if HAS_GROQ_QUEUE and groq_queue is not None:
            return await groq_queue.call(lambda: llm.ainvoke(messages))
        return await llm.ainvoke(messages)

    try:
        return await _call(prompt_messages)
    except Exception as e:
        args = _failed_generation(e)
        if args is None and "tool_use_failed" not in str(e):
            raise
        repaired = repair_arguments(args, schema) if isinstance(args, dict) else None
        if repaired is not None:
            logger.warning("[FAQ] repaired a malformed %s tool call: %s", schema.__name__, args)
            return repaired
        logger.warning("[FAQ] %s tool call failed (%s); asking once more", schema.__name__, str(e)[:200])
        fields = ", ".join(n for n, f in schema.model_fields.items() if f.is_required())
        note = {"role": "system", "content": RETRY_NOTE.format(name=schema.__name__, fields=fields)}
        return await _call(list(prompt_messages) + [note])


def get_embedding_client():
    """
    Gemini embedding client. Raises a clear error if GOOGLE_API_KEY isn't set yet,
    rather than failing silently or at import time.
    """
    api_key = os.getenv("GOOGLE_API_KEY")
    if not api_key:
        raise RuntimeError(
            "GOOGLE_API_KEY is not set. Add it to langgraph_agent/.env to enable "
            "the FAQ knowledge (RAG) path. Property search and general routing "
            "are unaffected."
        )
    from langchain_google_genai import GoogleGenerativeAIEmbeddings
    return GoogleGenerativeAIEmbeddings(
        model=GEMINI_EMBEDDING_MODEL,
        google_api_key=api_key,
        output_dimensionality=GEMINI_EMBEDDING_DIMENSION,
    )


def get_pinecone_index():
    """
    Pinecone index client. Raises a clear error if PINECONE_API_KEY isn't set yet.
    Does NOT create the index -- that happens once via ingestion/ingest.py.
    """
    api_key = os.getenv("PINECONE_API_KEY")
    if not api_key:
        raise RuntimeError(
            "PINECONE_API_KEY is not set. Add it to langgraph_agent/.env to enable "
            "the FAQ knowledge (RAG) path. Property search and general routing "
            "are unaffected."
        )
    from pinecone import Pinecone
    pc = Pinecone(api_key=api_key)
    existing = [idx["name"] for idx in pc.list_indexes()]
    if PINECONE_INDEX_NAME not in existing:
        raise RuntimeError(
            f"Pinecone index '{PINECONE_INDEX_NAME}' does not exist yet. "
            f"Run ingestion/ingest.py first to create it and load documents."
        )
    return pc.Index(PINECONE_INDEX_NAME)
