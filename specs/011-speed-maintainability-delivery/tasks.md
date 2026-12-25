# Tasks: Speed, Shared Editing Logic and Safer Delivery

**Input**: [spec.md](./spec.md), [plan.md](./plan.md)

## US2 - Only tested versions are published

- [ ] T001 [US2] Fix vulnerable dependencies in `package-lock.json`
- [ ] T002 [US2] Build the storage test page only for e2e; assert its absence in `test/e2e/github-pages-base.spec.ts`
- [ ] T003 [US2] Make `deploy.yml` depend on `ci.yml`; least permissions; pinned actions
- [ ] T004 [P] [US2] Add `.github/dependabot.yml`
- [ ] T005 [US2] Add `scripts/check-bundle-size.mjs` and its CI job (after T009)

## US3 - One set of editing rules

- [ ] T006 [US3] Make `draft.ts` generic; add `exercise-references.ts`; use it in the store and the adapters
- [ ] T007 [US3] Add `SessionBlocks` and `useSessionEdits`; use them in both screens
- [ ] T008 [US3] Split the folder adapter into `file-system/`

## US1 - A long diary stays fast

- [ ] T009 [US1] Lazy screens, with their tests
- [ ] T010 [US1] Session cache, with its tests
- [ ] T011 [US1] Growing, memoised diary list and deferred search, with their tests

## Polish

- [ ] T012 Move review history out of code comments
- [ ] T013 Update `docs/` (architecture, stack, testing) and measure before/after
