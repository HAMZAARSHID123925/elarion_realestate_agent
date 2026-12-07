# Phase 2 Stitch references

Project: [UnitRally](https://stitch.withgoogle.com/projects/6677561350982159393).
Existing design system reused: assets/6147309078329308419. No original Phase 1
screen or global design system was edited. Screen discovery returned an empty
inventory despite successful direct lookups; known references were verified directly.

| Preferred reference | Stitch screen ID | Local assets |
| --- | --- | --- |
| Residents directory and profile, refined | dd149ab410674d50b44137615aa128b3 | phase2-residents-reference.html / .png |
| Recorded ownership and household operations | a4bc186e2fed41d7ac972299894076f7 | phase2-household-reference.html / .png |
| Mobile people and household | cc19c890e1e945ff9d027ebbf3db678a | phase2-mobile-reference.html / .png |

The initial residents draft 02974ba102ad40f7831d1a4596622676 was superseded by
the refined variant, not used as a second implementation. Thus three preferred
concepts, four newly generated screen resources including the draft/refinement.
Original desktop dashboard reference remains 90dc8cfe68c1417b8d349bf039e2fb5a;
original mobile remains 9e3e40a98a154b51b2e686d6425ac745.

These are generated visual references, not founder policy approvals or executable
business specifications. The app preserves the existing exact design tokens.
Some generated markup uses additional surface colors or unsupported labels/actions;
these are not copied into operational logic. Export, legal-title claims, emergency
contact/verification dispatch, arbitrary counts and automatic unlink-on-archive
were excluded. App metrics derive from the selected synthetic state. The existing
dialog component is reused for forms; no standalone Stitch form for every state
is claimed. Downloads are preserved unchanged for review and excluded from code
formatting. Never execute the downloaded reference HTML as application code.
