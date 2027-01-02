# 0028. Account requests: nothing is kept after a decline

- **Status:** Accepted, until Q5 is answered
- **Date:** 2027-01-02
- **Changes:** ADR 0025 #2 (limits on repeat requests wait)

## Context

ADR 0025 limits repeat requests (30 days, 90 days, then blocked) and lets approvers block spammers. Both need an identifier for someone we said no to. Whether the law allows that is open (Q5). Telling a person "Your request was declined" needs the same identifier, which ADR 0025 missed.

## Decision

1. **Declining deletes the whole request**, email included. The developer chose this on 2027-01-02: "forget him for now".
   - The person isn't told. They see the empty form again and can ask again.
   - There is no 30/90/block rule, no "decline and block", and no unblocking yet.
2. **Withdrawing and approving delete it too.** Once answered, a request has no purpose: an approved person has a profile and a login.
3. So **`account_request` holds only open requests**, one per email, with no status column. It is separate from `member_request` (C7), whose requesters are members with a history to keep.
4. **The audit log records what happened**, without the person's name or email for a request that was declined or withdrawn.
5. **Proving who is asking.** After Google confirms an account that has no login, the API sets a signed cookie for 30 minutes. It holds only the email, has its own audience, and opens only the request form. It can't be used as a session.
6. **No `If-Match` on answering.** A request never changes, it only disappears. The row is locked while it's being answered, so the second of two approvers gets a 404.

## Alternatives rejected

- **Keep the email and block repeats now.** It may not be lawful, and the answer is Q5's to give.
- **Create a login with no rights for the requester.** Every login belongs to a member (§5), and there would be a stranger's account to clean up after each decline.

## Consequences

- Nothing stops someone asking again and again, except the rate limit and one open request at a time.
- An unanswered request stays until someone answers it or the person withdraws it.
- Anyone with a Google account can see the names of the Bhakti Vrikshas on the form.
- When Q5 is answered, the limits can be added without changing any of this.
