# Server-only domain boundary

Place shared business services here when their approved slice starts. Future modules must import `server-only`, validate inputs, authorize the current actor/company/property/action and call a bounded database operation. UI receives serializable results through props.

P1-T01 deliberately contains no domain services, authentication, authorization or data access. Add a domain directory with its first working feature, not as speculative scaffolding.
