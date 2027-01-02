# Connected apps and permissions

Each employee has its own list of allowed apps and one level:

| Level | Reads | Changes |
| --- | --- | --- |
| Can only read | yes | never |
| Prepares changes (default) | yes | each one waits for an owner or admin, who sees exactly what will be sent |
| Does everyday edits | yes | everyday edits run; delete, send, publish and access changes still ask |

- Apps are used only in work an owner or admin started, and only through the existing Xroga services, with the owner's own connections.
- Money is never moved.
- An approval is claimed before it runs, so it runs once. Rejecting does nothing.
- App tokens stay on the server; employees and browsers never receive them.

## Known limit

For a read, the existing service chooses the app from the request. If it picks one the employee may not use, the result is thrown away and never shown to the employee, but that read has already been made on the owner's account. Restricting the choice before the read needs a change in the shared read service.

## Not verified

No real Composio account was used. The app paths are tested with stand-ins only.
