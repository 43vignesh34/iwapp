# 0026. Several leaders per unit, and who manages the hierarchy

- **Status:** Accepted
- **Date:** 2027-01-02
- **Changes:** ADR 0013 and 0016 (exactly one leader becomes at least one), ADR 0018 (disabling a login), ADR 0025 (approvals)

## Context

C1 lets people create, rename, move, archive and hand over units. The master spec gave each unit exactly one leader plus optional co-leaders, and let only admins manage the hierarchy. The developer wanted one kind of leader, and less work for the admins.

## Decision

1. **A unit has one or more leaders, and never none.** There are no co-leaders. All leaders of a unit have the same rights.
2. **One person leads at most one unit of each kind.** They may lead at two levels, for example a BV and a sector.
3. **A leader must be a registered member who has signed in** and whose login isn't disabled. Disabling a login ends the leadership, and is refused for a unit's only leader.
4. **Leaders add and remove leaders in their own scope.** Someone promoted to lead another BV leaves their old one; its leaders are told but can't block it.
5. **The Program Director and the Supervising Preacher manage units,** and approve moves and account requests. They get no other admin rights.
6. **For a BV move,** one leader of each BV approves. The first leader to answer decides for that BV.

## Alternatives rejected

- **Exactly one leader, plus co-leaders.** Two roles with the same access in the code, and every absence needs a handover.
- **Letting a BV have no leader for a while.** Nobody would be responsible for its members.
- **Only admins manage units.** It puts all the work on the admins.

## Consequences

- **Database:** `membership_one_active_leader` is dropped and existing co-leaders become leaders. The trigger that requires a leader stays. New unique indexes cover one unit of each kind per leader, and active names per kind, ignoring capitals.
- **Code:** scope, the Units screen, the member list, the disable-login rule and the seed all change.
- **Risk:** a BV leader can bring in a member of another BV by making them a leader, without that BV's approval. Accepted on purpose.
- **Risk:** there is no age limit, so a leader under 18 would see members' contact details.
