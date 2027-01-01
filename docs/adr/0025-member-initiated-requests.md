# 0025. Member-initiated requests: account, BV move, group join

- **Status:** Proposed (needs the master-spec amendment; one item waits on Q5)
- **Date:** 2026-12-31

## Context

At the first project review (2026-12-30), the reviewer asked to cut the admins' workload: members should start things, and admins should approve and "move things around" rather than enter everything.

The master spec doesn't allow this today:

- Sign-in is invite-only. "No account is created automatically", and a stranger is told to "Ask your leader or an admin to add you" (§1 D2, line 225).
- Only admins and leaders put people into units and groups (lines 238, 240).

The developer designed the replacement in a review discussion (2026-12-30 and 31). The full rules and 48 test scenarios are in [`specs/features/member-requests.md`](../../specs/features/member-requests.md).

## Decision

1. **Account requests.**
   - A person who signs in with an unknown Google account can request access: name and locality required, a BV optional. They must actively agree to the privacy notice first, and that agreement is recorded as consent (ADR 0023).
   - A leader whose scope covers the chosen BV, or an admin, approves. If no BV was chosen, only an admin.
   - On approval, the approver links the request to an existing member (via the duplicate check, ADR 0022) or creates a new one, so there are no duplicate records. The login gets the Member role only.
   - Accounts are still created only by a person approving them. Anyone can now _ask_.
2. **Limits on repeat account requests.**
   - One open request at a time.
   - After declines: a wait of 30 days, then 90 days, then blocked on the third decline.
   - "Decline and block" for spam. Only admins unblock.
   - A declined request's name and locality are deleted.
3. **BV moves.**
   - The member stays in their old BV until the final approval. Then the old membership ends and the new one starts **in one transaction**, keeping history.
   - **A member's move:** both BVs' leaders approve. One decline rejects it. If one leader's scope covers both BVs, their approval alone is enough, and both BVs' Servant-Leaders are notified.
   - **A leader's move:** only an admin approves, and never the leader themselves. A replacement leader from outside that BV, picked by the leader or by the admin, must accept, or the move is rejected.
     - If the replacement leads another BV, the two BVs swap leaders atomically (the leader rule is checked at commit, ADR 0016).
     - A replacement who is a plain member leaves their BV without that BV's leader approving.
   - One open move request per member. Declines here have no 30/90/block limit.
4. **Group joins:** the owner or a co-owner approves. A member can be in any number of groups (Q3).
5. **Lifecycle.**
   - Statuses: `pending`, `approved`, `rejected`, `withdrawn`, `cancelled`.
   - The requester can withdraw a pending request.
   - The system cancels a request when the member is archived, either BV is archived, or the requester's login is disabled.
   - If an admin moves the member to the requested BV, the request is `approved`. If the admin moves them to a different BV, it's `cancelled`, and the member reads which BV they were moved to, not the bare word "cancelled".
   - Admins can still move members while a request is pending.
6. **Members edit their own details without approval** (line 239, unchanged). Approving every edit would add to the admins' work, not reduce it.

## Alternatives rejected

- **Keep invite-only sign-in.** Every new person costs an admin or leader the data entry. That's the load the reviewer asked to remove.
- **Admins approve everything.** Simple, but it moves the work around instead of reducing it.
- **Only the new BV's leader approves a move.** Faster, but a BV would lose a member without its leader knowing.
- **Approval always creates a new member.** Simpler, but people a leader had already added would get two records.
- **Remember declined requesters by phone number.** It's also personal data, and it's unverified; only the Google account is checked.

## Consequences

- **Master spec amendment needed** (a separate PR): D2 and line 225 (sign-in), line 240 (group owners also approve join requests), §5 (new request table or tables, so no longer "15 tables"), and §3 (a new user journey for a request flow).
- **Roadmap:** a scope change with no existing increment. BV moves and group joins depend on M2 (groups, memberships with history). Account requests can come earlier.
- **OPEN, waiting on Q5:**
  - The 30/90/block rule and the block list must keep an identifier (the email, perhaps as a keyed hash) after a decline. If consent is the only legal basis, withdrawing consent forces deletion and defeats both rules.
  - The temple's data-protection contact must decide whether another basis applies (DPDP Section 7). Until then, the limits on repeat requests can't be built as designed.
- Approvers need a Requests page with a count badge. There's no email, so requesters learn the outcome from the request status screen.
- The Requests page also shows Servant-Leaders a notice when one leader approved a move for both BVs. It stays until they mark it as read, so each leader's read mark must be stored separately.
- A new public entry point (the request form): it needs rate limits and permission-matrix rows like every other endpoint.
