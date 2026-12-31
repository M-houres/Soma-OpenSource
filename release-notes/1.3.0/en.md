## Soma 1.3.0

This release closes the remaining user-journey gaps before general availability: points and top-up, announcements, composer layout, and model-gateway cost control.

### Highlights

- When points run out, Soma opens top-up automatically once per account. The run stops, queued messages pause, the notice shows required and available points, and you can resend after recharging.
- Announcements appear one at a time, save their closed state, refresh when Soma regains focus, and stay out of the way of login, account, activity, guide, and redemption dialogs.
- Trial points appear in the sidebar and account menu with the remaining amount and expiration date.
- The composer grows with multi-line input. The initial window fits the display work area, and bottom controls remain reachable at 1366x768 and other common release resolutions.
- The model gateway estimates prompt tokens with a tokenizer and a bounded image budget, and applies the managed model output cap before reserving points. Short requests no longer over-reserve, while large tool-heavy requests remain covered.
- Installer builds now verify the generated Prisma client before packaging, preventing the missing `readOnly` startup failure. Scheduled-task and project-dialog journeys add end-to-end regression coverage.

### Install

- Download the Windows installer and `SHA256SUMS.txt` from the [official download page](https://soma.restin.top/download.html).
- This installer is unsigned; Windows may show an unknown-publisher warning. Verify the SHA-256 value before installing.
