# Tasks: Speed, Shared Editing Logic and Safer Delivery

**Input**: [spec.md](./spec.md), [plan.md](./plan.md)

## US2 - Only tested versions are published

- [x] T001 [US2] Fix vulnerable dependencies in `package-lock.json`
- [x] T002 [US2] Build the storage test page only for e2e; assert its absence in `test/e2e/github-pages-base.spec.ts`
- [x] T003 [US2] Make `deploy.yml` depend on `ci.yml`; least permissions; pinned actions
- [x] T004 [P] [US2] Add `.github/dependabot.yml`
- [x] T005 [US2] Add `scripts/check-bundle-size.mjs` and its CI job (after T009)

## US3 - One set of editing rules

- [x] T006 [US3] Make `draft.ts` generic; add `exercise-references.ts`; use it in the store and the adapters
- [x] T007 [US3] Add `SessionBlocks` and `useSessionEdits`; use them in both screens
- [x] T008 [US3] Split the folder adapter into `file-system/`

## US1 - A long diary stays fast

- [x] T009 [US1] Lazy screens, with their tests
- [x] T010 [US1] Session cache, with its tests
- [x] T011 [US1] Growing, memoised diary list and deferred search, with their tests

## Polish

- [x] T012 Move review history out of code comments
- [x] T013 Update `docs/` (architecture, stack, testing) and measure before/after
