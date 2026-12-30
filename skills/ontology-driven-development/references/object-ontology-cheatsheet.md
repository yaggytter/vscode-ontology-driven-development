# Object Ontology cheat sheet

This is a summary for writing `*.oont.yaml` quickly. The full rules are in the [format reference](https://github.com/yaggytter/vscode-ontology-driven-development/blob/main/docs/en/reference/object-ontology-format.md), and the reference wins where the two differ.

## Files

- Name the file `*.oont.yaml`, `*.oont.yml` or `*.oont.json`. A plain `.yaml` file is not treated as an ontology.
- Start the file with `objectOntology: 1`.
- Write `exprLanguage: cel` to have the tools check every `expr` as [CEL](https://cel.dev/). Expressions can use the parameters (without `$`), `now`, properties, link ends (`booking.organizer.role`, `room.bookings.exists(b, b.status == 'reserved')`), the functions of CEL, and `date`, `dateIn(now, 'Asia/Tokyo')`, `daysBetween` and `abs`. Write `price == 1.0` for a decimal, `duration('15m')` for a length of time, and `has(x.y)` before using a value that may be missing. For an optional parameter, write `!has(params.reason) || reason.size() > 0`. Do not write `exprLanguage` when the expressions are not CEL; leave out `expr` for a condition that CEL cannot say.
- API names (type, property, link, link end, interface, action and parameter keys) must match `^[A-Za-z][A-Za-z0-9_]*$`.
- Unknown fields are warnings; keys starting with `x-` are allowed and ignored. Keep file paths and other implementation details out: the code names the ontology in `// Ontology: actionTypes.reserveRoom` comments.

## Skeleton

```yaml
objectOntology: 1
exprLanguage: cel
name: Meeting Room Booking
description: One line on what the ontology covers.

requirements:                       # registry: ID -> short title
  REQ-001: { title: Members can book a room for a time range, source: requirements.md }
  REQ-002: Bookings of the same room must not overlap   # short form: the string is the title

objectTypes:
  Room:
    displayName: Meeting room
    description: A bookable meeting room.
    requirements: [REQ-001]
    primaryKey: roomId               # required; one of the properties
    titleProperty: name
    properties:
      roomId: string                 # short form
      name: string
      capacity: { type: integer, unit: people }
      status: { type: string, enum: [active, suspended] }
  Booking:
    primaryKey: bookingId
    requirements: [REQ-001, REQ-002]
    properties:
      bookingId: string
      startsAt: timestamp
      endsAt: timestamp

linkTypes:
  bookingRoom:
    from: { objectType: Booking, name: room, cardinality: one }
    to: { objectType: Room, name: bookings, cardinality: many }

actionTypes:
  reserveRoom:
    description: Book a room for a time range. Agents read this.
    requirements: [REQ-001, REQ-002]
    parameters:
      bookingId: { type: string, required: true }
      room: { type: objectRef, objectType: Room, required: true }
      startsAt: { type: timestamp, required: true }
      endsAt: { type: timestamp, required: true }
    rules:
      - op: createObject
        objectType: Booking
        set: { bookingId: $bookingId, startsAt: $startsAt, endsAt: $endsAt }
      - { op: createLink, linkType: bookingRoom, from: bookingId, to: room }
    exampleDefaults:                 # what the examples below have in common
      input: { bookingId: B-NEW, room: R-A, startsAt: "2026-01-05T11:00:00Z", endsAt: "2026-01-05T12:00:00Z" }
    examples:                        # run through the expressions, and through the code with export cases
      - { name: From the time the other booking ends, expect: accepted }
      - { name: One minute earlier, input: { startsAt: "2026-01-05T10:59:00Z" }, expect: { rejectedBy: [noOverlap] } }
    validations:
      - id: noOverlap                # tests name it: reserveRoom/noOverlap
        description: No other booking of the same room may overlap.
        requirements: [REQ-002]
        expr: "!room.bookings.exists(b, b.startsAt < endsAt && startsAt < b.endsAt)"
    sideEffects:
      - The organizer receives a confirmation.
  releaseNoShow:
    description: Release a booking nobody checked in to.
    requirements: [REQ-002]
    trigger: { kind: schedule, description: Every minute. }   # the system runs it; without trigger, a user does
    callers: [system]   # not a tool for agents; without callers, users and agents may call it
    parameters:
      booking: { type: objectRef, objectType: Booking, required: true }
    rules:
      - { op: deleteObject, objectType: Booking, object: booking, description: Its link to the room goes with it. }

objects:                             # examples, not real data
  Room:
    - { roomId: R-A, name: Room A, capacity: 4, status: active }
  Booking:
    - { bookingId: B-1, startsAt: "2026-01-05T10:00:00Z", endsAt: "2026-01-05T11:00:00Z", room: R-A }
```

## Fields

| Where | Fields |
| --- | --- |
| Top level | `objectOntology` (required), `name`, `description`, `namespace`, `exprLanguage` (`cel`), `requirements`, `objectTypes`, `interfaces`, `linkTypes`, `actionTypes`, `objects` |
| Object type | `primaryKey` (required), `titleProperty`, `displayName`, `pluralDisplayName`, `description`, `icon`, `color`, `implements`, `properties`, `requirements` |
| Property | `type` (required): `string`, `integer`, `decimal`, `double`, `boolean`, `date`, `timestamp`, `geopoint`, or a list such as `string[]`. Also `displayName`, `description`, `unit`, `enum` (strings only), `required`, `generated` (`true`: the system makes the value when the object is created, so rules do not set it) |
| Interface | `displayName`, `description`, `extends`, `properties`, `requirements`. Implementing types must have all its properties. |
| Link type | `from`, `to` (required), `displayName`, `description`, `foreignKey` (`Type.property`), `requirements` |
| Action type | `displayName`, `description`, `parameters`, `rules`, `validations`, `sideEffects` (strings), `trigger`, `callers`, `reversible`, `reversedBy`, `approval`, `allowedFrom`, `exampleDefaults`, `examples`, `requirements` |
| Link end | `objectType`, `name` (required), `cardinality` (`one` or `many`, default `many`: how many objects of the other side one object of this side links to), `displayName` |
| Trigger | `kind` (required): `event` or `schedule`; `description` (required): when it runs. Omit `trigger` for an action that a user or an agent runs. |
| Callers | A non-empty list of `user`, `agent`, `system`: who may call the action. Omitted means `[user, agent]`, even with a `trigger`. Only actions with `agent` are exported as agent tools. Business roles are validations, not callers. |
| Undoing | `reversible`: `true` or `false`; `reversedBy`: the action types that undo it (only with `reversible: true`). Omitted says nothing, not "can be undone". |
| Approval | `by` (required): `requester` (the person who asked confirms) or `reviewer` (another person approves); `description` (required): what they check. With a `trigger` too, a warning. |
| Allowed states | `allowedFrom: { booking: { status: [reserved] } }`: a parameter with one object, a property with an `enum`, the values. All parts must fit. It rejects nothing: write the validation too. Mistakes are `allowed-from-invalid` (error); a state that disagrees with the CEL expressions or an accepted example is `allowed-from-mismatch` (warning). |
| Parameter | `type` (required): a property type or `objectRef`; `objectType` (for `objectRef`), `required`, `displayName`, `description`, `enum`; `from: actor` for the person who acts: the server fills it, tools leave it out of the inputs. One `objectRef` per action, without `required` |
| Rule | `op`: `createObject`, `modifyObject`, `deleteObject`, `createLink`, `deleteLink`. Object ops take `objectType`; `modifyObject` and `deleteObject` take `object` (a parameter); link ops take `linkType`, `from`, `to`; `set` maps properties to values, and `$name` means a parameter. `createObject` may take `as: newBooking`, a name that later rules use in `object`, `from`, `to` and `set`; a parameter that was set as the primary key also names the new object. `description` (optional, non-empty) says in one line what `op` and `set` cannot: a condition on this one effect, a computed value, an upsert, a cascade. A condition that rejects the whole action is a validation, not a rule description. |
| Validation | A plain string, or `{ id, description (required), expr, requirements }`. With an `id`, `oont coverage` looks for `reserveRoom/capacity` in the tests instead of the requirement IDs. The tools evaluate `expr` only for the `examples`; the summary and Turtle show it, the agent tools do not. |
| Example | `name` (required, one line, unique in the action); `expect` (required): `accepted` or `{ rejectedBy: [validation ids] }`; `input` (an object is its primary key); `actor` (its key, required with `from: actor`); `now` (with offset, required when an `expr` uses `now`); `given: { Type: [objects] }`, put on top of `objects:` by primary key, where `null` takes a value away. `exampleDefaults` takes the last four for all examples of the action. |
| Requirement entry | A string title, or `{ title (required), description, source }`. IDs match `^[A-Za-z][A-Za-z0-9_.-]*$`, up to 64 characters. |

`renamedFrom: <earlier API name>` may appear on object types, interfaces, link types, action types, properties and parameters. Write it when you rename one, so that `oont impact` follows it. The earlier name must be gone from the same list, or `renamed-from-invalid` is an error. It does not migrate data or agents.

`requirements: [ID, …]` may appear on object types, interfaces, link types, action types and mapping-form validations. It cannot appear on properties, parameters, rules or link ends.

## Info

`namespace-ambiguous` (`namespace` left out, and `name` has non-ASCII characters) and `namespace-shared` (files checked together have the same namespace) never fail a check. Write `namespace` when `name` is not in ASCII, or when the project has more than one ontology.

## Rule and example diagnostics

`rule-alias-invalid` (error) and `generated-property-set` (warning) are about `as` and `generated`. The others are info for now and will become errors or warnings: `rule-reference-type` (an object of the wrong type), `rule-object-missing`, `rule-end-missing`, `create-key-unset`, `create-required-unset`, `foreign-key-type`, `set-value-type`, `set-enum-value`, `set-parameter-type`, and for `objects:` `object-value-type`, `object-enum-value`, `object-required-missing`, `object-link-missing`, `object-link-cardinality`. Fix them; do not leave them because they pass. `set-parameter-open` stays info: give the parameter an `enum` if callers choose the value. Write a `timestamp` with its offset, such as `2026-12-29T10:00:00+09:00`.

## Example diagnostics

Mistakes in `examples` and `exampleDefaults` are errors: `example-expect-invalid`, `example-rejected-by-unknown`, `example-value-invalid`, `example-input-missing`, `example-actor-invalid`, `example-now-missing`, `example-object-missing`. With `exprLanguage: cel`, every example is also run through the expressions: `example-mismatch` (the result is not what `expect` says) and `example-expr-error` (an expression failed, usually for want of `has()`) are errors. Find out which is wrong, the example or the expression; do not just change the example. `example-not-evaluated` is info and lists the conditions that were not compared. `validation-example-missing` is info: an action has examples, but none is rejected by, or none passes, some validation.

## Info about what is not used

`enum-value-unreachable` (no action and no example has the value), `action-no-rules`, `validation-no-expr` and `requirement-source-missing` stay info. They need not be mistakes, but read each one: an action may be missing. `oont trace` also tells about `Ontology:` comments after code on the same line, which it ignores.

## Requirement diagnostics

| Code | Severity | When |
| --- | --- | --- |
| `requirement-undefined` | error | A referenced ID is missing from the registry. |
| `requirement-unreferenced` | warning | A registry ID is referenced by no element. Use it as the to-do list while modeling. |
| `requirement-registry-missing` | warning | There are references but no registry. |
| `requirement-duplicate-reference` | warning | The same ID appears twice in one list. |
| `requirement-id-invalid` | error | The ID breaks the ID pattern. |
| `requirement-title-missing` | error | A mapping-form entry has no `title`. |

With `--strict`, warnings fail too, so CI catches unreferenced requirements.
