# Feature spec: Member-initiated requests (account, BV move)

- **Status:** Accepted (ADRs 0025 to 0028). Account requests (C6) are built (PRs #46 to #49), except the repeat-request limits; BV moves (C7) aren't.
- **Date:** 2026-12-31
- **Origin:** review feedback, 2026-12-30: "the load on the admin should reduce; members start things, admins approve and move things around". The decisions below were made by the developer in that design discussion.
- **Roadmap:** no increment covers this yet, so it is a **scope change**. BV moves and group joins depend on M2 (groups, memberships with history). Account requests could come earlier.
- **Parent spec:** master spec §1 D2 (line 15); §5 `membership` (line 202), `app_user` (line 209); §6 Authentication (lines 223–225), Permissions (lines 236–243, 246); §3 Hierarchy (line 83), Groups (line 84); §7 conventions (line 284).

## Goal

Members start their own requests. Leaders handle most approvals, and admins step in only where a decision needs them. Members still edit their own details **without** approval (master spec line 239, unchanged).

## Changes decided on 2027-01-01 (not yet worked into the rules below)

A unit can now have several leaders and there are no co-leaders (`manage-hierarchy.md`). Where the rules below disagree with this list, this list wins. ADR 0026 records them, and the master spec is amended.

- **Approving a member's move:** one leader from **each** BV must approve. If a BV has several leaders, the first one to answer decides for that BV:
  - If they approve, that BV has approved.
  - If they decline, the whole request is rejected, and the other leaders can't approve it any more.
- **A leader's move:** a replacement is needed only if they are the BV's **only** leader.
- **Who approves a leader's move:** an admin, the Program Director or the Supervising Preacher.
- **Account requests:** the Program Director and the Supervising Preacher can approve them too.
- **The notice** when one leader approves a move for both BVs goes to **every** leader of both BVs. Each marks it as read for themselves.

## Changes decided on 2027-01-02 (this list wins too)

- **No groups** (ADR 0027): group joins are out, with everything about them below (G1 to G4).
- **Account requests are forgotten once answered** (ADR 0028), until Q5 is settled:
  - Declining, withdrawing or approving deletes the request.
  - Not built for now: the 30/90/block rule, "decline and block", unblocking, and the "Your request was declined" message (A10, A11, A12, A15). A14 becomes: withdrawing deletes the request.
- **Small rules settled while building:**
  - If the chosen BV is archived while the request waits, it's treated as if no BV was chosen.
  - Linking a request to an existing member doesn't change that member's BV. Only a new member joins the chosen BV.
  - The agreement counts as the person's consent, unless they already have one in force, or the linked member is under 18 (a guardian consents for them).
  - An archived member must be unarchived before a request can be linked to them.

## Request types

| Request | Started by | Approved by | On approval |
| --- | --- | --- | --- |
| Account | Anyone who signs in with a Google account that has no login | A leader of the chosen BV, or an admin. Only an admin if no BV was chosen | The approver links the request to an existing member or creates a new one, then a login is created with the **Member** role |
| BV move (a member) | The member | **Both** BV leaders: the current BV's and the new BV's. One approval is enough from a leader whose scope covers both BVs | The old membership ends and the new one starts in one transaction. History is kept |
| BV move (a leader) | The leader | **Admin only** | As above, plus a replacement leader takes over the old BV in the same transaction |
| Group join | The member | The group's owner or a co-owner | A group membership starts |

Admins pass every rule, so an admin can act on any request (as in the existing `authorize()` design).

## Account requests

1. A person signs in with Google. If no login matches, instead of only "Ask your leader or an admin to add you" (line 225), they can **request access**.
2. Choosing the BV they attend is **optional**:
   - If they choose one, the request is visible to that BV's leaders and to admins.
   - If not, only admins see it.
3. **One open request at a time.** While a request is pending, the person sees "Your request is pending" instead of the request button.
4. **On approval**, the approval screen shows likely matches (the existing duplicate check, ADR 0022). The approver either:
   - links the request to an existing member, or
   - creates a new member.
   No duplicate records. The new login gets the Member role only. Leader and admin roles are still granted separately.
5. **On decline**, the person sees "Your request was declined" the next time they sign in. Repeat requests are limited:

   | Declines so far | Can ask again |
   | --- | --- |
   | 1 | After 30 days |
   | 2 | After 90 days |
   | 3 | Never, with that Google account |

   - An approver can **decline and block** a spammer straight away.
   - **Only admins** can unblock.
6. Approvers see a **Requests** page with a count badge. There is no email, because the MVP sends none.

## BV moves

### Rules for every move

- **Nothing changes until the final approval.** Until then, the member stays in their current BV.
- **On approval, everything happens in one transaction:** the old membership gets an `end_date`, the new one starts (and, for a leader, the replacement takes over). Either all of it happens or none of it does.
- **History is kept:**
  - Each member's past BVs are recorded.
  - Each BV shows past members as well as current ones.
- **One open move request** per member. A second request is refused while one is pending.
- The requester can **withdraw** a pending request.
- **Declines don't limit move requests.** The 30/90/block rule does not apply.

### A member moves

- **Both** BV leaders must approve. It would be unfair to add a member to a BV without its leader knowing.
- **One approval is enough if that leader's scope covers both BVs**, for example a circle leader above both.
  - Both BVs' Servant-Leaders are then **notified**, so each leader still knows about the move.
  - The notice appears on their Requests page until they mark it as read.
  - Each Servant-Leader marks it for themselves. If one marks it as read, the other still sees it.
- If one approves and the other declines, the request is **rejected**.
- If an approver never responds, nothing happens automatically. The member can withdraw the request.

### A leader moves

- **Only an admin** approves. A leader can never approve their own request.
- **The BV they leave needs a replacement leader** (line 202: every unit has exactly one leader). The replacement can come from anywhere in the congregation, but not from that BV itself.
  - The moving leader can pick the replacement when raising the request.
  - If they don't, the admin picks one before approving.
- **The replacement must accept.** If they don't, the move is **rejected**.
- **If the replacement is a plain member of another BV**, they leave that BV and become leader of the vacated one, in the same transaction.
- **If the replacement already leads another BV**, it's a **leader swap**: the two BVs exchange leaders in one transaction. Inside the transaction a BV may briefly have no leader. At commit, either both leaders are swapped or nothing changes. This matches how the database checks the leader rule at commit (ADR 0016).

## Group joins

- A member can be in any number of groups (Q3), so a group join is not a move. Nothing is left behind.
- The group's **owner or a co-owner** approves.

## Request lifecycle

| Status | Meaning |
| --- | --- |
| `pending` | Waiting for approval (or for a replacement leader to accept) |
| `approved` | Carried out |
| `rejected` | An approver said no, or a replacement leader didn't accept |
| `withdrawn` | The requester took it back |
| `cancelled` | The system closed it because it no longer makes sense (below) |

**The system cancels a pending request when:**
- the member leaves (is archived);
- either BV is shut down (archived);
- the requester's login is disabled.

The requester can see every request and its status: approved, rejected, withdrawn or cancelled.

## Who sees history

| | Admin | Leader | Member |
| --- | --- | --- | --- |
| A BV's past members | Yes | Yes | No |
| Their own membership history | Yes | Yes (in scope) | Yes |

## Conflicts with the master spec (need an ADR and an amendment)

1. **Line 15 (D2) and line 225:** today sign-in is invite-only and "No account is created automatically". Account requests change this: an account is still only created by a person approving it, but anyone can now ask.
2. **Line 240:** group owners "add or remove members" directly. Join requests add a second path. Can owners still add members directly?
3. **§5 (line 169):** "15 Postgres tables". Requests need at least one new table.
4. **§3 journeys:** add one for a request flow, for example a member asks to move BV and both leaders approve.

## Defaults that follow from existing rules

- **"A BV's leader"** means any leader whose scope covers that BV: its Servant-Leader, or the sector or circle leader above it (line 246; agreed for account requests on 2026-12-30). The same applies to move approvals.
- **A member with no current BV** needs only the new BV's leader to approve.
- **Minors:** the existing guardian rules (ADR 0024) apply to any profile created on approval.
- **Linking an account request to an existing member** follows the existing scope rules: a leader can link only to members they can open (ADR 0022).
- **Telling people:** requesters use the request status screen. Servant-Leaders get a notice on the Requests page when one leader approved a move for both BVs. There's no email.
- **Withdrawing** an account request doesn't count as a decline.
- **Group joins:** one open request per group.

## OPEN (needs the developer's decision)

1. **Account request details.** *Decided:* name and locality are required, matching line 252. Everything else is optional, including the BV they want to join. **Consent:** before the request is submitted, the requester must actively agree to the privacy notice (and terms). That agreement is recorded as their consent, with the notice version and the date (as in ADR 0023). No agreement, no request.
   - **On decline:** the name and locality are deleted. We keep nothing that isn't needed once the purpose has ended (DPDP storage limitation).
2. **Legal basis for remembering declined or blocked requesters (needs Q5).** The 30/90/block rule and the block list both need to keep an identifier (the Google account email, possibly as a keyed hash) after a decline. That is personal data. If consent is the only basis, withdrawing consent forces deletion and defeats both rules. Is there another basis, such as a DPDP Section 7 "legitimate use"? The temple's data-protection contact decides. A phone number doesn't help: it's also personal data, and it's unverified.
3. **Other events while a request is pending:**
   - *Decided:* if an admin moves the member directly, the request is marked **approved**. *Decided:* if the admin moves them to a **different** BV from the one requested, the stored status is `cancelled`. The member sees the BV they were moved to (for example "An admin moved you to Puri BV"), not the bare word "cancelled", which could suggest they've been removed. Admins can still move members while a request is pending.
   - *Decided:* if the requester's login is disabled, the request is **cancelled**.

**Decided, 2026-12-31:** a replacement leader who's a plain member of another BV leaves it **without** that BV's leader approving: "you cannot stop someone from getting promoted".

## Test scenarios (each becomes a failing test first, when built)

Every decision above maps to at least one scenario. Layer: **U** = unit, **I** = integration (real Postgres), **M** = permission matrix, **E** = end-to-end.

### Account requests

| # | Scenario | Expected | Layer |
| --- | --- | --- | --- |
| A1 | Unknown Google account submits name + locality, agreeing to the notice | Request `pending`; consent recorded with notice version | I |
| A2 | Submits without agreeing to the notice | Refused; nothing stored | I |
| A3 | Submits without name, or without locality | 400 | I |
| A4 | Submits with no BV | Only admins see it | I, M |
| A5 | Submits with a BV | That BV's leaders (and leaders above) and admins see it; leaders elsewhere don't | I, M |
| A6 | Submits a second request while one is pending | Refused; screen shows "pending" | I, E |
| A7 | Leader approves, linking to an existing member | Login created with Member role, linked; no new person row | I, E |
| A8 | Leader approves, creating a new member | New person + login, Member role only | I |
| A9 | Leader tries to link to a member outside their scope | 403 | I, M |
| A10 | Declined once / twice / three times | Can ask again after 30 days / after 90 days / never | U, I |
| A11 | Decline and block | Blocked at once | I |
| A12 | Admin unblocks; a leader tries to | Admin: allowed. Leader: 403 | M |
| A13 | Declined | Name and locality deleted | I |
| A14 | Requester withdraws | Status `withdrawn`; doesn't count as a decline | U, I |
| A15 | Declined requester signs in | Sees "Your request was declined" | E |
| A16 | Member or anonymous tries to approve | 403 / 401 | M |

### BV moves: a member

| # | Scenario | Expected | Layer |
| --- | --- | --- | --- |
| B1 | Member requests a move | `pending`; still in the old BV | I |
| B2 | Only one leader approves, and their scope covers only one of the BVs | Still `pending`; still in the old BV | I |
| B3 | Both leaders approve | Old membership ended, new one started, in one transaction | I, E |
| B4 | One approves, the other declines | `rejected`; nothing changed | I |
| B5 | A failure partway through approval | Nothing changed (rollback) | I |
| B6 | A second move request while one is pending | Refused | I |
| B7 | Member withdraws | `withdrawn` | I |
| B8 | Member with no BV requests one | Only the new BV's leader approves | I |
| B9 | After a move | The old BV lists them as a past member; their history shows both BVs | I |
| B10 | Past members: admin, leader, member of that BV | Admin and leader see them; member doesn't | M |
| B11 | Member views their own history | Allowed | M |
| B12 | Declines on move requests | No 30/90/block limit | U |
| B13 | A leader whose scope covers both BVs approves | `approved` with that one approval; member moved in one transaction; both Servant-Leaders notified | I, M |
| B14 | One Servant-Leader marks the notice as read | It disappears for them; the other still sees it until they mark it | I, E |

### BV moves: a leader

| # | Scenario | Expected | Layer |
| --- | --- | --- | --- |
| C1 | Leader approves their own move | 403 | M |
| C2 | Another leader approves a leader's move | 403; only an admin can | M |
| C3 | Leader picks a replacement who accepts; admin approves | Leader moves; replacement leads the old BV; one transaction | I |
| C4 | No replacement picked | Admin must pick one before approving | I |
| C5 | Replacement picked from the same BV | Refused | I |
| C6 | Replacement doesn't accept | `rejected`; nothing changed | I |
| C7 | Replacement is a plain member of another BV | Leaves it with no approval from its leader; becomes leader | I |
| C8 | Replacement leads another BV | Leaders swapped; both or neither at commit; no BV ever ends without a leader | I |

### Cancellation and admin actions

| # | Scenario | Expected | Layer |
| --- | --- | --- | --- |
| D1 | Member archived while a request is pending | `cancelled` | I |
| D2 | Either BV archived while pending | `cancelled` | I |
| D3 | Requester's login disabled while pending | `cancelled` | I |
| D4 | Admin moves the member to the requested BV | `approved` | I |
| D5 | Admin moves the member to a different BV | `cancelled`; member reads "An admin moved you to …" | I, E |
| D6 | Requester views their requests | Every status is visible | E |

### Group joins

| # | Scenario | Expected | Layer |
| --- | --- | --- | --- |
| G1 | Member asks to join a group | `pending` | I |
| G2 | Owner or co-owner approves | Membership starts; other groups untouched | I |
| G3 | Someone who isn't an owner tries to approve | 403 | M |
| G4 | A second request for the same group | Refused | I |

### Every write

- An `audit_log` row in the same transaction (I).
- Permission-matrix rows for every new endpoint (M).
