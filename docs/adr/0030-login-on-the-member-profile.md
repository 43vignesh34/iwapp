# 0030. A login is shown on the member's profile, not in a separate Users list

- **Status:** Accepted
- **Date:** 2027-01-02
- **Changes:** ADR 0017 (the Users screens), ADR 0018 (where Disable and Enable are), master spec §2 and §7

## Context

Leaders and admins had two menu items, Members and Users. Once most members can sign in, the two lists look nearly the same, and the developer asked whether "member" and "user" still differ. They do: a child or an elderly member may have a profile and no login, and a login can be disabled while the member stays. But that is a detail of one person, not a second list of people.

## Decision

1. **The database keeps `person` and `app_user` apart.** Nothing changes there.
2. **The profile gets a Login card** for whoever may see the login: admins, and leaders with the member in their scope. It shows the login email, status and last sign-in, and has Add login, Disable and Enable. Members don't see it, as before.
3. **"Users" leaves the menu**, with its three pages.
4. **The member list takes over what the Users list did:** a login filter (no login, invited, active, disabled, admins), and search by login email.
5. **`GET /members/{id}/login`** returns the login, or `null` if there is none. The users module serves it, because it owns logins. `GET /users` and `GET /users/{id}` are removed, because nothing uses them any more.
6. **Who may do what is unchanged** (ADR 0017, 0018).
7. **Children are assumed to have no email account,** so they don't sign in. A leader or an admin keeps their profile. There is no age check on logins or account requests.

## Alternatives rejected

- **Keep both pages.** Two lists of the same people, and a person's details split across two screens.
- **Merge the two tables.** Members who never sign in would carry empty login columns, and disabling a login would change the person's own record.
- **Put the login inside `GET /members/{id}`.** The members module would have to read from the users module, which already depends on it, and every profile response would need one more masking rule.

## Consequences

- **The profile makes a second request** for the login, only for viewers who may see it.
- **A teenager with a Google account** can still ask for access like anyone else; whoever approves decides.
