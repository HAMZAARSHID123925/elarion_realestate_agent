import sys
import os

from mcp import StdioServerParameters

from app.utils.stdio_mcp import StdioMCPClientBase, child_process_env


class MaintenanceMCPClient(StdioMCPClientBase):
    """Client for langgraph_agent/mcp_server.py. connect() is idempotent and
    lock-protected (see app/utils/stdio_mcp.py)."""

    name = "MaintenanceServer"

    def _server_params(self) -> StdioServerParameters:
        # The MCP server is located at the root of langgraph_agent
        server_path = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../../mcp_server.py"))
        # Full environment (DATABASE_URL included): the server must use the same
        # database as this process and never read a .env file of its own (C1).
        return StdioServerParameters(command=sys.executable, args=[server_path], env=child_process_env())

    async def list_tools(self):
        """List all available tools from the MCP server."""
        if not self.session:
            raise RuntimeError("MCP Client not connected. Call connect() first.")
        return await self.session.list_tools()


# Global instance for the LangGraph nodes to use
mcp_client = MaintenanceMCPClient()
