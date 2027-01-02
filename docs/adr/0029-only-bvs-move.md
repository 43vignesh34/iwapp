# 0029. Only Bhakti Vrikshas move, never sectors

- **Status:** Accepted
- **Date:** 2027-01-02
- **Changes:** master spec §3 (Hierarchy) and §6 (Permissions), which said units can be moved

## Context

The master spec lets people "create, rename, move and archive units", without saying which kinds move. C1 built moving a BV to another sector, and left moving a whole sector to another circle for later. The PRD asks for neither. The developer questioned whether the app needs them at all.

## Decision

1. **A BV can move to another sector.** This stays as built (`POST /units/{id}/move`, ADR 0026).
2. **A sector never moves to another circle.** This is dropped, not postponed.
3. **Members moving between BVs (C7, ADR 0025) is not affected.**

## Alternatives rejected

- **Build sector moves too.** One action would change access for a whole branch of the tree, for something nobody has asked for.
- **Remove BV moves as well.** A BV created under the wrong sector would have to be archived and created again, its members added back, and its history split across two records. Removing it saves little: asking what to do with an emptied sector is needed for archiving too.

## Consequences

- **Code:** no change. The API already refuses to move anything but a BV (`ONLY_BV_MOVES`).
- **A sector created under the wrong circle** is replaced: create a new sector in the right circle, move its BVs there one by one, and archive the old one when the app asks. Until the old one is archived, the new sector needs a different name and a different leader (ADR 0026).
