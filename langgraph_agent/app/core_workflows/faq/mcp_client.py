"""
PropertySearchMCPClient -- connects to mcp_servers/property_search/server.py over stdio.

Same pattern as maintenance/mcp_client.py, pointed at the existing property
search server instead of the maintenance server. Reuses the already-built
search_properties / get_property_details / get_available_cities tools --
this workflow does not need its own MCP server.

Note on the design doc's request schema (section 5.1): the current
search_properties tool takes (location, property_type, budget) as a single
budget string. It does not yet support bedrooms, budget_min/budget_max as
separate fields, or availability_only/session_id. This client calls the tool
as it exists today; extending the MCP server to match the full section 5.1
schema is a follow-up, not a blocker for v1 (see summary report).
"""
import sys
import os

from mcp import StdioServerParameters

from app.utils.stdio_mcp import StdioMCPClientBase


class PropertySearchMCPClient(StdioMCPClientBase):
    """connect() is idempotent and lock-protected (see app/utils/stdio_mcp.py)."""

    name = "PropertySearchServer"

    def _server_params(self) -> StdioServerParameters:
        # mcp_servers/property_search/server.py lives at the repo root, four
        # levels up from this file (faq/ -> orchestrator/ -> app/ -> langgraph_agent/ -> root)
        repo_root = os.path.abspath(
            os.path.join(
                os.path.dirname(__file__),
                "..", "..", "..", "..",
            )
        )
        server_path = os.path.join(repo_root, "mcp_servers", "property_search", "server.py")
        
        env = os.environ.copy()
        env["PYTHONPATH"] = repo_root

        return StdioServerParameters(
            command=sys.executable,
            args=[server_path],
            env=env,
        )


# Global instance for the FAQ nodes to use, same convention as maintenance
property_mcp_client = PropertySearchMCPClient()
