## Soma 1.6.7

Soma 1.6.7 is a pre-release stability pass focused on recovery after failed updates, resource catalog refresh, and consistent state after deletion.

### Highlights

- A failed update now keeps the official download and installation guide reachable instead of pointing at a removed page.
- Retrying a resource catalog now performs a real cloud request, so an empty catalog recovers once the network returns.
- Deleting a Specialist closes the confirmation dialog immediately and refreshes the Skill list; a failed refresh is no longer reported as a failed deletion.
- Help and support stays available in the account center even when remote configuration cannot be loaded.
- The website now states how model usage is billed and turns Skill and data entry points into real download links.

### Upgrade

- Existing projects, data, and research history are preserved.
- The installer is still unsigned. Download it from the official site and verify SHA-256 before installing.
