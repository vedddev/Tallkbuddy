"""CSRF-protected one-time authorization for direct WSS on split hosting."""

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel

from app.api.auth import require_trusted_origin
from app.auth.dependencies import AuthenticatedSession, require_csrf
from app.ws.tickets import TICKET_TTL_SECONDS


router = APIRouter(tags=["websocket"])


class TicketResponse(BaseModel):
    ticket: str
    expires_in: int


@router.post("/ws-ticket", response_model=TicketResponse, dependencies=[Depends(require_trusted_origin)])
async def issue_ws_ticket(request: Request, response: Response,
                          authenticated: AuthenticatedSession = Depends(require_csrf)) -> TicketResponse:
    if not request.app.state.settings.ws_ticket_enabled:
        raise HTTPException(status_code=404, detail="WebSocket ticket transport is unavailable")
    retry_after = request.app.state.ws_ticket_limiter.retry_after(str(authenticated.user.id))
    if retry_after is not None:
        raise HTTPException(status_code=429, detail="Too many WebSocket authorizations",
                            headers={"Retry-After": str(retry_after)})
    try:
        ticket = request.app.state.ws_tickets.issue(authenticated.token, str(authenticated.user.id))
    except ValueError:
        raise HTTPException(status_code=503, detail="WebSocket authorization is temporarily unavailable") from None
    response.headers["Cache-Control"] = "no-store"
    return TicketResponse(ticket=ticket, expires_in=TICKET_TTL_SECONDS)
