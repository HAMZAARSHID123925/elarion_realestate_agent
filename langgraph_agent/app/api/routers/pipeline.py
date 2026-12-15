"""
Master Pipeline Ingestion Router — Phase 4 API Layer.
"""
import logging
from fastapi import APIRouter, HTTPException, Security, status

from app.api.auth import AuthenticatedUser, require_admin_or_service

from app.api.schemas import PipelineMessageRequest, PipelineMessageResponse
from app.pipeline import invoke_pipeline

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/pipeline", tags=["Master Pipeline"])


@router.post(
    "/message",
    response_model=PipelineMessageResponse,
    summary="Ingest Channel Message",
    description="Ingests a normalized user message into the master supervisor pipeline (Layer 2 Orchestrator -> Layer 3 Department Subgraph)."
)
async def process_pipeline_message(
    payload: PipelineMessageRequest,
    user: AuthenticatedUser = Security(require_admin_or_service),
) -> PipelineMessageResponse:
    try:
        from app.pipeline import handle_request_detailed
        turn = await handle_request_detailed(
            channel=payload.channel,
            user_id=payload.user_id,
            raw_text=payload.text,
            channel_metadata=payload.channel_metadata or {}
        )

        # M5: the real classification and the department that handled the turn.
        return PipelineMessageResponse(
            channel=payload.channel,
            user_id=payload.user_id,
            final_response=turn.final_response,
            intent=turn.intent,
            active_department=turn.department,
            continuing_department=turn.active_department,
            conversation_id=turn.conversation_id,
            tenant_id=turn.tenant_id,
            escalation_id=turn.escalation_id,
            awaiting_approval=turn.awaiting_approval,
        )
    except Exception as e:
        logger.error(f"Error processing pipeline message: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Pipeline processing failed: {str(e)}"
        )

