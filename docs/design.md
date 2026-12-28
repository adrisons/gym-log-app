# Design criteria

The written criteria behind every interface decision in **gym-log**. This
document explains *why* and *what*; the *how* (concrete values, components,
implementation) belongs to a later technical phase and its own design-token
artifact. Nothing here names a framework, a library, or a file format —
those are technical decisions, out of scope for this document.

**Binding for agents.** Read this before proposing any screen, flow, or
visual treatment. Two rules override personal taste:

1. **No hardcoded values.** Colors, radii, durations, easings and spacing
   are decisions, named and centralized as design tokens (see
   `docs/development-principles.md` §5) — never repeated as literals at the
   point of use.
2. **Never say "smooth" or "nice".** Every motion or spacing decision names
   what it is trying to achieve in concrete, reviewable terms — a duration
   category, a specific easing behavior, a specific spacing role — not a
   vague adjective.

---

## 1. Product character

A personal training diary. The interface is a **fast, honest logbook**: it
gets out of the way while the user is mid-set, and it never asks for more
attention than logging a number requires. Not a dashboard, not a coach, not
a social feed.

Five adjectives to resolve arguments: **immediate, sturdy, legible, calm,
honest.**

"Immediate" means every interaction the user performs while training
responds instantly and visibly, with nothing waiting on confirmation.
"Sturdy" means the interface tolerates a rushed, imprecise, one-handed tap
without punishing the user for it — generous targets, forgiving defaults,
nothing that requires precision under fatigue. "Honest" means the app never
dresses up a number: no artificial encouragement, no alarm colors on body
data, no invented confidence in an estimate the data doesn't support (see
`docs/requirements.md` §5.7 on data sufficiency — a chart or insight that
lacks enough data says so plainly instead of guessing).

### 1.1 Brand tone — how the app talks

The app is a **quiet training partner who states facts**, not a coach with
opinions and not a scoreboard with a personality. Every string in the
interface follows these:

- **Second person, present tense, plain words.** "Choose an exercise," not
  "Exercise selection required." "No trend yet — three more sessions to
  see it," not "Insufficient data for analysis."
- **Short.** A label is one to three words; a description is one sentence.
- **Never editorializing.** The app records what happened; it does not
  praise, warn, or judge. A personal record is stated as a fact ("Heaviest
  set yet"), never as congratulation with exclamation marks. **One narrowly
  bounded exception**: logging a workout is celebrated once with confetti
  shot from the button that saved it, gone within a second
  (`docs/requirements.md` FR-1, ADR-0025). It carries no number, streak, or
  comparison, never blocks or requires dismissal, and does not happen
  anywhere else in the app. It is a save confirmation, not encouragement, and
  the exception is this specific and this small on purpose — it does not open
  the door to praise or streaks elsewhere. The words "Session saved" are
  still announced to assistive technology, and under reduced motion (§4.3)
  they are shown in place of the confetti.
- **Errors state the fact, then the fix**, and never blame the user: "That
  set wasn't saved. Your other sets are safe," followed by what to try next.
  No technical codes in the sentence.
- **A problem with the data stays on screen until it is solved**, in one
  banner at the top with the button that solves it — never in a toast
  and never as a blank screen (ADR-0035).
- **Empty and below-threshold states name what's missing and stop** — "Log
  this exercise 3 more times to see its trend," never a blank space that
  looks broken.
- **Sentence case everywhere**, except short structural section labels.

### 1.2 Visual identity

- **Type**: two roles (ADR-0033). Manrope for titles, interface text and
  numbers, with tabular figures so columns don't jitter. Newsreader Light
  italic for the details around them: months, weekdays, column headings,
  units.
- **Icons**: line icons only, consistent stroke weight, on a fixed grid.
  Icons are never the only carrier of meaning — a state communicated by an
  icon is always also stated in a word (`docs/requirements.md` §7.4).
- **Color**: one chromatic accent, a fluorescent yellow, over slate
  blue-black (dark) or pale geyser grey (light). It fills primary actions and
  marks current selection. On a light ground it never carries text or a focus
  ring: accent text there is dark, over a yellow marker stroke (ADR-0033).
  Everything else is neutral. Status colors (success, warning, danger) are
  reserved for status and never reused decoratively — no chromatic "good/bad"
  coding of a training number.
- **Material**: glass for whatever floats over content (headers, menus,
  drawers, dialogs, cards), which also blurs what is behind it; filled
  actions are flat and opaque. The ground carries a static slate texture.
  Text contrast (§3.3) comes before both, and a reader who asks for reduced
  transparency gets solid surfaces.
- **Imagery**: none. No illustrations, no mascots, no stock photography —
  the interface is entirely typographic and numeric. Nothing competes with
  the number the user is trying to read at a glance.
- **Corners and edges**: every surface — structural (cards, panels) and
  interactive (buttons, the active input) alike — shares one rounded
  identity; "this is interactive" reads from weight, color and position,
  never from being the only rounded thing on an otherwise hard-edged
  screen. A control the user directly taps may round further toward a full
  pill where that reads as more clearly tappable (the confirm-style
  actions, the floating action); structural cards stay at the base radius.
  Superseded: the original identity's opposite convention (square
  structural surfaces, small radius reserved for interactive elements) —
  see the refinement note below.

**Visual identity, decided**: the concrete values realizing the criteria
above (palette, the two type roles, the corner-radius system) were chosen
through a design exploration and confirmed by the project owner; they live
as tokens in `src/presentation/design/tokens.css`/`tokens.ts`, never here
(§7). Section headings and primary titles use a heavier weight for
hierarchy — through weight, not through repetition or an uppercase
treatment.

**Refinement note (this pass)**: the original "Electric" identity (square
structural surfaces, all-caps headings) was revisited end-to-end through a
Claude Design canvas exploration and confirmed by the project owner as the
new reference to follow. What changed: corners moved from the
square/small-radius split to one rounded system (above); headings dropped
the uppercase treatment in favor of weight alone; the effort control
(FR-4) shows its 1–5 scale as a graduated intensity — 1–2 in the success
role, 3–4 in the warning role, 5 in the danger role — always alongside the
numeral (§3.3's rule that color never stands alone still holds; this is a
new use of the existing status roles, not a new role). The neutral scale itself moved from a cool gray to a warm, slightly
off-white/off-black cast in both themes — still meeting the same contrast
minimums (§3.3) — while the accent and status (danger/warning/success)
hues are unchanged. What did not change: the accent and status hues; the
two type roles; "no imagery, no illustrations" (only the §1.1 bounded
exception above); every rule in §2 through §6 below.

**Refinement note (ADR-0015)**: the same canvas exploration carried a
further pass over the logging screen's sets display — a two-column Reps/
Load table (headers, aligned values, one trailing action per row) in
place of the earlier one-line "x"-joined summary, and, for the common
Weight+Reps case with no effort tracked, a compact single-line add-set
row of plain numeric fields sharing the table's own columns, in place of
the reps wheel-picker. Every other load/volume/effort combination keeps
its existing stacked form and wheel unchanged — see ADR-0015 for the
exact scope.

**Refinement note (ADR-0019)**: the session detail screen's header drops
the app menu for a "⋮" workout menu (rename / delete); the compact add-set
row's Reps and Weight fields lose their boxes and read as table cells
(faint fill on hover, accent underline on focus) with the keyboard's Enter
key driving the form; and the closed-state "Add set" button becomes a
pair — "Add set" and "Duplicate last set" — side by side. See ADR-0019.

**Refinement note (ADR-0031)**: a session's and a block's title is edited
where it is, by tapping it (accent underline while editing), with no edit
button; a block's Move and Delete actions are only in its "⋮" menu.

**Refinement note (ADR-0020)**: the logging screen's "Log workout" pins to
the bottom edge while the user scrolls down and slides away on scroll up;
its header carries an Undo icon button; the tracked-fields editor is a
modal. The diary and exercises lists show a floating scroll-to-top button
for two seconds after each scroll (never at the top). Free-entry inputs
carry size limits (names 60 characters; weight and reps 999) so a value
can't break a row. See ADR-0020.

**Refinement note (ADR-0021)**: screens breathe more (wider margins, more
space between sections than within them), hierarchy is a fixed type scale
(screen title, section heading, card title, body, secondary, caption), and
diary cards show at most two lines of exercise names.

**Refinement note (ADR-0022)**: diary months are spelled out between two
rules and cards lead with the day of the month; a block's title pins while
its contents scroll, and the contents are framed in the accent (a use of
that role beyond primary actions and selection); every floating control sits
one shared distance above the home-indicator strip; a screen's primary
action over a list ("Log session", "New exercise") floats. Bounded exception
to §1.1: the diary and exercises lists close with one friendly,
training-related line.

**Refinement note (ADR-0023)**: a block's contents sit on a filled blue
(its own colour role), replacing ADR-0022's frame, and the block's name takes
the accent. On phones, every dialog and "⋮" menu is a drawer rising from the
bottom edge; wider screens keep centred dialogs and popovers. Every dialog
has a visible title, and editing is shown by a pencil icon.

**Refinement note (ADR-0024)**: scrolling the diary or the exercises list
brings out a handle on the right edge with a label beside it (the month, or
the initial letter); it can be dragged, and leaves shortly after the list
stops moving.

**Refinement note (ADR-0025)**: the block fill runs edge to edge with
straight corners; an orange highlight complements the accent; nothing behind
an open drawer scrolls; logging a workout is celebrated with confetti.

**Refinement note (ADR-0026)**: the session headers' Undo walks back every
change; "Select" under the search field turns cards into ringed toggles with
no other control; on phones a drawer reaches the bottom edge behind the
keyboard and may grow almost to the top.

**Refinement note (ADR-0027)**: the selection bar replaces "Select" at the
top of its list, pinned, in the shared card and button styles; a session's
Save/Discard bar leaves while a set is being edited, so only one pair of
save and cancel actions is on screen.

**Refinement note (ADR-0028)**: the accent is now a deep blue and the
highlight a vivid orange, and surfaces take a glass material. Screens scroll
under the header.

**Refinement note (ADR-0029)**: the session screens drop the blue block fill
and follow the diary: glass exercise cards at the same margins, under rounded
glass block titles. The page behind a dialog is only slightly blurred and
dimmed. Buttons take subtle gradients, and floating primary actions are
opaque.

**Refinement note (ADR-0030)**: each block is one tinted panel holding its
title and exercises, the title without a border of its own. The light theme
moves to blue-tinted neutrals, with cards lifted by a soft shadow.

**Refinement note (ADR-0034)**: a session's large title sits under the header
buttons, with its date as a line of text beneath it; only reps-and-weight sets
are typed on the line, and every other combination opens a dialog; effort is a
slider with a bubble naming the level; "Add set" and the line's check share
one yellow outline; icons are thin line glyphs (the menu two bare lines); a
list's search is a line over a hairline with a clear button and "Select" at
its end; a block's title is clear until something scrolls under it.

**Refinement note (ADR-0046)**: the app has its own icon, a yellow barbell on
the dark ground (artwork, not in-app imagery). The status bar and the browser's
own controls follow the theme. A tap area may reach past what is drawn to meet
the target size, and a screen's title takes focus on arrival.

---

**Refinement note (ADR-0037)**: Settings reads like the diary: marked italic
section headings, sections divided by hairlines, choices as pills, and the
space your data takes as a large figure under Storage. Figures stay tabular
inside controls. An empty diary shows today's date above its one line.

**Refinement note (ADR-0036)**: "Add set" starts from the last set and is the
only button under the sets; the block's and exercises' "⋮" take the accent in
one column; the light ground is nearly white; selecting rows moves nothing.

**Refinement note (ADR-0033)**: the "Pizarra" identity replaces the blue and
orange palette, the typefaces and the block panel; lists are divided by
hairlines, selected rows are filled, and the selection dock sits at the
bottom. Earlier notes above that mention those are history. The selection
dock has card corners, and its count, a lone figure rather than a column,
uses proportional figures so "11" does not read as "1 1".

**Refinement note (ADR-0038)**: Insights opens with a chart of trained days
and gives each kind of conclusion its own card; the progression screen takes
the session screen's large title and a back button.

**Refinement note (ADR-0039)**: the user picks a category's colour from six,
the one place where a hue is content rather than a role, so its tokens are named
by hue. Any two can be told apart in both themes, none is the accent's yellow,
and the category's name always goes with it. What few exercises need sits under
a collapsed "Advanced settings".

**Refinement note (ADR-0041)**: a category is chosen from buttons that show its
dot and name. A change that reaches beyond what is being edited says so in the
form, before Save. In a bulk form every field starts on "No change". The scroll
handle leaves after half a second, so it doesn't cover the content.

## 2. Design principles

**Legibility over density.** A gym is not an office: the reading distance,
the lighting, and the user's attention are all worse than at a desk. Given
a choice between fitting more on a screen and making what's there easier to
read at a glance, choose legibility.

**Defaults over decisions.** Every field that can be pre-filled from the
user's last relevant entry should be (`docs/requirements.md` FR-3) — the
interface's job during logging is to minimize decisions, not to present
options.

**One clear primary action per screen** during logging — the next thing to
tap should never be ambiguous. Secondary actions (edit, delete, reorder)
are present but visually quieter.

**Destructive actions read the same at every level.** Deleting a block or
an exercise entry is offered through the same affordance (a secondary,
visually quiet menu next to the thing it acts on) — a user who has found
it once at one of those two levels has found it at the other.
_(Amended, ADR-0015: a set is the one level that departs from this — its
row shows a bare trailing "×" instead of a menu, matching the sets
table's own one-icon-per-row footprint, with Edit reached by tapping the
row's values instead of a menu item. A single, dense list of sets per
exercise entry made the per-row menu read as one interaction too many
compared to the block/exercise level, where a menu holds several actions
(rename, move, delete) rather than one.)_

**Structure can be collapsed without being lost.** A block long enough to
push the next one off-screen can be collapsed to its header (name,
position, summary counts) and expanded again — the goal is a long session
staying scannable, never hiding data the user would otherwise have to
delete to regain legibility.

**No decoration that costs attention.** Motion, color, and imagery exist
only where they communicate state or guide focus. Anything ornamental that
does not serve legibility or feedback is cut.

---

## 3. Color

### 3.1 Token roles

Colors are declared as **roles**, never as hues, and consumed by role name
everywhere in the interface (`docs/requirements.md` §7.5: "Colours named by
role, never by hue"). The canonical set of roles, defined once a technical
implementation exists:

| Role | Purpose |
|---|---|
| Canvas | App background, lowest layer |
| Surface / surface-raised | Panels, cards, the active input row |
| Foreground / foreground-muted / foreground-subtle | Three text weights, no more |
| Border / border-strong | Hairline and region dividers |
| Accent / accent-foreground | Accent text, icons, selection |
| Accent fill / its foreground | Primary action and its label, the same in both themes |
| Accent mark | The marker stroke behind accent text in light |
| Highlight | Decorative outline of a secondary action, celebration |
| Selected / its foreground / muted | A row chosen in selection mode |
| Glass / glass-strong / edge / shine / shadow | The translucent material (ADR-0028); strong where text sits over moving content |
| Scrim | Lightly dims the page behind a dialog or drawer |
| Canvas glow (accent) | The faint wash behind the glass; carries no meaning |
| Slate texture | The ground's static grain; carries no meaning |
| Focus ring | Focus indication only, never decorative |
| Category (six) / no category | The user's own exercise categories and the grey for none; never used for anything else (ADR-0039) |
| Danger / warning / success | Status only, always paired with an icon or word |

No token exists for "encouragement" or "alarm" — every number in this app is
presented with the same neutral roles, per the "never editorializing"
principle in §1.1.

### 3.2 Light and dark

Both themes are first-class from the start, defined together, never one
derived automatically from the other after the fact. Neutrals stay
perceptually consistent between the two — the same role should read as the
"same idea" in both themes, just inverted in lightness. Every screen is
reviewed in both.

### 3.3 Contrast rules

- Body text and muted text both meet a standard minimum contrast against
  their own surface — "muted" reduces visual weight, never legibility.
- State is never encoded in color alone: effort, personal records, and
  errors always carry an icon or a word alongside any color
  (`docs/requirements.md` §7.4).

---

## 4. Motion

### 4.1 Purpose before polish

Motion exists to answer two questions: *did my tap register*, and *where
did that thing go*. Anything that doesn't answer one of those is
decoration, and decoration is cut on this screen — the logging flow does
not have attention to spend on it.

A small, fixed set of duration and easing categories is defined once
implementation begins (a quick category for press/hover feedback, a
standard category for panels and transitions, a deliberate category for
larger layout shifts) — never an ad hoc value chosen per component. The
one narrow exception is §1.1's own bounded save acknowledgement: its
celebration gets its own named duration, since it times a one-shot
lifecycle rather than a reusable transition — adding
another such category for anything else is exactly the ad-hoc-per-component
drift this rule exists to prevent.

### 4.2 Feedback is immediate

Every tap gives a visible response within the "quick" category — before
any write is confirmed, per the optimistic-update rule in
`docs/requirements.md` §7.1 ("the UI updates first, the write is confirmed
after"). A control that only reacts once a write completes is a bug, not a
style choice.

### 4.3 Reduced motion

A user's reduced-motion preference is honored everywhere, and honoring it
never removes information — a state that was communicated by movement is
still communicated some other way when motion is reduced
(`docs/requirements.md` §7.4).

### 4.4 No loading spinners on the logging path

Recording a set never shows a blocking loading state — writes are
optimistic (§4.2). Any place that genuinely waits on something slow (e.g. a
large import) shows progress, not an indefinite spinner.

### 4.5 Where motion is actually used

A concrete register, not an exhaustive one — each entry is chosen because
it answers one of §4.1's two questions, using the fixed duration/easing
categories, never an ad hoc value:

- **Press feedback** (*did my tap register*): every tappable control
  scales down slightly on press, quick-category duration, before any
  write confirms.
- **A newly-recorded set** (*where did that thing go*): the set's own
  summary line fades and settles into place on entry — plays once, for
  that one freshly-committed row, never for rows already on screen.
- **A block's collapse/expand** (*where did that content go*): animates to
  zero height rather than snapping, and stays reachable to nothing but
  sighted pointer/visual scanning while collapsed — a pending, not-yet-
  saved edit inside it must survive a mere visual fold, not just a
  navigation away.
- **Changing screens** (*where did that thing go*, for the screen itself):
  one rule, not one per screen — every screen's root fades and settles in
  on entry, standard-to-deliberate category, since it's a bigger shift
  than a button press.

All of the above are reduced-motion-guarded (§4.3) — the information each
one carries (a set was recorded, a block is collapsed, the route changed)
is already present without the motion, so turning it off loses nothing.
The concrete component/class mapping for each of these lives in the
technical implementation, not here.

---

## 5. Interaction states

Every interactive element ships all of the following states. An element
shipped with fewer is incomplete:

| State | Expectation |
|---|---|
| Rest | Default appearance |
| Hover | Available on pointer input only; never the sole way to discover an action |
| Active / pressed | Immediate, visible feedback |
| Focus-visible | A clear, consistent focus indicator, reachable by keyboard alone |
| Disabled | Reduced visual weight, and a stated reason wherever the reason isn't obvious |
| Loading | Used only where a wait is genuinely unavoidable (§4.4) |

- The whole app is reachable and operable without a pointer
  (`docs/requirements.md` §7.4).
- Nothing essential is revealed by hover only — every hover-revealed
  affordance has an equivalent that works on touch and keyboard.
- Hit targets are generous everywhere, and especially on the logging
  screen, which must stay usable one-handed and with sweaty hands
  (`docs/requirements.md` §7.4).

---

## 6. Layout and responsiveness

Both a narrow, one-handed phone layout and a wider layout are first-class
targets, reviewed together (`docs/requirements.md` §7.5). The logging
screen in particular is designed for one thumb: primary actions sit within
easy reach, and the layout never requires a two-handed gesture to record a
set.

Charts and lists that carry more information (progression, insights,
history) are allowed more density on a wider layout, but never at the cost
of legibility on the narrow one — content reflows and re-prioritizes rather
than shrinking past a readable size.

The logging form itself is reached from a floating action on the diary,
not a permanent slot in the primary navigation (`docs/requirements.md`
FR-1) — logging is instead the thing the user does *from* the diary, one
prominent tap away, so the navigation never carries a tab that sits idle
between sessions.

Primary navigation (ADR-0043, superseding an earlier always-visible bottom
tab bar) is a hamburger menu in a slim header at the top of every screen,
opening a short list of the destinations the user returns to repeatedly:
Diary, Insights, Exercises. Exercise search-by-catalogue stays reachable
(from a session's own logged exercises, and from Insights' cards) but no
longer occupies its own primary-nav entry — the diary's own search (FR-6)
now covers "find a session by exercise", which was that entry's most
common use. **(ADR-0012)** That same header also carries the current
screen's own title, to the left of the menu button — saving each screen
the vertical space its own heading row used to take — so the hamburger
button itself is the header's only fixed right-aligned element now, not
the whole header. A screen reached by drilling in from another (session
detail from the diary, so far) instead registers a back arrow to the left
of its title, replacing a floating close/back control of its own
**(ADR-0014)** — one consistent place for "leave this screen," in the
header every screen already has, rather than each screen inventing its
own placement.

Text wraps; it never scrolls sideways to be read.

---

## 7. From criteria to values

The flow from this document to a working interface is one-directional and
happens in a later technical phase:

```
design principles  →  this document (criteria in prose)  →  design tokens (named values)  →  components
```

- **One place.** Values live in the token file and the shared pieces built
  from them (headings, screen rhythm, header, buttons, fields, cards,
  lists, dialogs) in one shared stylesheet beside it (ADR-0021). A screen
  adds only what is particular to it.
- **Adding a new visual role** starts here — describe why it's needed —
  before any concrete value is chosen for it.
- **Changing a value** never changes the meaning of a role without this
  document being updated to match.
- The specific mechanism for defining and switching themes is a technical
  decision made when implementation begins; this document only requires
  that both themes exist from day one and that neither is treated as an
  afterthought.

---

## 8. Review checklist

- [ ] No literal color, spacing, duration, or radius value introduced
      outside a named token.
- [ ] All required interaction states present, including keyboard focus.
- [ ] Verified in both light and dark themes, and at a narrow, one-handed
      width.
- [ ] Reduced-motion path checked and loses no information.
- [ ] Status communicated by icon or word, not color alone.
- [ ] Body-composition figures carry no alarm color, target, or judgement.
- [ ] No loading state blocks the logging path.
- [ ] Copy follows §1.1: second person, present tense, no editorializing.
