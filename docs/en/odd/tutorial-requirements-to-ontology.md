# Tutorial: From Requirements to an Ontology

This tutorial walks through one loop of [ontology-driven development](what-is-odd.md) with a small meeting room booking system. You will write requirements with IDs, turn them into an Object Ontology, tag every element with the requirements it realizes, let the tools point out what is missing, review the result in the diagram, and check it with the `oont` CLI.

It takes about 30 minutes. You need VS Code with this extension. From step 7 on you also need the `oont` CLI. Install it from npm as described in the [CLI reference](../reference/cli.md#install).

The finished ontology is close to the bundled sample **Meeting Room Booking (Object Ontology)**, which you can open at any time with **ODD: Create Sample Ontology...** to compare.

## 0. Set up a folder

Create a folder named `room-booking` and open it in VS Code. You will create two files in it, and a third one in step 10:

| File | Contents |
| --- | --- |
| `requirements.md` | The requirements, each with an ID. |
| `room-booking.oont.yaml` | The ontology. The `.oont.yaml` suffix is what makes the extension and the CLI recognize it. |

## 1. Write the requirements with IDs

A company of about 30 people has three meeting rooms and books them in a shared spreadsheet. Double bookings and no-shows (rooms booked but never used) are the problems to solve.

Create `requirements.md` and give every requirement an ID. The IDs are what the ontology will point to.

```markdown
# Meeting room booking: requirements

| ID | Requirement |
| --- | --- |
| REQ-001 | Members book a room by giving a start time and an end time. |
| REQ-002 | Two bookings of the same room cannot overlap. |
| REQ-003 | A booking cannot have more attendees than the room's capacity. |
| REQ-004 | The person who made a booking can cancel it before it starts. |
| REQ-005 | Attendees check in within 15 minutes before or after the start time. |
| REQ-006 | A booking with no check-in 15 minutes after the start is released automatically, and the organizer is notified. |
| REQ-007 | Admins can suspend a room. A suspended room cannot be booked. |
```

Any ID works as long as it starts with a letter and uses only letters, digits, `_`, `-` and `.`, such as `REQ-001` or `US-12.3`.

## 2. Ask the questions the requirements leave open

Before writing YAML, read the requirements and ask the questions from [What Is ODD?](what-is-odd.md#from-requirements-to-an-ontology): identity, lifecycle, cardinality, permissions, exceptions. For this system, these came up, and the business answered:

| Question | Answer | Effect on the ontology |
| --- | --- | --- |
| Are a "booking" and "using the room" different things? | No. Use the booking's status: reserved, in use, cancelled, released. | One object type `Booking` with a `status` property. |
| Are cancelled and released bookings deleted? | No. They are kept for no-show analysis. | Cancelling is a `modifyObject` rule, not `deleteObject`. |
| Can one booking hold several rooms? | No. | The link from Booking to Room has cardinality `one`. |
| Are attendees other than the organizer recorded? | Only their number. | An `attendees` integer, no link to members. |

Write the answers down, for example under the requirements table. They are the reasons behind the ontology.

## 3. Extract object types, links and actions

Go through the requirements and map what you find:

| In the requirements | Becomes | Here |
| --- | --- | --- |
| Things (nouns) | Object types | `Member`, `Room`, `Booking` |
| Their properties | Properties | `capacity`, `startsAt`, `status`, ... |
| Relationships | Link types | `bookingRoom` (a booking holds one room), `bookingOrganizer` (a booking has one organizer) |
| Operations (verbs) | Action types | `reserveRoom`, `cancelBooking`, ... |
| Rules | Validations | "Attendees must not exceed the room capacity." |

For example, REQ-001 and REQ-002 become an action with parameters, the rules it applies, and the conditions that must hold:

```yaml
reserveRoom:
  parameters:
    room: { type: objectRef, objectType: Room, required: true }
    startsAt: { type: timestamp, required: true }
    # ...
  rules:
    - op: createObject
      objectType: Booking
      # ...
  validations:
    - description: No other reserved or in-use booking of the same room may overlap.
```

Start small. In this step, cover the booking itself (REQ-001 to REQ-004 and REQ-007) and leave check-in and no-shows for later. The tools will remind you.

## 4. Add the requirements registry and references

Now connect the ontology to the requirements. There are two parts:

- A **registry** at the top level, `requirements:`, lists every requirement ID with a short title. A plain string is the title. The mapping form can also say where the full text lives (`source`).
- A **reference**, `requirements: [ID, ...]`, on an object type, interface, link type, action type or validation says "this element realizes these requirements".

Create `room-booking.oont.yaml` with this content. The line numbers in the outputs later in this tutorial match this file exactly.

```yaml
objectOntology: 1
exprLanguage: cel
name: Meeting Room Booking
description: Book meeting rooms without double bookings or no-shows.

requirements:
  REQ-001: { title: Members can book a room for a time range, source: requirements.md }
  REQ-002: No overlapping bookings for the same room
  REQ-003: Attendees must not exceed the room capacity
  REQ-004: The organizer can cancel before the start time
  REQ-005: Check in within 15 minutes of the start time
  REQ-006: Release no-shows after 15 minutes and notify the organizer
  REQ-007: Admins can suspend a room; suspended rooms cannot be booked

objectTypes:
  Member:
    displayName: Member
    primaryKey: memberId
    titleProperty: name
    properties:
      memberId: string
      name: string
      role: { type: string, enum: [staff, admin] }

  Room:
    displayName: Meeting room
    requirements: [REQ-003, REQ-007]
    primaryKey: roomId
    titleProperty: name
    properties:
      roomId: string
      name: string
      capacity: { type: integer, description: Maximum number of attendees. }
      status: { type: string, enum: [active, suspended] }

  Booking:
    displayName: Booking
    description: Cancelled bookings are kept, not deleted.
    requirements: [REQ-001, REQ-004]
    primaryKey: bookingId
    titleProperty: bookingId
    properties:
      bookingId: string
      startsAt: timestamp
      endsAt: timestamp
      attendees: integer
      status: { type: string, enum: [reserved, inUse, cancelled, released] }

linkTypes:
  bookingRoom:
    from: { objectType: Booking, name: room, cardinality: one }
    to: { objectType: Room, name: bookings, cardinality: many }
  bookingOrganizer:
    from: { objectType: Booking, name: organizer, cardinality: one }
    to: { objectType: Member, name: bookings, cardinality: many }

actionTypes:
  reserveRoom:
    displayName: Reserve room
    requirements: [REQ-001, REQ-002, REQ-003, REQ-007]
    parameters:
      bookingId: { type: string, required: true }
      room: { type: objectRef, objectType: Room, required: true }
      organizer: { type: objectRef, objectType: Member, required: true }
      startsAt: { type: timestamp, required: true }
      endsAt: { type: timestamp, required: true }
      attendees: { type: integer, required: true }
    rules:
      - op: createObject
        objectType: Booking
        set: { bookingId: $bookingId, startsAt: $startsAt, endsAt: $endsAt, attendees: $attendees, status: reserved }
      - { op: createLink, linkType: bookingRoom, from: bookingId, to: room }
      - { op: createLink, linkType: bookingOrganizer, from: bookingId, to: organizer }
    validations:
      - description: The room must not be suspended.
        requirements: [REQ-007]
        expr: "room.status == 'active'"
      - description: Attendees must not exceed the room capacity.
        requirements: [REQ-003]
        expr: "attendees <= room.capacity"
      - description: No other reserved or in-use booking of the same room may overlap.
        requirements: [REQ-002]
        expr: "!room.bookings.exists(b, b.status in ['reserved', 'inUse'] && b.startsAt < endsAt && startsAt < b.endsAt)"

  cancelBooking:
    displayName: Cancel booking
    requirements: [REQ-004]
    parameters:
      booking: { type: objectRef, objectType: Booking, required: true }
      requestedBy: { type: objectRef, objectType: Member, required: true }
    rules:
      - { op: modifyObject, objectType: Booking, object: booking, set: { status: cancelled } }
    validations:
      - description: Only the organizer can cancel.
        expr: "booking.organizer == requestedBy"
      - description: Only a reserved booking that has not started can be cancelled.
        expr: "booking.status == 'reserved' && now < booking.startsAt"
```

A few things to notice:

- `Room` references REQ-003 (capacity) and REQ-007 (suspension) because it holds the properties those rules need.
- The validations of `reserveRoom` each reference the one requirement they enforce. A validation's references are counted on their own; they are not inherited from the action.
- Properties use the shorthand `memberId: string` where nothing else is needed.
- `exprLanguage: cel` makes the tools check every `expr`: a misspelled property, or a comparison of a date with a number, is an error. See [Expressions](../reference/object-ontology-format.md#expressions).

## 5. Let the Problems panel point out what is missing

Open the Problems panel (`Cmd+Shift+M` / `Ctrl+Shift+M`). It shows two warnings on the registry (and one info, which step 7 comes back to):

```text
Requirement "REQ-005" is not referenced by any element.
Requirement "REQ-006" is not referenced by any element.
```

This is `requirement-unreferenced`. It is not a mistake in the file; it is your to-do list. No element realizes check-in or no-show release yet.

Now make a typo on purpose. In `cancelBooking`, change `requirements: [REQ-004]` to `requirements: [REQ-04]`. An error appears on that ID:

```text
Requirement "REQ-04" is not defined in requirements.
```

This is `requirement-undefined`: the reference does not match any ID in the registry. Change it back to `REQ-004`, and the error goes away.

Other requirement diagnostics catch duplicate IDs in one list, IDs with invalid characters, registry entries without a title, and references in a file that has no registry. They are all listed in the [format reference](../reference/object-ontology-format.md#requirement-diagnostics).

## 6. Review in the diagram

Press `Cmd+Alt+O` / `Ctrl+Alt+O` to open the diagram. This is what you walk through with the business.

- **Object types and links.** Member, Meeting room and Booking appear as boxes. The two links show **N:1** badges: many bookings per room, one room per booking. Check the cardinality against the answers from step 2.
- **Inspector.** Click **Meeting room**. The Inspector lists its properties, links and a **Requirements** section:

  ```text
  REQ-003 Attendees must not exceed the room capacity
  REQ-007 Admins can suspend a room; suspended rooms cannot be booked
  ```

  Ask the business: "Is this everything the room needs for these requirements?"
- **Actions panel.** Click **Actions** in the toolbar and select **Reserve room**. You see its parameters, effects, the conditions under **Rejected unless** with their requirement IDs in brackets, and a **Requirements** section. The object types the action touches are outlined on the diagram.
- **SPARQL.** Click **SPARQL**, choose **9. Requirements and the elements that realize them** from **Examples:**, and run it. You get one row per requirement and element. REQ-005 and REQ-006 appear with no element, which matches the warnings.

Record the questions and answers from the review. If the review changes a concept, change the ontology first.

## 7. Check it with the CLI

The same checks run outside VS Code. In a terminal in the `room-booking` folder (with `oont` set up as in the [CLI reference](../reference/cli.md#install)):

```text
$ oont validate room-booking.oont.yaml
room-booking.oont.yaml:11:3: warning: Requirement "REQ-005" is not referenced by any element. [requirement-unreferenced]
room-booking.oont.yaml:12:3: warning: Requirement "REQ-006" is not referenced by any element. [requirement-unreferenced]
room-booking.oont.yaml:47:37: info: No action sets Booking.status to inUse or released, and no example has them. [enum-value-unreachable]
1 file checked: 0 errors, 2 warnings, 1 info
```

The `info` line is not a problem: nothing can make a booking `inUse` or `released` yet, which belongs to the same two requirements. Info never fails.

The exit code is 0, because warnings alone do not fail. With `--strict`, warnings fail too, and the exit code is 1. Use that in CI when every requirement must be covered before merging.

```text
$ oont validate room-booking.oont.yaml --strict
room-booking.oont.yaml:11:3: warning: Requirement "REQ-005" is not referenced by any element. [requirement-unreferenced]
room-booking.oont.yaml:12:3: warning: Requirement "REQ-006" is not referenced by any element. [requirement-unreferenced]
room-booking.oont.yaml:47:37: info: No action sets Booking.status to inUse or released, and no example has them. [enum-value-unreachable]
1 file checked: 0 errors, 2 warnings, 1 info
$ echo $?
1
```

Now work through the to-do list. Add these two actions at the end of the file, under `actionTypes:`:

```yaml
  checkIn:
    displayName: Check in
    requirements: [REQ-005]
    parameters:
      booking: { type: objectRef, objectType: Booking, required: true }
    rules:
      - { op: modifyObject, objectType: Booking, object: booking, set: { status: inUse } }
    validations:
      - description: Check-in must be within 15 minutes before or after the start time.
        expr: "booking.startsAt - duration('15m') <= now && now <= booking.startsAt + duration('15m')"

  releaseNoShow:
    displayName: Release no-show booking
    description: Run by the system every minute.
    requirements: [REQ-006]
    trigger: { kind: schedule, description: Every minute. }
    callers: [system]
    parameters:
      booking: { type: objectRef, objectType: Booking, required: true }
    rules:
      - { op: modifyObject, objectType: Booking, object: booking, set: { status: released } }
    sideEffects:
      - Notify the organizer that the booking was released.
```

`trigger` says that the system runs this action, not a user: `kind: schedule` for set times or intervals, `kind: event` for when something happens. Action types without it are run by a user or an agent. See [Trigger](../reference/object-ontology-format.md#trigger). [`callers: [system]`](../reference/object-ontology-format.md#callers) keeps the action out of the tools for AI agents; `trigger` alone does not.

Validate again:

```text
$ oont validate room-booking.oont.yaml --strict
1 file checked: 0 errors, 0 warnings
```

Every requirement is now realized by at least one element. Export the summary that an AI agent would get as context:

```text
$ oont export summary room-booking.oont.yaml
```

Here is an excerpt of the output:

```markdown
# Ontology: Meeting Room Booking

Book meeting rooms without double bookings or no-shows.

Use these exact API names. Objects are identified by their type's primary key.
Only the actions listed below may change data; everything else is read-only.
Expressions are written in CEL.

## Object types

### Member
Properties:
  - memberId: string (primary key)
  - name: string
  - role: string (one of: staff | admin)

### Room ("Meeting room")
Requirements: REQ-003, REQ-007
Properties:
  - roomId: string (primary key)
  - name: string
  - capacity: integer — Maximum number of attendees.
  - status: string (one of: active | suspended)

...

## Actions (the only allowed writes)

### reserveRoom ("Reserve room")
Requirements: REQ-001, REQ-002, REQ-003, REQ-007
Parameters:
  - bookingId: string, required
  - room: Room (by primary key), required
  - organizer: Member (by primary key), required
  - startsAt: timestamp, required
  - endsAt: timestamp, required
  - attendees: integer, required
Effects:
  - createObject Booking (sets bookingId = $bookingId, startsAt = $startsAt, endsAt = $endsAt, attendees = $attendees, status = reserved)
  - createLink bookingRoom (Booking $bookingId → Room $room)
  - createLink bookingOrganizer (Booking $bookingId → Member $organizer)
Rejected unless:
  - The room must not be suspended. (requirements: REQ-007)
    expr: room.status == 'active'
  - Attendees must not exceed the room capacity. (requirements: REQ-003)
    expr: attendees <= room.capacity
  - No other reserved or in-use booking of the same room may overlap. (requirements: REQ-002)
    expr: !room.bookings.exists(b, b.status in ['reserved', 'inUse'] && b.startsAt < endsAt && startsAt < b.endsAt)

...

## Requirements
- REQ-001: Members can book a room for a time range — realized by object type Booking, action reserveRoom
- REQ-002: No overlapping bookings for the same room — realized by action reserveRoom, a validation of action reserveRoom
- REQ-003: Attendees must not exceed the room capacity — realized by object type Room, action reserveRoom, a validation of action reserveRoom
- REQ-004: The organizer can cancel before the start time — realized by object type Booking, action cancelBooking
- REQ-005: Check in within 15 minutes of the start time — realized by action checkIn
- REQ-006: Release no-shows after 15 minutes and notify the organizer — realized by action releaseNoShow
- REQ-007: Admins can suspend a room; suspended rooms cannot be booked — realized by object type Room, action reserveRoom, a validation of action reserveRoom
```

Each element with references carries a `Requirements:` line, and the `## Requirements` section shows which elements realize each requirement. An agent that implements `cancelBooking` can see that it serves REQ-004, and a reviewer can see at a glance what a change to REQ-007 affects.

To serve the actions as agent tools, export them as well:

```sh
oont export tools room-booking.oont.yaml -o room-booking.tools.json
```

[Tutorial 6](../ai/tutorial-6-object-ontology-ai-agents.md) and [Tutorial 8](../ai/tutorial-8-claude-code-object-ontology.md) show how to use these files with an AI agent.

## 8. Write examples of what passes and what is refused

A condition can be written correctly and still say the wrong thing. Examples find that, and people who do not read expressions can check them.

Give the capacity condition of `reserveRoom` a short name:

```yaml
      - id: capacity
        description: Attendees must not exceed the room capacity.
        requirements: [REQ-003]
        expr: "attendees <= room.capacity"
```

Under `requirements:` of `reserveRoom`, add two examples: the last number that passes, and the first one that does not. `exampleDefaults` holds what they have in common.

```yaml
    exampleDefaults:
      input: { bookingId: B-1, room: R-A, organizer: U-01, startsAt: "2026-11-20T10:00:00+09:00", endsAt: "2026-11-20T11:00:00+09:00" }
    examples:
      - { name: Exactly as many people as seats, input: { attendees: 4 }, expect: accepted }
      - { name: One person more than seats, input: { attendees: 5 }, expect: { rejectedBy: [capacity] } }
```

The examples need some data. Add it at the end of the file:

```yaml
objects:
  Member:
    - { memberId: U-01, name: Sato, role: staff }
  Room:
    - { roomId: R-A, name: Room A, capacity: 4, status: active }
```

`oont validate` now runs the examples through the expressions:

```text
$ oont validate room-booking.oont.yaml
room-booking.oont.yaml:63:5: info: No example of reserveRoom is rejected by "The room must not be suspended.", "No other reserved or in-use booking of the same room may overlap.". [validation-example-missing]
1 file checked: 0 errors, 0 warnings, 1 info
```

The info names the conditions that have no example yet. Now change `<=` in the capacity condition to `<`, and validate again. Among the lines is this one:

```text
room-booking.oont.yaml:64:83: error: Example "Exactly as many people as seats" expects accepted, but capacity is false: attendees < room.capacity (attendees = 4, room.capacity = 4). [example-mismatch]
```

The expression is still valid, but it refuses a full room. Change it back to `<=`. The result to expect has to come from the requirement: if you copy it from the expression, the two agree even when both are wrong.

You can run the same examples against your own code: see [`oont export cases`](../reference/cli.md#oont-export-cases).

## 9. Say in which states each action can run

A cancelled booking should not be checked in. Is that written anywhere? Under `requirements:` of `cancelBooking`, `checkIn` and `releaseNoShow`, add the state in which each of them can run:

```yaml
    allowedFrom: { booking: { status: [reserved] } }
```

`allowedFrom` rejects nothing by itself. It says what the conditions are supposed to enforce, and `oont validate` compares the two:

```text
$ oont validate room-booking.oont.yaml
room-booking.oont.yaml:63:5: info: No example of reserveRoom is rejected by "The room must not be suspended.", "No other reserved or in-use booking of the same room may overlap.". [validation-example-missing]
room-booking.oont.yaml:109:31: warning: allowedFrom of checkIn does not name booking.status "inUse" or "cancelled" or "released", but no validation always rejects it. [allowed-from-mismatch]
room-booking.oont.yaml:122:31: warning: allowedFrom of releaseNoShow does not name booking.status "inUse" or "cancelled" or "released", but no validation always rejects it. [allowed-from-mismatch]
1 file checked: 0 errors, 2 warnings, 1 info
```

`cancelBooking` is fine, but the other two would accept a cancelled booking. Add the missing condition to the `validations:` of `checkIn`:

```yaml
      - description: Only a reserved booking can be checked in.
        expr: "booking.status == 'reserved'"
```

`releaseNoShow` has no conditions at all. Add them above its `sideEffects:`:

```yaml
    validations:
      - description: Only a reserved booking that is 15 minutes past its start can be released.
        expr: "booking.status == 'reserved' && now - booking.startsAt >= duration('15m')"
```

The warnings are gone. Now draw the states:

```text
$ oont export states room-booking.oont.yaml
stateDiagram-v2
  %% Booking.status
  [*] --> reserved: reserveRoom
  reserved --> cancelled: cancelBooking
  reserved --> inUse: checkIn
  reserved --> released: releaseNoShow
  %% No action leaves: inUse, cancelled, released
```

The info about missing examples still goes to standard error. GitHub shows this text as a diagram inside a `mermaid` code block. Go through the last line with the business: is each of these really an end? Nothing says how a booking ends once the room is in use. If that matters, it is the next requirement.

## 10. Ask the same questions after every change

You have just learned that nothing changes a booking after the check-in. That is true today. Write the question down in `room-booking.questions.yaml`, so that you notice when it is no longer true:

```yaml
ontologyQuestions: 1
ontology: room-booking.oont.yaml
questions:
  changesInUse:
    ask: Which actions can still change a booking after the check-in?
    find: actionTypes
    where: { modifies: Booking, allowedFrom: { Booking.status: [inUse] } }
```

```text
$ oont questions room-booking.questions.yaml
changesInUse: Which actions can still change a booking after the check-in?
  no answer yet
  After a person has checked the answer, write:
    expect: []

1 question: 0 unchanged, 1 without an answer
```

The answer is "none", as in the state diagram. You have checked it, so add `expect: []` under `where:`. The command now says `1 question: 1 unchanged`.

Later, a new requirement comes: a meeting that ends early should give the room back. Add `REQ-008: A booking that is in use can be ended early` to the registry, and the action to `actionTypes:`:

```yaml
  endBooking:
    displayName: End booking
    requirements: [REQ-008]
    allowedFrom: { booking: { status: [inUse] } }
    parameters:
      booking: { type: objectRef, objectType: Booking, required: true }
    rules:
      - { op: modifyObject, objectType: Booking, object: booking, set: { status: released } }
    validations:
      - description: Only a booking that is in use can be ended.
        expr: "booking.status == 'inUse'"
```

`oont validate` has no complaint, because the change is correct. The question still stops you:

```text
$ oont questions room-booking.questions.yaml
changesInUse: Which actions can still change a booking after the check-in?
  new       endBooking
  After a person has checked them, write:
    expect: [endBooking]

1 question: 0 unchanged, 1 different
```

The exit code is 1. Ask the business: may anybody end a booking of somebody else? This action does not say who. Write the new answer only after you have looked. If you work with an AI agent, it should show you this difference and wait. See [`oont questions`](../reference/cli.md#oont-questions).

## 11. Compare with the sample

Open **ODD: Create Sample Ontology...** → **Meeting Room Booking (Object Ontology)**. The sample covers the first seven requirements and goes further: `suspendRoom` as its own action, `from: actor` on the person who cancels, `reversible` and `approval`, a check that the end time is after the start time, `checkedInAt` on Booking, examples for every condition, `allowedFrom` on reserving too (the room must be active), an `x-retention` note, example objects, and three questions in [`room-booking.questions.yaml`](../../../packages/vscode/samples/room-booking.questions.yaml). Its `REQ-008` is a different one from yours (another admin approves suspending a room), and it has no `endBooking`. Its requirement titles are written in Japanese. Run the same checks on it after saving it as `room-booking-sample.oont.yaml`.

## What you did

- Gave every requirement an ID and answered the open questions before writing YAML.
- Turned requirements into object types, links, actions and validations.
- Connected every element to its requirements, and let `requirement-unreferenced` show what was still missing and `requirement-undefined` catch a typo.
- Reviewed the result in the diagram, Inspector, Actions panel and SPARQL.
- Wrote examples, and let them find a wrong condition.
- Wrote the states in which each action can run, and found two actions that did not check them.
- Wrote down a question, and noticed when a correct change gave it another answer.
- Checked it with `oont validate` and produced the agent context with `oont export summary`.

## Next steps

- [Object Ontology Format Reference](../reference/object-ontology-format.md): every field in one place.
- [CLI Reference](../reference/cli.md): options, exit codes and CI.
- [Tutorial 6: Object Ontology × AI Agents](../ai/tutorial-6-object-ontology-ai-agents.md): turn the actions into agent tools.
- [Dragon Roost Grimoire](https://yaggytter.github.io/vscode-ontology-driven-development/games/odd/ryusha-grimoire.html): play the same loop as a browser game, with a dragon flight booking that changes over six chapters.
