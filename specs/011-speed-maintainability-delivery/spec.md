# Feature Specification: Speed on Long Diaries, Shared Editing Logic and Safer Delivery

**Feature Branch**: `claude/vibrant-franklin-v115yr`

**Created**: 2026-12-25

**Status**: Implemented — merged to main via PR [#63](https://github.com/adrisons/gym-log-app/pull/63)

**Input**: Items 8, 9 and 11 of [adrisons/gym-log-app#57](https://github.com/adrisons/gym-log-app/issues/57): "Deploy doesn't wait for tests; test page is published; outdated dependencies", "Everything loads up front; long diaries get slow", "Duplicated editing logic and very large files".

## Context *(mandatory)*

The app downloads every screen, chart library included, before showing the
diary, and the diary draws and re-filters every session at once. With 1,000
sessions on a slowed CPU the issue measured about 2.0 s to open the diary
(target: 1.5 s, `docs/requirements.md` §7.1) and about 230 ms per keystroke in
its search. The logging screen (spec 001) and the session screen (spec 004)
each carry their own copy of the same editing rules, and the folder storage
(spec 003) is one 1,222-line file. A push to `main` is published even when
its tests fail, together with a page that exists only for tests. This is v1
work (`docs/requirements.md` §9): no new capability, only how existing ones
perform, are built and are delivered.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - A long diary stays fast (Priority: P1)

Someone with years of sessions opens the diary, searches it and moves between
screens without waiting.

**Why this priority**: it is the only part the user feels, and it gets worse
with every session logged.

**Independent Test**: fill a diary with 1,000 sessions; open it, type in the
search and open Insights and come back.

**Acceptance Scenarios**:

1. **Given** 1,000 sessions, **When** the diary opens, **Then** the most recent sessions show first and the rest of the list completes by itself, without scrolling or tapping.
2. **Given** 1,000 sessions, **When** the user types in the search, **Then** each character shows at once and the list follows, showing exactly the sessions it showed before this change.
3. **Given** the sessions were already read, **When** the user opens another screen that needs them, **Then** they are not read from storage again.
4. **Given** the sessions were already read, **When** a session is saved, deleted, imported or changed by an exercise merge or deletion, **Then** every screen opened afterwards shows the change.
5. **Given** the app is open in two tabs or windows, even side by side, **When** one of them changes a session, **Then** a screen opened afterwards in the other shows the change.
6. **Given** a first visit, **When** the diary opens, **Then** the progression, insights and settings screens, and the chart, have not delayed it.

---

### User Story 2 - Only tested versions are published (Priority: P1)

The owner merges to `main` and what reaches the user has passed every check
and contains only the app.

**Why this priority**: a broken release reaches the only copy of the app the
user has.

**Independent Test**: inspect the published output and the pipeline's order.

**Acceptance Scenarios**:

1. **Given** a push to `main`, or a manual redeploy, whose checks fail, **When** the pipeline runs, **Then** nothing is published.
2. **Given** a published version, **When** its files are listed, **Then** the storage test page and its script are not among them, nor in the offline copy.
3. **Given** a change that makes the first download larger than its limit, **When** its checks run, **Then** they fail and name the size and the limit.

---

### User Story 3 - One set of editing rules (Priority: P2)

A change to how blocks, exercises and sets are edited is made once and applies
to a new session and to a past one.

**Why this priority**: invisible to the user today; it prevents the two
screens from drifting apart.

**Independent Test**: every existing test of both screens and of the three
storage implementations passes without changing what it asserts.

**Acceptance Scenarios**:

1. **Given** a new session and a past one with the same content, **When** the same edit is made in both, **Then** both end up with the same content.
2. **Given** an exercise used in sessions and in the draft, **When** it is merged or deleted and every write succeeds, **Then** the result is the same in all three storage implementations.

### Edge Cases

- **Another tab changes the data**: it tells the others, which discard what they had read. This only avoids stale reads; it does not coordinate writes, which specs 003 and 004 leave out. _(Amended by ADR-0035: with a data folder, tabs now write one at a time.)_
- **Another program changes the folder while the app is in the background**: what was read before is discarded when the app comes back to the foreground.
- **No folder chosen yet**: choosing one can reveal sessions that were already in it, during any kind of save. Nothing read before a folder is chosen is reused.
- **A write overlaps a read, or another write**: what the read returned is not reused.
- **A write fails**: what was read before is discarded, since storage may be in either state.
- **A screen can't be downloaded** (connection lost during the first visit): a message says so and offers to reload; the rest of the app keeps working. The logging screen is never one of these, so the reload can't lose a set being typed.
- **Another tab installs a new version**: this one keeps working (spec 009 FR-004), because it fetched its remaining screens soon after opening.
- **Two quick pushes**: the older commit never replaces the newer one.
- **The search changes while the list is still completing**: the list starts again from its first matches. "No sessions match" depends on every session, not on those shown so far.
- **The scroll handle is used while the list is completing**: it covers the sessions shown so far, and the rest as they appear.
- **Select mode while the list is completing**: only sessions the user selected are deleted.

## Non-Goals *(mandatory)*

- Items 1–7 and 10 of the issue, and its comfort ideas.
- Any change to stored data, the schema version or the export format.
- Making merge or delete all-or-nothing in folder storage, or queueing its writes (issue item 4). It stays a known deviation from spec 003 FR-011; the code only moves.
- What a screen shows when storage can't be read (issue item 1), and keeping the scroll position when returning to the diary: both stay as they are.
- Splitting files other than the folder storage and the session screen.
- Major versions of dependencies, and TypeScript or ESLint beyond what `docs/stack.md` holds them at.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The progression, insights and settings screens MUST NOT be part of the first download. They are fetched in the background once the first screen is showing, or when opened if that comes first. The logging screen MUST be part of the first download: it is the critical path (constitution Principle II).
- **FR-002**: Every screen MUST work offline once the offline copy of the first visit is complete, as before (ADR-0002).
- **FR-003**: A screen that can't be loaded MUST show a message with a way to reload, keeping the header and navigation usable.
- **FR-004**: The diary MUST show its first sessions without waiting for the rest, and MUST complete the list without user action, so the scroll handle (ADR-0024) still reaches every session.
- **FR-005**: Typing in the diary search MUST NOT wait for the list, and MUST NOT recompute what did not change. Matching rules (FR-6) stay the same.
- **FR-006**: Sessions already read MUST be reused across screens until any write that can change sessions, including "Delete old data" and "Delete everything", or any case listed in Edge Cases. The copy lives in memory only and is rebuildable (Principle I).
- **FR-007**: Both editing screens MUST use the same rules and the same presentation for blocks, exercises and sets.
- **FR-008**: The three storage implementations MUST share the rules for merging and deleting an exercise.
- **FR-009**: The folder storage MUST be split by responsibility: files, migrations and recovery of interrupted imports.
- **FR-010**: Publishing, automatic or manual, MUST depend on every check passing on the same commit.
- **FR-011**: Pages that exist only for tests MUST NOT be part of a published build.
- **FR-012**: The checks MUST fail when the first download exceeds a recorded limit. The first download is every script and style the opening page needs before it can show the diary, compressed with gzip, except the external font stylesheet. The limit is the size reached by this change plus about 10%.
- **FR-013**: Known vulnerabilities with a fix inside the current major versions MUST be fixed, in development dependencies too, and updates MUST be proposed automatically from now on.
- **FR-014**: The pipeline MUST run with the least access each step needs, and third-party steps MUST be pinned to an exact revision.
- **FR-015**: Code comments MUST NOT carry review history; it belongs in the decision records.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: The first download (FR-012) is at least 35% smaller than before.
- **SC-002**: With 1,000 sessions, on the same machine with the CPU slowed 4×, the diary shows its first sessions in under 1.5 s and a typed character shows in under 100 ms.
- **SC-003**: No high or critical known vulnerability with a fix inside the current major versions remains.
- **SC-004**: No file of the folder storage, nor the session screen, exceeds 600 lines.

## Assumptions

- The owner's request in the issue approves the scope; no new library is introduced.
- The folder can also be changed by other programs. While the app stays in the foreground such a change may not show until it is left and reopened.
