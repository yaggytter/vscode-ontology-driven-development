# Object Ontology Format Reference

This page describes every part of an Object Ontology file (`*.oont.yaml`) in one place: the sections, the fields each one accepts, requirement IDs, `x-` extension fields, and the diagnostics the tools report. For a guided introduction, start with [Your First Object Ontology](../learn/tutorial-5-object-ontology.md). For the ontology-driven development workflow, see [What Is Ontology-Driven Development?](../odd/what-is-odd.md).

The same rules apply in the VS Code extension and in the [`oont` CLI](cli.md). Both use the same core library.

## Files

| Item | Rule |
| --- | --- |
| File names | `*.oont.yaml`, `*.oont.yml` (YAML) or `*.oont.json` (JSON). Ordinary `.yaml` and `.json` files are not treated as Object Ontologies. |
| Untitled documents | A YAML or JSON document whose first key is `objectOntology` is recognized too. This is how a sample opened with **ODD: Create Sample Ontology...** works before you save it. |
| Version | `objectOntology: 1`. Requirement IDs and `x-` fields are optional additions to version 1, so files written before them still read unchanged. |
| Names | API names (the YAML keys of object types, properties, link types, link sides, interfaces, action types and parameters) match `^[A-Za-z][A-Za-z0-9_]*$`. They cannot contain `-`, so they never collide with `x-` fields. |
| Editing | YAML is the editing format. The diagram writes to YAML files and keeps comments. JSON files are view-only in the diagram. |

## Top-level fields

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `objectOntology` | `1` | Yes | Format version marker. Any other value is an error. |
| `name` | string | No | Name of the ontology. Used in exports. |
| `description` | string | No | What the ontology covers. |
| `namespace` | string | No | IRI used for the RDF projection. Must end in `#`, `/` or `:`. When omitted, the tools use `urn:object-ontology:<slug>#`, where `<slug>` is made from the ASCII letters and digits of `name`. Write it when `name` is in another script: "会議室予約" and "人事" would both get `urn:object-ontology:ontology#`. |
| `exprLanguage` | `cel` | No | The language of the `expr` of every validation. See [Expressions](#expressions). |
| `requirements` | mapping | No | The requirements registry: requirement ID → title. See [Requirements](#requirements). |
| `objectTypes` | mapping | No | Object types, keyed by API name. |
| `interfaces` | mapping | No | Interfaces, keyed by API name. |
| `linkTypes` | mapping | No | Link types, keyed by API name. |
| `actionTypes` | mapping | No | Action types, keyed by API name. |
| `objects` | mapping | No | Example objects, keyed by object type. |
| `x-*` | any | No | Extension fields. See [`x-` extension fields](#x--extension-fields). |

Unknown fields (other than `x-*`) are reported as warnings, with the list of fields that are allowed at that place. The file still loads.

## Object types

```yaml
objectTypes:
  Room:
    displayName: Meeting room
    description: A bookable meeting room.
    requirements: [REQ-003, REQ-007]
    primaryKey: roomId
    titleProperty: name
    properties:
      roomId: string
      name: string
      capacity: { type: integer, description: Maximum number of attendees. }
      status: { type: string, enum: [active, suspended] }
```

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `primaryKey` | API name | Yes | The property that identifies an object. Must be one of `properties`. |
| `titleProperty` | API name | No | The property shown as an object's title. Must be one of `properties`. |
| `displayName` | string | No | Human-readable name. Renaming in the diagram writes this field; the API name never changes. |
| `pluralDisplayName` | string | No | Plural form of `displayName`. |
| `description` | string | No | What the type means in the business. |
| `icon` | string | No | A short icon (up to 8 characters, such as an emoji) for the diagram. |
| `color` | string | No | Hex color for the diagram, such as `#3a7bd5`. Anything else is a warning. |
| `implements` | list of API names | No | Interfaces this type implements. The type must have every property the interface declares. |
| `properties` | mapping | No | Properties, keyed by API name. See [Properties](#properties). |
| `requirements` | list of IDs | No | Requirements this type realizes. |
| `renamedFrom` | API name | No | The name it had before. See [Renaming](#renaming). |
| `x-*` | any | No | Extension fields. |

## Properties

A property is written either as a type name (shorthand) or as a mapping.

```yaml
properties:
  roomId: string                                # shorthand
  tags: string[]                                # shorthand list
  capacity: { type: integer, unit: people }     # mapping
```

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `type` | string | Yes | `string`, `integer`, `decimal`, `double`, `boolean`, `date`, `timestamp` or `geopoint`. Append `[]` for a list, such as `string[]`. |
| `displayName` | string | No | Human-readable name. |
| `description` | string | No | Meaning of the property. |
| `unit` | string | No | Unit of measure, such as `JPY` or `minutes`. |
| `enum` | list | No | Allowed values. Meaningful on `string` properties only; elsewhere it is a warning. |
| `required` | boolean | No | Whether every object must have a value. |
| `generated` | boolean | No | `true` when the system makes the value as the object is created, such as a number it assigns or the time of creation. A rule then leaves the property out of `set`; setting it is a warning. Omitted says nothing. |
| `renamedFrom` | API name | No | The name it had before. See [Renaming](#renaming). |
| `x-*` | any | No | Extension fields (mapping form only). |

## Interfaces

An interface is a shared set of properties that several object types implement.

```yaml
interfaces:
  Trackable:
    displayName: Trackable
    properties:
      lastSeenAt: timestamp
objectTypes:
  Vehicle:
    implements: [Trackable]
    # ... Vehicle must also declare lastSeenAt
```

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `displayName` | string | No | Human-readable name. |
| `description` | string | No | Meaning of the interface. |
| `extends` | list of API names | No | Interfaces this interface extends. |
| `properties` | mapping | No | Properties, written as for object types. |
| `requirements` | list of IDs | No | Requirements this interface realizes. |
| `renamedFrom` | API name | No | The name it had before. See [Renaming](#renaming). |
| `x-*` | any | No | Extension fields. |

An interface and an object type cannot share a name.

## Link types

A link type is a named relationship with two sides.

```yaml
linkTypes:
  bookingRoom:
    displayName: Booked room
    from: { objectType: Booking, name: room, cardinality: one }
    to: { objectType: Room, name: bookings, cardinality: many }
```

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `from` | side | Yes | The side the link starts from. |
| `to` | side | Yes | The other side. |
| `displayName` | string | No | Human-readable name. |
| `description` | string | No | Meaning of the link. |
| `foreignKey` | `Type.property` | No | The property that stores the link, on one of the two object types, such as `Shipment.vehicleId`. |
| `requirements` | list of IDs | No | Requirements this link realizes. |
| `renamedFrom` | API name | No | The name it had before. See [Renaming](#renaming). |
| `x-*` | any | No | Extension fields. |

Each side (`from` and `to`) has these fields:

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `objectType` | API name | Yes | The object type on this side. |
| `name` | API name | Yes | What the link is called from this side's object type. It must not clash with a property or another link name on that type. |
| `cardinality` | `one` or `many` | No | How many objects of the other side one object of this side links to. Defaults to `many`. |
| `displayName` | string | No | Human-readable name of this side. |
| `x-*` | any | No | Extension fields. |

In the example, `cardinality: one` on the Booking side means that each Booking has exactly one `room`, and `cardinality: many` on the Room side means that each Room has many `bookings`. Read `cardinality` together with the `name` next to it, not as a count of that side's own objects. The diagram shows this as an **N:1** badge.

## Action types

An action type is a named, parameterized change. Actions are the only declared way to change data, and they become tool definitions for AI agents.

```yaml
actionTypes:
  cancelBooking:
    displayName: Cancel booking
    description: The organizer cancels a booking before it starts.
    requirements: [REQ-004]
    parameters:
      booking: { type: objectRef, objectType: Booking, required: true }
      requestedBy: { type: objectRef, objectType: Member, required: true }
    rules:
      - { op: modifyObject, objectType: Booking, object: booking, set: { status: cancelled } }
    validations:
      - description: Only the organizer can cancel.
        requirements: [REQ-004]
        expr: "booking.organizer == requestedBy"
    sideEffects:
      - Notify the attendees.
```

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `displayName` | string | No | Human-readable name. |
| `description` | string | No | What the action does, and when not to use it. AI agents read it. |
| `parameters` | mapping | No | Parameters, keyed by API name. All are inputs, except one with `from`. |
| `rules` | list | No | The changes the action makes. |
| `validations` | list | No | Conditions that must hold, or the action is rejected. |
| `sideEffects` | list of strings | No | Effects outside the ontology, such as notifications. |
| `trigger` | mapping | No | What runs the action when no user does. See [Trigger](#trigger). |
| `callers` | list | No | Who may call the action. See [Callers](#callers). |
| `reversible` | boolean | No | Whether an action type can undo it. See [Undoing and approval](#undoing-and-approval). |
| `reversedBy` | list of API names | No | The action types that undo it. Only with `reversible: true`. |
| `approval` | mapping | No | Whose approval it needs before it runs. |
| `allowedFrom` | mapping | No | The states in which it can run. See [Allowed states](#allowed-states). |
| `exampleDefaults` | mapping | No | What all examples share. See [Examples](#examples). |
| `examples` | list | No | Cases that are accepted or rejected. See [Examples](#examples). |
| `requirements` | list of IDs | No | Requirements this action realizes. |
| `renamedFrom` | API name | No | The name it had before. See [Renaming](#renaming). |
| `x-*` | any | No | Extension fields. |

### Parameters

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `type` | string | Yes | A property type (`string`, `integer`, ...) or `objectRef`. Append `[]` for a list. |
| `objectType` | API name | For `objectRef` | The object type an `objectRef` points to. In exported tools, the agent passes that type's primary key. |
| `from` | `actor` | No | The server fills it with the person who acts; it is not an input. See [The person who acts](#the-person-who-acts). |
| `required` | boolean | No | Whether the parameter must be given. |
| `displayName` | string | No | Human-readable name. |
| `description` | string | No | Meaning of the parameter. |
| `enum` | list | No | Allowed values. |
| `renamedFrom` | API name | No | The name it had before. See [Renaming](#renaming). |
| `x-*` | any | No | Extension fields. |

### The person who acts

An input can be anything the caller writes, so an agent could cancel somebody else's booking by naming that person. Write `from: actor` on the parameter that is the person who acts:

```yaml
cancelBooking:
  parameters:
    booking: { type: objectRef, objectType: Booking, required: true }
    requestedBy: { type: objectRef, objectType: Member, from: actor }
  validations:
    - description: Only the organizer can cancel.
      expr: "booking.organizer == requestedBy"
```

- The server fills it from its own context, such as the signed-in user, and never from the arguments. When an agent calls, it is the person the agent works for, not the agent.
- It is one `objectRef`, not a list, and at most one per action type. It is always required; leave `required` out. A `from` without a value is an error.
- Expressions, `set` and rules use it like any other parameter.
- When the system can run the action (`trigger`, or `system` in `callers`), nobody acts, and `actor-without-person` warns.
- **Agent tools** leave it out of the inputs, and the description says `Filled by the server: requestedBy (Member) is the signed-in user, not an input.` The summary, Turtle (`oont:from "actor"`) and the Actions panel say it too.

`from: actor` only says who acts. Whether that person may do it stays a validation, for example `requestedBy.role == 'admin'`. The person who acts is not always the one on the record, so ask the business which of these it is:

| Decision | Write |
| --- | --- |
| Members book only for themselves | `organizer` with `from: actor` |
| Anyone can book for anyone | `organizer` as an input |
| Only admins can book for others | `organizer` as an input, `requestedBy` with `from: actor`, and the validation `organizer == requestedBy \|\| requestedBy.role == 'admin'` |

**The tools stop nothing at run time.** Your server must find out who is signed in, refuse a call that passes the parameter, and refuse a call when nobody is signed in.

### Rules

| Field | Used by | Meaning |
| --- | --- | --- |
| `op` | all | `createObject`, `modifyObject`, `deleteObject`, `createLink` or `deleteLink`. |
| `objectType` | object ops | The object type created, modified or deleted. |
| `as` | `createObject` | A name for the new object, such as `newBooking`. Later rules use it in `object`, `from`, `to` and, as `$newBooking`, in `set`, where it means the primary key. Expressions cannot use it, because they are conditions from before the rules run. |
| `object` | `modifyObject`, `deleteObject` | The parameter that identifies the object, or a name given with `as`. |
| `linkType` | link ops | The link type created or deleted. |
| `from`, `to` | link ops | The parameters that identify the two ends, or names given with `as`. |
| `set` | `createObject`, `modifyObject` | `property: value`. A value that starts with `$` is a parameter, such as `$startsAt`. Other values are literals. The exports show the values too, for example `status = cancelled`; Turtle has one `oont:Assignment` per property. |
| `description` | all | What `op` and `set` cannot say, in one line: a condition ("only when every required part is filled"), a computed value ("one more than the current version"), an upsert, a cascade or one object per item. A condition here makes only this effect conditional, and the action still succeeds; a condition that rejects the whole action is a [validation](#validations). Optional; when present, text that is not only spaces (a number, a boolean, a list or an empty value is an error; `description:` with no value counts as absent). The tools do not interpret it. It appears after its rule in the summary, the tool definitions and the Actions panel, and as the rule's `rdfs:comment` in Turtle. |
| `x-*` | all | Extension fields. |

When an action creates an object and links it, there are two ways to name the new object:

```yaml
rules:
  # The caller gives the key: the parameter names the new object in later rules.
  - { op: createObject, objectType: Booking, set: { bookingId: $bookingId, status: reserved } }
  - { op: createLink, linkType: bookingRoom, from: bookingId, to: room }
```

```yaml
rules:
  # The system makes the key (bookingId has generated: true): name the object with as.
  - { op: createObject, objectType: Booking, as: newBooking, set: { status: reserved } }
  - { op: createLink, linkType: bookingRoom, from: newBooking, to: room }
```

The tools check that rules refer to existing parameters, object types, link types and properties, that the objects they change and link have the right type, that a created object gets its primary key and its required properties, and that each value in `set` fits the type and the `enum` of its property. A `date` is written `2026-12-29`, and a `timestamp` with its offset, `2026-12-29T10:00:00+09:00`. See [Rules](diagnostics.md#rules) in the diagnostics.

### Validations

A validation is written as a string or as a mapping.

```yaml
validations:
  - Only an active room can be booked.                  # string form
  - id: capacity                                         # mapping form
    description: Attendees must not exceed the capacity.
    requirements: [REQ-003]
    expr: "attendees <= room.capacity"
```

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `id` | name | No | A short name, unique in the action type: letters, digits and `_`, starting with a letter. Tests and tools point to the validation as `reserveRoom/capacity`. With it, [`oont coverage`](cli.md#oont-coverage) looks for that name in the tests instead of the requirement IDs, so two validations of one requirement need a test each. It appears in the summary (`[capacity]`), in Turtle (`oont:validationId`) and in the Actions panel, not in the agent tools. If you change it, change the names of the tests too. |
| `description` | string | Yes | The rule in plain language. This is what agents and reviewers read. |
| `expr` | string | No | The same rule as an expression. The tools do **not** stop an action with it. With [`exprLanguage: cel`](#expressions) they check that it is written correctly and gives the results that the [examples](#examples) expect. It appears in the Actions panel, on an `expr:` line in the LLM context summary, and as `oont:expr` in Turtle. The agent tool descriptions have only the `description`. |
| `requirements` | list of IDs | No | Requirements this validation realizes. Counted on its own, not inherited from the action. |
| `x-*` | any | No | Extension fields. |

The string form cannot carry `id`, `requirements` or `x-` fields. Use the mapping form when you need them.

### Expressions

Write `exprLanguage: cel` at the top level to have the tools check every `expr` as [CEL](https://cel.dev/) (Common Expression Language), a small language for conditions that Kubernetes and others use.

```yaml
objectOntology: 1
exprLanguage: cel
name: Meeting Room Booking
```

- It applies to the whole file. `cel` is the only value.
- Without it, the tools do not read the expressions. Only an action type with [examples](#examples) gets an info about it (`example-not-evaluated`). `expr` is never required: when a condition cannot be written in CEL, write only its `description`.
- An expression that is not valid, uses an unknown name or compares values that do not go together is an error, and an error blocks exports. You can still edit from the diagram.
- The tools evaluate an expression only for the [examples](#examples). Without examples, nobody notices `attendees > room.capacity` where `<=` was meant.
- The summary says `Expressions are written in CEL.`, Turtle has `oont:exprLanguage "cel"`, and the Actions panel marks the expressions with `CEL`.

#### What an expression can use

| Write | Meaning |
| --- | --- |
| `attendees` | A parameter of the action, without `$`. |
| `now` | The time when the action runs. |
| `has(params.reason)` | Whether the optional input `reason` was passed. An empty text counts as passed. `params` has all inputs of the call. |
| `room.capacity` | A property. |
| `booking.organizer.role` | A link end with `cardinality: one`: the linked object. |
| `room.bookings.exists(b, b.status == 'reserved')` | A link end with `cardinality: many`: a list. CEL has `all`, `exists`, `exists_one`, `filter`, `map` and `size`. |
| `booking.organizer == requestedBy` | The same object: the primary keys are equal. |
| `has(booking.checkedInAt)` | The object has a value there. Check this before using a value that may be missing; the tools do not notice when you forget. |
| `now - booking.startsAt >= duration('15m')` | A length of time. The units are `h`, `m` and `s`; there are no days. |
| `startsAt.getHours('Asia/Tokyo') >= 9` | Name the time zone. Without it, hours are in UTC. |

An `integer` is an `int` in CEL, and a `decimal` or `double` is a `double`: write `price == 1.0`, not `price == 1`. For a parameter whose type is an interface, only the properties of the interface can be used. A `geopoint` is not checked. The items of a list, and the two results of `? :`, must have the same type.

Four functions are added to those of CEL:

| Function | Meaning |
| --- | --- |
| `date('2026-12-01')` | A fixed date. |
| `dateIn(now, 'Asia/Tokyo')` | The date of a time in a time zone. |
| `daysBetween(order.placedOn, dateIn(now, 'Asia/Tokyo')) <= 30` | The number of days from the first date to the second. |
| `abs(planned - actual) <= 5` | The absolute value. |

A `date` cannot be compared with a `timestamp`: the day changes at another moment in every time zone.

### Trigger

An action type without `trigger` is run by a user or an AI agent. When the system runs it instead, say when:

```yaml
releaseNoShow:
  trigger:
    kind: schedule
    description: Every minute, for bookings with no check-in 15 minutes after the start time.
```

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `kind` | string | Yes | `schedule` (at set times or intervals) or `event` (when something happens). |
| `description` | string | Yes | When it runs, in one line. |
| `x-*` | any | No | Extension fields. |

A missing or unknown `kind`, and a missing or empty `description`, are errors. A `trigger:` with no value counts as absent. The trigger appears in the Actions panel, the LLM context summary and the agent tool descriptions, and in Turtle as an `oont:Trigger` that the action points to with `oont:trigger`.

### Callers

`trigger` says when an action runs. `callers` says who may call it:

```yaml
releaseNoShow:
  callers: [system]
  trigger: { kind: schedule, description: Every minute. }
```

| Value | Meaning |
| --- | --- |
| `user` | A person, from a screen for example. |
| `agent` | An AI agent, through a tool. |
| `system` | The system itself, on a schedule or on an event. |

Without `callers`, users and agents may call the action, even when it has a `trigger`. An empty list, an unknown value and a value that is not a list are errors; a repeated value is a warning. A `callers:` with no value counts as absent.

- **Agent tools** contain only the action types whose callers include `agent`.
- **The summary, the Actions panel and Turtle** (`oont:callers`) show the callers of the action types that state them. The Actions panel also says when an action is not exported as an agent tool.

`callers` declares the intent; the tools do not stop a call. Your server must refuse the actions it does not offer. Business permissions, such as "only admins", are not callers: write them as validations.

### Undoing and approval

Say which actions cannot be undone, and which need a person's approval first:

```yaml
reserveRoom:
  reversible: true
  reversedBy: [cancelBooking]

suspendRoom:
  reversible: false
  approval:
    by: reviewer
    description: Another admin agrees, because future bookings of the room cannot be used.
```

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `reversible` | boolean | No | `false`: no action type in this ontology can undo it. `true`: it can be undone. |
| `reversedBy` | list of API names | No | The action types that undo it. Needs `reversible: true`. |
| `approval.by` | string | Yes, in `approval` | `requester`: the person who asked confirms first. `reviewer`: someone other than that person approves first. |
| `approval.description` | string | Yes, in `approval` | What the approver checks, in one line. |

Leaving a field out says nothing. It does not mean "can be undone" or "needs no approval". A field with no value counts as left out.

These are errors: `reversedBy` without `reversible: true`, an empty `reversedBy`, a name in it that is not an action type or is the action itself, an unknown `by`, and a missing or empty `description`. An action type with both `approval` and `trigger` gets a warning, because the system would wait for a person. The tools do not check that the actions in `reversedBy` really restore the earlier state.

- **Agent tools** say it in the description: `Irreversible: …`, `Reversible by: …`, `Requires confirmation …` (`requester`) or `Requires approval by another person …` (`reviewer`).
- **Agent tools also get MCP's `annotations.destructiveHint`** when the action type states `reversible` or `approval`. MCP defines it as "changes or removes what is there" against "only adds", which is a different question from "can it be undone", so it follows from the rules: `true` with any `modifyObject`, `deleteObject` or `deleteLink`, `false` with only `createObject` and `createLink`, and no annotation without rules. A `createObject` whose `description` says that it overwrites still counts as adding; use `modifyObject` for that part.
- **The summary, the Actions panel and Turtle** (`oont:reversible`, `oont:reversedBy`, `oont:approvalBy`, `oont:approvalDescription`) show them too.

This tells agents and developers what to respect. It does not stop a call: your server must ask for the approval.

### Allowed states

Say in which states of an object an action can run:

```yaml
cancelBooking:
  allowedFrom:
    booking: { status: [reserved] }
  parameters:
    booking: { type: objectRef, objectType: Booking, required: true }
  validations:
    - id: onlyReserved
      description: Only a reserved booking can be cancelled.
      expr: "booking.status == 'reserved'"
```

Read it as "only when the `status` of `booking` is `reserved`". The first level names a parameter with one object (`objectRef`), the second a property of it that has an `enum`, and the list the values. Any value of a list is enough. With several parameters or properties, all of them must fit.

**`allowedFrom` does not reject anything.** It declares what the [validations](#validations) enforce, so write both. In return, everyone can answer "which actions can still change the amount after approval?" without reading expressions.

An unknown parameter or property, a parameter that is not one object, a property without an `enum`, a value outside the `enum` and an empty list are errors (`allowed-from-invalid`). Leaving `allowedFrom` out says nothing: it does not mean "in any state". An action that only creates objects needs none.

**When the two disagree, you get a warning** (`allowed-from-mismatch`):

- With `exprLanguage: cel`, and when every validation of the action has an `expr`, each state is put into the expressions while all other values stay unknown. A state that is named but always rejected is reported, and so is a state that is left out but that no validation always rejects. The check follows `==`, `!=`, `in`, `!`, `&&`, `||`, `? :`, `has()` and values written in the expression. When a validation uses the state in another way, such as comparing it with another property, the check does not guess whether a left-out state is rejected.
- An example that is `accepted` in a state that is left out is reported, also without `exprLanguage`.

A state that no action sets and no example object has is an info (`allowed-from-unreachable`). A state that no action leaves is not reported: it can be an end state.

- **The summary and the description of the agent tool** say `Allowed from: booking.status = reserved`.
- **The Actions panel and Turtle** show it too. In Turtle, `oont:allowedFrom` leads to the `oont:parameter`, the `oont:property` and each `oont:value`.
- **[`oont export states`](cli.md#oont-export-states)** draws the states and the actions between them as a diagram.

### Examples

An action type can have concrete cases, such as "4 people fit in a room for 4, and 5 do not". They are harder to misread than a condition, and a good way to agree with the business on where the limits are.

```yaml
reserveRoom:
  exampleDefaults:
    input: { bookingId: B-NEW, room: R-A, organizer: U-01, attendees: 2, startsAt: "2026-11-20T10:00:00+09:00", endsAt: "2026-11-20T11:00:00+09:00" }
  examples:
    - { name: Exactly as many people as seats, input: { attendees: 4 }, expect: accepted }
    - { name: One person more than seats, input: { attendees: 5 }, expect: { rejectedBy: [capacity] } }

cancelBooking:
  exampleDefaults: { now: "2026-11-19T14:59:59+09:00", actor: U-02, input: { booking: B-1003 } }
  examples:
    - { name: One second before the start, expect: accepted }
    - { name: Somebody else cannot cancel, actor: U-01, expect: { rejectedBy: [organizerOnly] } }
    - name: Already cancelled
      given: { Booking: [{ bookingId: B-1003, status: cancelled }] }
      expect: { rejectedBy: [notStarted] }
```

| Field | Where | Meaning |
| --- | --- | --- |
| `name` | example (required) | What the example shows, in one line. Unique in the action type. |
| `expect` | example (required) | `accepted`, or `{ rejectedBy: [capacity] }` with the [`id`](#validations) of every validation that is not met. |
| `input` | example, `exampleDefaults` | Values of the parameters. For an `objectRef`, write the primary key of the object. `null` means that the value is not passed. |
| `actor` | example, `exampleDefaults` | The primary key of [the person who acts](#the-person-who-acts). Required when a parameter has `from: actor`; it cannot be in `input`. |
| `now` | example, `exampleDefaults` | The time when the action runs, with its offset. Required when an expression uses `now` (checked in files with `exprLanguage: cel`). |
| `given` | example, `exampleDefaults` | The data to start from, put on top of [`objects:`](#example-objects) by primary key. For an object that is there, only the fields you write change; another one is added. `null` takes a field away. When you write a link, the links that it replaces go away, whichever side they are written on. |

Write what all examples share in `exampleDefaults`. What an example says itself comes first: `input` is combined field by field, and `given` is replaced as a whole.

Misspelled names, values that do not fit the type or the `enum`, missing inputs, objects that are not there and unknown `id`s are [errors](diagnostics.md#examples). For an action type with examples, info tells which validations have no example that passes them, or none that is rejected by them.

In a file with `exprLanguage: cel`, the tools also run every example through the expressions, in `oont validate`, in the Problems panel and before an export:

```text
room.oont.yaml:80:47: error: Example "Exactly as many people as seats" expects accepted, but capacity is false: attendees < room.capacity (attendees = 4, room.capacity = 4). [example-mismatch]
```

- For `rejectedBy`, the validations that are false must be exactly the ones you list. The example or the expression may be wrong; the tools cannot tell which.
- `now` is always the time in the example, never the current time.
- Some conditions are not compared, and info says which: those without `expr`, those that use `matches` (a pattern can run for a very long time), those that are nested too deeply, all of them in a file with 5,000 objects or more, and what is left when the examples of a file take more than 1,000,000 steps. A step is one turn of a loop such as `exists`, or one object. A turn counts for more when the expression calls slow functions, such as `dateIn`, or the file has texts of 1,000 characters or more.
- Times are compared to the millisecond.
- A `decimal` is a binary floating-point number: `0.1 + 0.2 <= 0.3` is false. Keep amounts of money as an `integer` in the smallest unit.
- A mismatch does not stop edits from the diagram. It stops exports, like every error.
- `accepted` means that the conditions are met. The examples say nothing about `callers`, `approval` or your implementation. To run them against your implementation, use [`oont export cases`](cli.md#oont-export-cases).

- **The summary** has every example on one line, with the defaults filled in.
- **The Actions panel** shows the name, what the example says itself, and what is expected.
- **Turtle** has only the name and what is expected (`oont:example`, `oont:expects`, `oont:rejectedBy`).
- **Agent tools** do not have them: they are long, and an agent might use the made-up IDs as real ones.

## Example objects

`objects:` holds a few example objects per object type. They feed the diagram, SPARQL and the LLM context summary. They are not live data.

```yaml
objects:
  Room:
    - { roomId: R-A, name: Room A, capacity: 4, status: active }
  Booking:
    - { bookingId: B-1003, attendees: 5, status: reserved, room: R-A, organizer: U-02 }
```

- Keys are property API names and link side names. A link field holds the other object's primary key, or a list of them.
- Each object needs its primary key, and keys must be unique within a type.
- Values must fit the type and the `enum` of their property, and a linked object must be among the examples of its type, if there are any. See [Example objects](diagnostics.md#example-objects) in the diagnostics.
- `x-` fields are not allowed in example objects.

## Renaming

To rename an object type, interface, link type, action type, property or parameter, change the name everywhere in the file and write the earlier one as `renamedFrom`:

```yaml
objectTypes:
  MeetingRoom:
    renamedFrom: Room
    primaryKey: roomId
    properties:
      roomId: string
      seats: { type: integer, renamedFrom: capacity }
```

[`oont impact`](cli.md#oont-impact) then shows one renamed element instead of one that is gone and one that is new, and compares what else changed in it. Without `renamedFrom`, it can only point out that two elements have the same content.

`renamedFrom` changes nothing in your system: existing data and agents still use the earlier name until you migrate them. Write it in the same change as the new name. You may leave it there or delete it later. The earlier name must not exist any more in the same list, and only one element can have it. It appears in the Inspector, the Actions panel and Turtle (`oont:renamedFrom`), not in the LLM context summary or the agent tools.

The names of link sides, enum values and requirement IDs have no `renamedFrom`.

## Requirements

Requirement IDs let you trace every element back to the requirement it realizes. There are two parts: a **registry** at the top level, and **references** on elements.

### The registry

```yaml
requirements:
  REQ-001: { title: Members can book a room for a time range, source: docs/requirements.md }
  REQ-002: No overlapping bookings for the same room   # shorthand: the string is the title
```

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `title` | string | Yes | A short heading. Keep the full text in your requirements document. |
| `description` | string | No | A note. |
| `source` | string | No | Where the full requirement lives: a URL or a path relative to the ontology file. The tools tell you when the file does not exist; they never open URLs. |
| `x-*` | any | No | Extension fields. |

- A string value means `{ title: <string> }`.
- IDs match `^[A-Za-z][A-Za-z0-9_.-]*$` and are at most 64 characters. Unlike API names, they may contain `-` and `.`, so `REQ-001` and `US-12.3` both work.
- The order of the registry has no meaning, but outputs such as the LLM summary keep the written order.
- An empty registry (`requirements: {}`) still counts as a registry: every reference is then undefined.

### References

Write `requirements: [ID, ...]` on any of these:

| Where | Example |
| --- | --- |
| `objectTypes.<type>` | `Room: { requirements: [REQ-003, REQ-007], ... }` |
| `interfaces.<name>` | |
| `linkTypes.<name>` | |
| `actionTypes.<name>` | `reserveRoom: { requirements: [REQ-001, REQ-002], ... }` |
| `actionTypes.<name>.validations[]` (mapping form) | `- { description: ..., requirements: [REQ-002] }` |

A reference means "this element realizes this requirement, or part of it". References are not allowed on properties, parameters, rules or link sides.

### Where requirements show up

| Place | What you see |
| --- | --- |
| Problems panel / `oont validate` | The diagnostics below. |
| Inspector | A **Requirements** section with `ID title` lines for the selected object type or link. |
| Actions panel | A **Requirements** section for each action. Validations show their own IDs in brackets. |
| SPARQL | Example query **9. Requirements and the elements that realize them**. In the RDF projection, each requirement is an `oont:Requirement` and elements point to it with `oont:satisfies`. |
| LLM context summary | A `Requirements:` line under each element, and a `## Requirements` section listing which elements realize each requirement. |
| Agent tool definitions | Unchanged. Requirement IDs are not written into tools. |

## Requirement diagnostics

Every diagnostic has a code. The CLI prints it in brackets, and the JSON output has it in `code`. [Diagnostics](diagnostics.md) explains all of them, with an example and how to fix it. These are the ones about requirements.

| Code | Severity | When | Example message |
| --- | --- | --- | --- |
| `requirement-undefined` | error | A registry exists and a reference uses an ID that is not in it. | `Requirement "REQ-010" is not defined in requirements.` |
| `requirement-registry-missing` | warning | Elements have references, but there is no registry. Reported once, at the first reference. | `Requirement IDs are not checked because there is no top-level requirements registry.` |
| `requirement-unreferenced` | warning | A registry entry is not referenced by any element. | `Requirement "REQ-008" is not referenced by any element.` |
| `requirement-duplicate-reference` | warning | The same ID appears twice in one reference list. Only one is kept. | `Requirement "REQ-001" is listed more than once.` |
| `requirement-id-invalid` | error | An ID does not match the ID rule. No `requirement-undefined` is added for the same ID. | `Invalid requirement ID "REQ 2". Use letters, digits, "_", "-" or ".", starting with a letter.` |
| `requirement-title-missing` | error | A registry entry in mapping form has no `title`. | `Requirement "REQ-001" needs a title.` |
| `requirement-source-missing` | info | The file in `source` does not exist. URLs and absolute paths are not checked. | `The file "requirement.md" does not exist next to this ontology.` |

## Info

Info is worth knowing but needs no fix. It never changes the exit code of `oont validate`, not even with `--strict`. The Problems panel shows it as information. These two are about `namespace`; [Diagnostics](diagnostics.md) lists the others.

| Code | When | Example message |
| --- | --- | --- |
| `namespace-ambiguous` | `namespace` is left out, and `name` has characters outside ASCII. Another ontology may get the same namespace, so elements with the same name would get the same IRI in Turtle and SPARQL. | `Only the ASCII letters and digits of name make the namespace "urn:object-ontology:ontology#", so another ontology may get the same one. Write namespace to keep them apart.` |
| `namespace-shared` | Two or more files checked together have the same namespace. Only `oont validate` reports it, once per file; the extension reads one document at a time. A copy of an ontology is reported too. | `The namespace "urn:object-ontology:ontology#" is also used by hr.oont.yaml. Elements with the same name get the same IRI.` |

## `x-` extension fields

A key that starts with `x-` is an extension field. Tools that do not know it ignore it, so you can record notes for later phases or for your own tools without breaking anything.

```yaml
Booking:
  x-retention: keep cancelled and released bookings for 1 year
Room:
  x-source: facilities database
```

- Keys match `^x-[A-Za-z0-9][A-Za-z0-9_.-]*$`. Values can be any YAML value: a scalar, a list or a mapping.
- Allowed in every mapping with fixed fields: the top level, object types, interfaces, link types, link sides (`from` / `to`), properties (mapping form), action types, parameters, rules, validations (mapping form), `trigger`, `approval`, `examples` entries, `exampleDefaults` and registry entries (mapping form).
- Not allowed as names inside `objectTypes:`, `properties:` and other mappings that list names, and not allowed in `objects:`.
- They raise no diagnostics (except [`extension-unreadable`](diagnostics.md#extension-unreadable), for a value with too many YAML aliases), are kept when you edit from the diagram, and are not written to the summary, the tool definitions or the RDF projection.
- Use them sparingly. When an `x-` field proves useful, propose it as a regular field (`trigger` started as `x-trigger`); when nobody reads it any more, delete it.
- Keep implementation details such as file paths out of the ontology. The code names the ontology in `// Ontology:` comments, which `oont trace` reads; see the [CLI reference](cli.md#oont-trace).
- Before you delete a note about storage or the UI, move any behavior it states into a `description`. A storage note often hides a rule such as how records written before a change are read.

## JSON Schema

The full shape is defined by the JSON Schema in [`packages/core/schemas/object-ontology.schema.json`](../../../packages/core/schemas/object-ontology.schema.json). The extension applies it to `*.oont.json` automatically, and to `*.oont.yaml` when the Red Hat YAML extension is installed, which gives you completion as you type. The schema allows `requirements` and `x-` fields; an editor still using an older copy of the schema reports them as errors.
