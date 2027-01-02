# 0031. Parents add their own children

- **Status:** Accepted
- **Date:** 2027-01-02
- **Changes:** ADR 0024 (who links a guardian and how consent is given), ADR 0030 #7 (who keeps a child's profile), master spec §2 A12, §5 and §6

## Context

Children don't sign in (ADR 0030). Until now a leader or an admin had to add each child, link the guardian and record the parent's consent. The developer wants children in the app without more work for the admins. The parent already has a login, and is the person whose consent counts.

## Decision

1. **Any adult member adds their own child** (`POST /children`): name, date of birth and their consent. The child gets the parent as guardian, and the parent's locality and Bhakti Vriksha.
2. **No approval.** The BV's leaders get a notice, and can archive a wrong entry. A parent in no BV adds a child in no BV, and nobody is told.
3. **The guardian looks after the profile while the child is under 18:** they see all of it, and change what a member may change on their own. This covers every linked guardian, including those a leader linked. It ends when the child turns 18.
4. **A new consent method, `guardian`:** given online by the linked guardian, and by nobody else. Paper and leader-recorded consent stay. The guardian can withdraw it too.
5. **A guardian can't set a date of birth of 18 or over** (`NOT_A_CHILD`). That would show the leaders the child's contact details.
6. **A likely double is questioned, not refused** (`CHILD_MAY_EXIST`): a similar name, born within a year, in the same BV or already theirs. Often the other parent added them.

## Alternatives rejected

- **A leader approves each child.** It puts the work back on the leaders. The parent was approved when they joined, and the child gets no login.
- **Parents ask through the Requests page.** Same work, and a second kind of request to build.
- **Let children sign in.** They have no email account.

## Consequences

- **A wrong guardian link matters more:** it now shows that person the child's contact details. Leaders and admins link guardians, and the audit log records it.
- **One guardian per child.** The other parent sees the child once family links are built (M2).
- **If the parent isn't in the app,** a leader adds the child, as before.
- **The child stays in their BV if the parent moves to another.** C7 (BV moves) must decide whether children move too.
