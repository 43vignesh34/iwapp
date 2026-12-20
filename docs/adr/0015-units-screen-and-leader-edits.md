# 0015. Units screen open to everyone, one BV per member, leaders edit within their scope

- **Status:** Accepted
- **Date:** 2026-12-19

## Context

The developer asked, on 19 Dec, for a "Units" item in the side menu that lists circles, sectors and Bhakti Vrikshas **separately**, and for a Unit column in the member list. The master spec puts the hierarchy explorer and `/units` in M2 (roadmap C1, C2), and two open questions bore on the request:

- **Q3:** can a person be in more than one BV at a time? The spec assumed one.
- **Q2:** may a leader edit a member's contact details? ADR 0011 and 0012 kept it closed.

Later the same day the developer asked that **everyone signed in**, not only admins and leaders, see Units, including every BV's members with basic details, with contact details hidden. That **overrides** the spec: A5 and §3 say there is no member-facing directory, and D5 and §6 limit leaders to their own scope. The developer confirmed the override explicitly.

## Decision

- **Q3 answered: a member is in at most one Bhakti Vriksha at a time.** Past BVs stay in membership history. The partial unique index `membership_one_active_bv` already enforces this; no schema change.
- **Q2 answered: a leader may edit anything a member's profile allows, for members in their scope.** `member.update` becomes "self, or in the actor's scope". A BV leader edits only their own BV's members; a Circle-Servant edits anyone under their circle. Every edit keeps `If-Match` and the audit row.
- **Two levels of member visibility:**
  - **Basic details, everyone signed in:** the whole unit tree, and for each unit its members' **display name and role**. Nothing else: no legal name, locality, phone, email, WhatsApp, date of birth or notes.
  - **Full profile, unchanged:** `GET /members/{id}` and the Members list stay scoped as in §6 (self, leaders in scope, admins).
- **`GET /api/v1/units`:** every active unit, as a flat list with `parentId`/`parentName`, the leader's name and a roll-up `memberCount`. Not paginated: the tree is at most a few hundred rows. Counts are always included rather than behind `?include=counts`.
- **`GET /api/v1/units/{id}/members`:** the unit plus one cursor-paginated page of its **direct** members (leader first, then co-leaders, then members, by display name), one row per person. The spec's `?depth=all` is not built yet.
- **The basic-details rule lives in the query**, not the UI: `hierarchy/repo.ts` `listUnitMembers` selects only id, display name and role, with a comment warning against adding columns. An integration test fails if any other field appears.
- **Units screen:** in everyone's menu. One tab per kind; each unit name opens its members page. Member names there are **not** links, because the full profile is still scoped.
- **Member list:** cards become a table with Name, Locality and **Unit**. The Unit shows the active BV, or the unit they lead for someone in no BV, with their leadership title on a second line. The Program Director and Supervising Preacher posts will show here once `leadership_post` lands (PR #2).

## Alternatives rejected

- **Keep the spec's scope for Units too** (leaders see only their branch; members see nothing). This was the first version built, and the developer replaced it.
- **Show locality in the basic details.** Locality is the closest field to an address, so it stays hidden.
- **A nested tree response** (`children` arrays). The screen shows three flat lists, so nesting only adds client work.

## Consequences

- **Good:** members can see how the congregation is organised and who is in each BV, with no contact data exposed. Leaders can edit contact details for their own people.
- **Bad:** a member's name and BV are now visible to every signed-in user. That's a privacy change: the privacy notice (M4, E2) must say so, and a member who withdraws consent (journey 6) should probably drop out of these lists. Field visibility (`person_visibility`, M1) will need to decide whether display names can be hidden too.
- **Later:** when leadership posts land, the Program Director and Supervising Preacher must get every unit in `scopeUnitIds`. When groups land (M2), whether group owners may _edit_ members is a new decision.
