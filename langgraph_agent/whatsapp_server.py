"""
Layer 1: WhatsApp Input Channel Launcher.
Primary implementation lives in input_channels/whatsapp_server.py.
"""
import sys
import asyncio

# Ensure Windows uses SelectorEventLoop for psycopg async pool compatibility
if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
    try:
        import uvicorn.loops.asyncio
        uvicorn.loops.asyncio.asyncio_loop_factory = lambda use_subprocess=False: asyncio.SelectorEventLoop
    except Exception:
        pass

from input_channels.whatsapp_server import app

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8003)
