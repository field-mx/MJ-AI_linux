# AI_Broker UI Bug Fixes Implementation Plan

> **For agentic workers:** Execute these tasks in this session using systematic-debugging, test-driven-development and verification-before-completion.

**Goal:** Fix the registration payload, order selection, notification preference and complete profile lists identified during the project reading.

**Architecture:** Keep the existing native DOM application and JSON backend. Test browser behavior against a disposable copy of the store, without sending email or changing production data.

**Tech Stack:** Native JavaScript, Node.js 24, Python standard library, Firefox WebDriver.

**Spec:** User request in this conversation: “你先把刚发现的漏洞修复了”; preceding findings define the scope.

## Global Constraints

- Preserve existing uncommitted changes and production data.
- Add no production dependencies; retain desktop and mobile behavior.
- Rebuild dist after source changes; verify the running service serves the build.
- Work in the existing checkout because it contains the live, uncommitted version the user asked to fix; do not commit unrelated work.

## Review Focus

- Verified, disabled form controls must still produce a complete registration payload.
- Multiple orders for the same demand must select distinct orders and rooms.
- Turning notifications off must hide the global reminder without destroying unread room state.
- Every profile section must expose records after the first six, including after switching sections.
- Authentication styles must not reduce contrast on workbench controls.

## Tasks

- [x] Add browser regressions in `scripts/test-ui-regressions.py`; reproduce all four failures before changing production code.
- [x] Fix registration serialization and order IDs in `src/app.js`; rerun their browser regressions.
- [x] Honor notification preference and implement expandable profile lists in `src/app.js`; rerun regressions, including account/section resets.
- [x] Scope authentication styles in `src/styles.css` and synchronize current layout/theme documentation in `design-system/ai/MASTER.md` and `pages/profile.md`.
- [x] Run browser regressions, existing image/file/control tests, syntax checks and build. Obtain an independent code review, address material findings, and verify production health and served assets.

## Progress

- Root causes traced in source: disabled code is omitted by FormData; order rows retain demand IDs; reminder ignores notificationsEnabled; list is sliced and view-all only scrolls.
- Runtime located at `/home/maxon/workspace/.runtime/node-v24.21.0-linux-x64/bin/node`; service runs under systemd in production mode on port 4173.
- Initial browser run reproduced registration, order IDs, notification gating, all three profile-list truncations and workbench text leakage (5 tests, 7 failing assertions/subtests).
- Independent review found an order-action event collision after adding mobile navigation. Added a regression, watched it fail, and restricted delegated order selection to `#demand-list [data-order-id]`.
- Final browser run: 7/7 passed, including mobile order advancement, expansion collapse, section changes and account changes. Registration tests inspect the real browser payload while stubbing only email-related endpoints; real SMTP delivery was not tested.
- Existing image-chat, file-chat and server-control regressions all passed. JavaScript syntax checks, build and `git diff --check` passed.
- Production health returned HTTP 200 with `ok=true`, `mode=production`; served index.html/app.js/styles.css matched both src and dist byte-for-byte. Static files are read on each request, so no restart was needed. Asset URLs now use v0.9.9.
- Business collection counts remained users=8, sellers=8, demands=5, rooms=3, messages=17, orders=0, portfolios=0. Existing uncommitted work was preserved.
