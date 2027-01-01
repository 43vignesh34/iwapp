# Feature spec: Manage the hierarchy (M2 C1)

- **Status:** Draft. Waiting on answers from the developer's guide (see "OPEN").
- **Date:** 2027-01-01
- **Roadmap:** C1 (M2). Viewing units is already built (ADR 0015).
- **Parent spec:** master spec §3 Hierarchy, journeys 1 and 7; §5 `org_unit`, `membership`; §6 Permissions ("Manage hierarchy and groups"); §7 conventions. ADRs 0013, 0016.

## Goal

Admins create, rename, move, archive and hand over circles, sectors and Bhakti Vrikshas (BVs) in the app. The Program Director and the Supervising Preacher can do the same, so that the work doesn't all fall on the admins. Other leaders can't, except that they can add and remove leaders in their own scope: a BV leader for their BV, a sector leader for their sector and its BVs, and a circle leader for their circle and everything under it.

The two posts get only this, approving moves, and approving account requests (`member-requests.md`). They still can't make anyone an admin, disable an admin's login, read the audit log or export data.

## Rules

Every rule here was stated by the developer, or comes from the source named beside it. Anything undecided is under "OPEN".

### Create

- A BV is created in a chosen sector, and a sector in a chosen circle. A circle has no parent (master spec §5).
- The **name must not already be taken** by another active unit of the same kind. The name of an archived unit can be used again.
  - Capital letters are ignored: "Puri" and "puri" are the same name.
- The **leader is appointed at creation**. Without a leader, nothing is created (journey 1).
- The leader must already be a registered member, with a login they have used. Leaders rise from the ranks.
  - Someone who has never signed in can't be appointed.
  - Someone whose login is disabled can't be appointed until it's enabled again.
- Nobody can become a leader without being a member first. A registered profile is enough to count as a member; they don't have to be in a BV.
- A BV leader should chant 16 rounds of the Hare Krishna maha-mantra. The app doesn't check this for now (see "OPEN").
- The leader must not already lead another unit of the same kind: a BV leader can't lead two BVs, a sector leader two sectors, or a circle leader two circles.
- One person **can** lead at two levels at once, for example a BV and a sector. To be revisited later.
- If the person chosen to lead a new BV belongs to another BV, they leave that BV automatically.
- There are **no co-leaders**. Any circle, sector or BV can have several leaders instead (see "Conflicts with the master spec").
- A BV's leader is also a member of that BV, and is included in its member count.

### Rename

- The new name must not be taken, by the same check as for create.
- Only the name changes.

### Move

- A BV can move to another sector. Its leaders and members move with it.
- Moving a whole sector to another circle is **not decided**: the developer will ask (see "OPEN").
- **If the move leaves the old sector with no BVs, the admin is asked whether to keep the sector or archive it.** If that leaves the circle empty, they are asked the same about the circle.
- The move and any archiving are saved in one transaction (master spec §4).
- A sector or circle that is kept still needs its leader (ADR 0016).
- Leaders' access follows the tree, so it changes as soon as the unit moves (master spec §6).

### Archive

- A BV that shuts down is archived, not deleted. Its history is kept (master spec §5).
- Its members and leaders lose their membership of that BV.
- Archiving a sector that still has active BVs archives those BVs too. The sector's own leaders lose their role as well.
- What the admin sees before archiving a sector with BVs in it: to be decided later by the developer.
- If the last BV in a sector shuts down, the admin is offered the option to shut down the sector as well. If they say no, the sector is left as it is.
- A BV archived by mistake can be unarchived.

### Hand over

- **Only the leader changes.**
- The old leader's role ends and the new one's starts in one step, so a handover leaves no gap. History shows both (journey 7).
- Two BVs swapping leaders comes with move requests (C7, ADR 0025).

### Several leaders

- A unit must always have **at least one** leader.
- Another leader can be added to a unit at any time.
- A unit's leader can be added or removed by an admin, the Program Director, the Supervising Preacher, **another leader of that unit**, or a leader of the sector or circle above it.
- They can choose **any member** who meets the rules under "Create", from any BV.
- If that person is in another BV, they leave it automatically, and that BV's leaders can't stop it: "you cannot stop a guy from getting promoted". This is a deliberate exception to the rule that both BVs approve a move (`member-requests.md`).
- Every leader of the BV they leave gets a notice. It works like the notice for moves: on the Requests page, until each leader marks it as read.
- There is no age limit for leading.
- If a leader steps down and others remain, no replacement is needed. The only leader can't step down without one.
- A leader's login can be disabled if the unit has another leader. The **only** leader's login can't be disabled until another leader is appointed.
- Someone whose login is disabled stops being a leader. If the login is enabled again, they can be made a leader again; it doesn't happen by itself.
- When someone asks to move to a BV, the approval of **any one** of that BV's leaders is enough.
- Considered and rejected on 2027-01-01: letting a BV be vacant until a replacement is ready.

### Every change

- Every change is audited in the same transaction.
- If someone else changed the unit first, the admin is told to reload (`If-Match`).
- Retrying a create doesn't make a second unit (`Idempotency-Key`).

## Conflicts with the master spec (need an ADR and an amendment)

"Several leaders, no co-leaders" changes items 1 to 6. Wider rights for the two posts and for BV leaders change item 7.

1. §3 Hierarchy: "exactly one active leader" and "Co-leaders are optional".
2. §5 `membership`: the `co_leader` role, and "exactly one active `leader`".
3. ADR 0016: "exactly one" becomes "at least one". The database index `membership_one_active_leader` must go; the trigger that requires a leader stays.
4. ADR 0025 and `member-requests.md`: approvals, leader moves and leader swaps are written for one leader per BV.
5. ADR 0018 and `disable-user.md`: disabling a login is now refused for a unit's only leader.
6. Built code: the Units screen and member list show one leader, and the seed creates co-leaders.
7. §6 and A10: the Program Director and the Supervising Preacher have no "Admin rights such as managing the hierarchy", and leaders can't manage it either.

## Constraints found in the existing code

1. **Names:** the database only stops two units under the **same parent** sharing a name. This spec is stricter, and ignores capital letters, so it needs a new unique index per kind on the lower-case name. Checking in code alone would let two admins take the same name at the same moment.
2. **One unit per leader:** nothing in the database stops a person leading two units of the same kind. That needs a new unique index.
3. **Archived names:** the existing rule also counts archived units, so it must change: this spec lets an archived unit's name be used again.
4. **Leader rule:** `org_unit_requires_leader` fails at commit. The API must turn that into a clear error (ADR 0016).
5. **Seed data:** sector and circle leaders are picked from BV members, so the same person may lead a BV and a sector. That's allowed. But generated leaders have **no login**, which breaks the login rule, so the seed must change.
6. **Choosing any member:** leaders can only search people in their own scope today. Choosing a new leader needs a wider search that shows basic details only, like the duplicate check (ADR 0022).
7. **The notice:** the Requests page comes with C6 and C7, after C1, so the notice can't be shown until then.
8. **16 rounds:** the app doesn't record chanting yet. Progress indicators are D2 (M3), after C1.

## OPEN (waiting on the developer's guide)

The questions, in plain language, are in [`docs/questions-for-guide.md`](../../docs/questions-for-guide.md). What each one holds up:

| Waiting on | Questions |
| --- | --- |
| Archive: where the members go, and whether archiving a circle works like archiving a sector | 1, 3 |
| Unarchive: people, a name taken since, an archived sector | 2, 4, 5 |
| Hand over: the old leader, and where the new one comes from | 6, 7 |
| Whether C1 includes the Program Director and Supervising Preacher posts | 8 |
| Create: requirements for leading a sector or circle, and the 16 rounds check (chanting isn't recorded until D2, M3) | 9, 10 |
| Moving a whole sector. Until answered, C1 moves only BVs | 11 |
| Confirming two rules already written above: several leaders with no co-leaders, and leading at two levels | 12, 13 |
| Names: confirming that two units of the same kind can't share one, and whether units of different kinds can | 14 |

## Out of scope

- Drill-down and the leadership posts on screen (C2).

## Test scenarios

Layer: **U** = unit, **I** = integration (real Postgres), **M** = permission matrix, **E** = end-to-end.

| # | Scenario | Expected | Layer |
| --- | --- | --- | --- |
| H1 | Admin creates a BV in a sector with a leader | BV and leader saved together | I, E |
| H2 | Create without a leader | Refused; nothing saved | I, E |
| H3 | BV placed under a circle, or sector under a sector | Refused | I |
| H4 | Name taken by the same kind in another sector | Refused | I |
| H5 | Two admins create the same name at the same moment | One succeeds, one is refused | I |
| H6 | Leader already leads another unit of the same kind | Refused | I |
| H7 | New BV's leader belongs to another BV | Leaves the old BV automatically; history shows both | I |
| H8 | The chosen person has no login, a disabled one, or one they've never used | Refused | I |
| H9 | Create retried with the same key | One unit | I |
| H10 | Rename to a free name / a taken name | Renamed / refused | I |
| H11 | Move a BV, others remain in the old sector | Moved; no "keep or archive?" question. Leaders and members are still in it | I |
| H12 | Move the last BV, admin keeps the sector | Sector stays, empty, with its leader | I, E |
| H13 | Move the last BV, admin archives the sector | Both happen, or neither | I |
| H14 | H13 also empties the circle | Asked about the circle too | I, E |
| H15 | After a move, the old and new sector leaders open a member | Old: refused. New: allowed | I, M |
| H16 | Archive a BV | Archived; history kept; its members and leaders are no longer in it | I |
| H17 | Hand over a sector | Old role ended, new one started, in one step; history shows both | I, E |
| H18 | Hand over to someone leading the same kind of unit | Refused | I |
| H19 | Hand over a BV | Members unchanged. The old leader waits on guide question 6 | I |
| H20 | Two admins edit the same unit | The second is told to reload | I |
| H21 | Admin, Program Director and Supervising Preacher try each action; then a member and other leaders | The first three: allowed. The rest: 403, or 401 if signed out (except H38) | M |
| H22 | Any change | One audit row in the same transaction | I |
| H23 | New unit uses an archived unit's name | Allowed | I |
| H24 | A BV leader is appointed to lead a sector | Allowed; they lead both | I |
| H25 | New BV named "puri" while "Puri" is active | Refused | I |
| H26 | A second leader is added to a BV | Allowed; both are leaders | I |
| H27 | A BV's member count | Includes its leader | I |
| H28 | A BV's only leader is removed with no replacement | Refused; nothing changed | I, E |
| H29 | One of three leaders steps down | Allowed; two remain | I |
| H30 | Disable the login of a unit's only leader | Refused until another leader is appointed | I, E |
| H31 | Disable the login of one leader out of three | Allowed; they stop being a leader | I |
| H32 | Two leaders of the same BV are removed at the same moment | One succeeds, one is refused; the BV keeps a leader | I |
| H33 | Someone asks to move to a BV with three leaders | One of them approving is enough for that BV (C7) | I |
| H34 | A former leader's login is enabled again | They aren't a leader until an admin appoints them | I |
| H35 | Archive a sector with active BVs | The sector and its BVs are archived together, or nothing is | I, E |
| H36 | Archive the last BV in a sector | Admin is asked about the sector; "no" leaves it active with its leaders | I, E |
| H38 | A BV leader adds and removes leaders of their own BV; then tries it in a different BV | Allowed; then 403 | I, M |
| H40 | A sector leader and a circle leader add and remove leaders of their own unit and of a BV under it; then of a unit outside it | Allowed; then 403 | I, M |
| H41 | A Dwarka leader makes a Puri member a leader of Dwarka | Allowed without Puri's approval; they leave Puri; history shows both | I, E |
| H42 | After H41, Puri's leaders open the Requests page | Each sees the notice until they mark it as read themselves | I, E |
| H39 | The Program Director or Supervising Preacher grants Admin, disables an admin's login, reads the audit log or exports | 403 | M |
| H37 | Unarchive a BV | Active again. Details wait on guide questions 2, 4 and 5 | I, E |
