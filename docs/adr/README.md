# Architecture Decision Records

Each ADR records one decision: the context, what we decided and what follows from it. The format is short [MADR](https://adr.github.io/madr/). ADRs are never edited after acceptance. To change a decision, write a new ADR that supersedes the old one.

| #                                                   | Decision                                                               | Status   |
| --------------------------------------------------- | ---------------------------------------------------------------------- | -------- |
| [0001](0001-modular-monolith.md)                    | Modular monolith                                                       | Accepted |
| [0002](0002-postgres-only.md)                       | Postgres only; Neo4j deferred                                          | Accepted |
| [0003](0003-google-sign-in-only.md)                 | Google sign-in only                                                    | Accepted |
| [0004](0004-free-tier-hosting.md)                   | Free-tier hosting                                                      | Accepted |
| [0005](0005-public-repository.md)                   | Public repository                                                      | Accepted |
| [0006](0006-m0-scope-decisions.md)                  | M0 scope adjustments                                                   | Accepted |
| [0007](0007-typescript-6.md)                        | Stay on TypeScript 6.0 for now                                         | Accepted |
| [0008](0008-node-native-typescript.md)              | Node built-in TypeScript type stripping                                | Accepted |
| [0009](0009-table-conventions.md)                   | Table conventions and their exceptions                                 | Accepted |
| [0010](0010-session-design.md)                      | Session design: JWT plus per-request session check                     | Accepted |
| [0011](0011-authorization-design.md)                | Authorisation: pure policy, per-request scope, permission matrix       | Accepted |
| [0012](0012-members-api-conventions.md)             | Members API conventions (pagination, If-Match, 403, phones)            | Accepted |
| [0013](0013-hierarchy-leadership.md)                | Hierarchy: Circle → Sector → BV, and leadership posts                  | Accepted |
| [0014](0014-brand-look-and-assets.md)               | ISKCON Whitefield look and feel, swappable brand assets                | Accepted |
| [0015](0015-units-screen-and-leader-edits.md)       | Units open to all (basic details), one BV (Q3), leader edits (Q2)      | Accepted |
| [0016](0016-leader-required.md)                     | Every level has a leader: deferred constraint triggers                 | Accepted |
| [0017](0017-admin-users-decisions.md)               | Admin → Users: leaders add logins in scope; only admins grant admin    | Accepted |
| [0018](0018-disable-user.md)                        | Disabling a login: leaders in scope, never yourself, admins for admins | Accepted |
| [0019](0019-idempotency-key.md)                     | Idempotency-Key: optional, per user, stored in Postgres for 24 hours   | Accepted |
| [0020](0020-member-profile-fields.md)               | Full member profile fields, and who may change which                   | Accepted |
| [0021](0021-create-and-archive-members.md)          | Adding and archiving members                                           | Accepted |
| [0022](0022-typo-tolerant-search-and-duplicates.md) | Typo-tolerant search and the duplicate check, with pg_trgm             | Accepted |
| [0023](0023-consent-and-visibility.md)              | Consent and field visibility                                           | Accepted |
| [0024](0024-minors-and-guardians.md)                | Minors and guardians                                                   | Accepted |
| [0025](0025-member-initiated-requests.md)           | Member-initiated requests: account, BV move, group join                | Accepted |
| [0026](0026-several-leaders-per-unit.md)            | Several leaders per unit, and who manages the hierarchy                | Accepted |
| [0027](0027-no-groups-only-the-gita-course.md)      | No groups: only the hierarchy and the Gita course                      | Accepted |
| [0028](0028-account-requests-first-version.md)      | Account requests: nothing is kept after a decline                      | Accepted |
| [0029](0029-only-bvs-move.md)                       | Only Bhakti Vrikshas move, never sectors                               | Accepted |
| [0030](0030-login-on-the-member-profile.md)         | A login is shown on the member's profile, not in a Users list          | Accepted |
| [0031](0031-parents-add-their-children.md)          | Parents add their own children                                         | Accepted |
