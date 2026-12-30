# Diagnostics

What each diagnostic that the Problems panel and `oont validate` give for an Object Ontology file (such as `*.oont.yaml`) means, by code. Parse errors in Turtle and other RDF files have no code. The CLI prints the code in brackets at the end of the message. In the Problems panel, select the code to open this page.

A code keeps its meaning, so CI and editor settings can tell diagnostics apart by code. Messages are in English in both the extension and the CLI, and their wording may change.

Each example is wrong on purpose and gives the diagnostic. The `objectOntology: 1` and `name` lines are left out.

| Code | Severity |
| --- | --- |
| [`yaml-syntax`](#yaml-syntax) | error or warning |
| [`document-too-large`](#document-too-large) | error |
| [`document-invalid`](#document-invalid) | error |
| [`version-unsupported`](#version-unsupported) | error |
| [`namespace-invalid`](#namespace-invalid) | error |
| [`shape-invalid`](#shape-invalid) | error (a value in `objects:`: warning) |
| [`field-unknown`](#field-unknown) | warning |
| [`field-missing`](#field-missing) | error |
| [`field-value-invalid`](#field-value-invalid) | error (`color`: warning) |
| [`value-duplicate`](#value-duplicate) | warning |
| [`extension-unreadable`](#extension-unreadable) | warning |
| [`name-invalid`](#name-invalid) | error |
| [`name-duplicate`](#name-duplicate) | error |
| [`type-unknown`](#type-unknown) | error |
| [`enum-not-string`](#enum-not-string) | warning |
| [`reference-unknown`](#reference-unknown) | error |
| [`property-unknown`](#property-unknown) | error |
| [`foreign-key-holder`](#foreign-key-holder) | error |
| [`interface-property-missing`](#interface-property-missing) | warning |
| [`reversed-by-invalid`](#reversed-by-invalid) | error |
| [`approval-with-trigger`](#approval-with-trigger) | warning |
| [`allowed-from-invalid`](#allowed-from-invalid) | error |
| [`allowed-from-mismatch`](#allowed-from-mismatch) | warning |
| [`allowed-from-unreachable`](#allowed-from-unreachable) | info |
| [`parameter-from-invalid`](#parameter-from-invalid) | error |
| [`actor-type`](#actor-type) | error |
| [`actor-optional`](#actor-optional) | error |
| [`actor-duplicate`](#actor-duplicate) | error |
| [`actor-without-person`](#actor-without-person) | warning |
| [`validation-id-invalid`](#validation-id-invalid) | error |
| [`renamed-from-invalid`](#renamed-from-invalid) | error |
| [`rule-alias-invalid`](#rule-alias-invalid) | error |
| [`generated-property-set`](#generated-property-set) | warning |
| [`rule-reference-type`](#rule-reference-type) | info |
| [`rule-object-missing`](#rule-object-missing) | info |
| [`rule-end-missing`](#rule-end-missing) | info |
| [`create-key-unset`](#create-key-unset) | info |
| [`create-required-unset`](#create-required-unset) | info |
| [`foreign-key-type`](#foreign-key-type) | info |
| [`set-value-type`](#set-value-type) | info |
| [`set-enum-value`](#set-enum-value) | info |
| [`set-parameter-type`](#set-parameter-type) | info |
| [`set-parameter-open`](#set-parameter-open) | info |
| [`example-expect-invalid`](#example-expect-invalid) | error |
| [`example-rejected-by-unknown`](#example-rejected-by-unknown) | error |
| [`example-value-invalid`](#example-value-invalid) | error |
| [`example-input-missing`](#example-input-missing) | error |
| [`example-actor-invalid`](#example-actor-invalid) | error |
| [`example-now-missing`](#example-now-missing) | error |
| [`example-object-missing`](#example-object-missing) | error |
| [`example-mismatch`](#example-mismatch) | error |
| [`example-expr-error`](#example-expr-error) | error |
| [`example-not-evaluated`](#example-not-evaluated) | info |
| [`validation-example-missing`](#validation-example-missing) | info |
| [`object-key-missing`](#object-key-missing) | error |
| [`object-key-duplicate`](#object-key-duplicate) | error |
| [`object-field-unknown`](#object-field-unknown) | warning |
| [`object-value-type`](#object-value-type) | info |
| [`object-enum-value`](#object-enum-value) | info |
| [`object-required-missing`](#object-required-missing) | info |
| [`object-link-missing`](#object-link-missing) | info |
| [`object-link-cardinality`](#object-link-cardinality) | info |
| [`objects-truncated`](#objects-truncated) | warning |
| [`requirement-undefined`](#requirement-undefined) | error |
| [`requirement-registry-missing`](#requirement-registry-missing) | warning |
| [`requirement-unreferenced`](#requirement-unreferenced) | warning |
| [`requirement-duplicate-reference`](#requirement-duplicate-reference) | warning |
| [`requirement-id-invalid`](#requirement-id-invalid) | error |
| [`requirement-title-missing`](#requirement-title-missing) | error |
| [`expr-language-unknown`](#expr-language-unknown) | error |
| [`expr-syntax`](#expr-syntax) | error |
| [`expr-unknown-name`](#expr-unknown-name) | error |
| [`expr-unknown-function`](#expr-unknown-function) | error |
| [`expr-type`](#expr-type) | error |
| [`expr-not-boolean`](#expr-not-boolean) | error |
| [`expr-enum-value`](#expr-enum-value) | error |
| [`expr-literal-invalid`](#expr-literal-invalid) | error |
| [`expr-constant`](#expr-constant) | warning |
| [`expr-reserved-name`](#expr-reserved-name) | warning |
| [`enum-value-unreachable`](#enum-value-unreachable) | info |
| [`action-no-rules`](#action-no-rules) | info |
| [`validation-no-expr`](#validation-no-expr) | info |
| [`requirement-source-missing`](#requirement-source-missing) | info |
| [`namespace-ambiguous`](#namespace-ambiguous) | info |
| [`namespace-shared`](#namespace-shared) | info |

## Reading the file

### `yaml-syntax`

The file is not valid YAML (or JSON). The message comes from the YAML reader.

```yaml
name: Room booking
name: Booking
```

Fix: Fix the syntax at the position shown. Quote text that contains `: ` or starts with a symbol such as `[`, `{`, `*` or `@`.

### `document-too-large`

The file has more than 5,000,000 characters, or YAML aliases make it expand to too many elements. Nothing is read.

Fix: Split the ontology, and keep `objects:` to a few examples. Check for aliases that refer to each other.

### `document-invalid`

The file is not a mapping, or it has no `objectOntology: 1`.

```yaml
- Room
- Booking
```

Fix: Start the file with `objectOntology: 1`.

### `version-unsupported`

The tools cannot read this format version.

```yaml
objectOntology: 2
name: Room booking
```

Fix: Write `objectOntology: 1`, or update the tools if the file was written for a newer version.

### `namespace-invalid`

`namespace` is not an absolute IRI ending in `#`, `/` or `:`.

```yaml
namespace: room-booking
```

Fix: Write an IRI such as `urn:object-ontology:room-booking#`.

## Fields and values

### `shape-invalid`

A value has the wrong shape: for example, text where a list or a mapping is needed, or something other than `true` and `false`.

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    rules: suspend the room
```

Fix: Write the shape the message asks for.

### `field-unknown`

The format has no such field here. The field is ignored.

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    titel: Room
    properties:
      roomId: string
```

Fix: Fix the spelling. The message lists the fields you can write. To keep a note of your own, start its name with `x-`.

### `field-missing`

A required field is missing or empty.

```yaml
objectTypes:
  Room:
    properties:
      roomId: string
```

Fix: Add the field the message names.

### `field-value-invalid`

The field takes only certain values or a certain form, and this is not one of them. Examples are `op`, `color`, `foreignKey` (`Type.property`) and the one-line `name` of an example.

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    rules:
      - { op: updateObject, objectType: Room, object: room }
```

Fix: Write one of the values, or the form, that the message gives.

### `value-duplicate`

The same value is listed twice. One is enough.

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    callers: [user, user]
    rules:
      - { op: modifyObject, objectType: Room, object: room }
```

Fix: Remove the repeated value.

### `extension-unreadable`

The value of an `x-` field could not be read, because it uses too many YAML aliases.

Fix: Write the value without aliases.

### `name-invalid`

An API name has a character other than ASCII letters, digits and `_`, or does not start with a letter.

```yaml
objectTypes:
  meeting-room:
    primaryKey: roomId
    properties:
      roomId: string
```

Fix: Write a name such as `MeetingRoom`. Put the name people read in `displayName`.

### `name-duplicate`

Two elements that share one name space have the same name: an object type and an interface, a property and a link side, or two examples of one action type.

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
interfaces:
  Room: {}
```

Fix: Rename one of them.

### `type-unknown`

The type of a property or a parameter is not one the format has.

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      capacity: number
```

Fix: Use one of the types in the message, such as `integer`.

### `enum-not-string`

`enum` is on a property that is not a string.

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      capacity: { type: integer, enum: [4, 8] }
```

Fix: Change the type to `string`, or remove `enum`.

## References between elements

### `reference-unknown`

A name refers to an object type, an interface, a link type, an action type or a parameter that is not in the file.

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    rules:
      - { op: modifyObject, objectType: Rooms, object: room }
```

Fix: Fix the spelling, or add the element.

### `property-unknown`

`primaryKey`, `titleProperty`, `foreignKey`, `set` or the `given` of an example names a property that the type does not have.

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    rules:
      - { op: modifyObject, objectType: Room, object: room, set: { state: suspended } }
```

Fix: Fix the spelling, or add the property to the type.

### `foreign-key-holder`

`foreignKey` names a type that is on neither side of the link.

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
  Building:
    primaryKey: buildingId
    properties:
      buildingId: string
linkTypes:
  roomBuilding:
    from: { objectType: Room, name: building, cardinality: one }
    to: { objectType: Building, name: rooms, cardinality: many }
    foreignKey: Floor.buildingId
```

Fix: Name a property of one of the two linked types, such as `Room.buildingId`.

### `interface-property-missing`

A type implements an interface but does not have one of its properties.

```yaml
objectTypes:
  Room:
    implements: [Located]
    primaryKey: roomId
    properties:
      roomId: string
interfaces:
  Located:
    properties:
      address: string
```

Fix: Add the property to the type, or remove the interface from `implements`.

### `reversed-by-invalid`

`reversedBy` is on an action without `reversible: true`, or names the action itself.

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    rules:
      - { op: modifyObject, objectType: Room, object: room }
    reversedBy: [resumeRoom]
  resumeRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    rules:
      - { op: modifyObject, objectType: Room, object: room }
```

Fix: Add `reversible: true`, and name the other action that undoes this one.

### `approval-with-trigger`

The action has both `approval` and `trigger`, so the system would wait for a person's approval.

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    approval: { by: reviewer, description: The office manager approves. }
    trigger: { kind: schedule, description: Every night. }
    rules:
      - { op: modifyObject, objectType: Room, object: room }
```

Fix: Remove one of them, or split the action in two: one that asks, and one that a person approves.

### `allowed-from-invalid`

`allowedFrom` names a state that cannot be: no such parameter, a parameter that is not one object, no such property, a property without an `enum`, or a value outside it. Or it is empty or not written as `{ parameter: { property: [values] } }`.

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      status: { type: string, enum: [active, suspended] }
actionTypes:
  suspendRoom:
    allowedFrom:
      room: { status: [open] }
    parameters:
      room: { type: objectRef, objectType: Room }
    rules:
      - { op: modifyObject, objectType: Room, object: room, set: { status: suspended } }
```

Fix: Name a parameter with `type: objectRef`, a property of its type that has an `enum`, and values of that `enum` in a list.

### `allowed-from-mismatch`

`allowedFrom` and the validations, or `allowedFrom` and an accepted example, do not say the same. Either a validation always rejects a state that `allowedFrom` names, or no validation always rejects a state that it leaves out, or an accepted example is in a state that it leaves out.

```yaml
exprLanguage: cel
objectTypes:
  Booking:
    primaryKey: bookingId
    properties:
      bookingId: string
      status: { type: string, enum: [reserved, cancelled] }
actionTypes:
  cancelBooking:
    allowedFrom:
      booking: { status: [reserved, cancelled] }
    parameters:
      booking: { type: objectRef, objectType: Booking, required: true }
    rules:
      - { op: modifyObject, objectType: Booking, object: booking, set: { status: cancelled } }
    validations:
      - { description: Only a reserved booking can be cancelled., expr: "booking.status == 'reserved'" }
objects:
  Booking:
    - { bookingId: B-1, status: reserved }
```

Fix: Ask which of the two is right, and change the other. Expressions are compared only with `exprLanguage: cel` and when every validation of the action has an `expr`. See [Allowed states](object-ontology-format.md#allowed-states).

### `allowed-from-unreachable`

`allowedFrom` names a state that no action sets and no example object has. When an action does set the property, [`enum-value-unreachable`](#enum-value-unreachable) tells you instead.

```yaml
objectTypes:
  Booking:
    primaryKey: bookingId
    properties:
      bookingId: string
      status: { type: string, enum: [reserved, archived] }
actionTypes:
  noteBooking:
    allowedFrom:
      booking: { status: [archived] }
    parameters:
      booking: { type: objectRef, objectType: Booking, required: true }
    rules:
      - { op: modifyObject, objectType: Booking, object: booking }
objects:
  Booking:
    - { bookingId: B-1, status: reserved }
```

Fix: Add the action that leads to the state, or remove the state. Leave it when another system sets it, or mark the property with `generated: true`.

### `parameter-from-invalid`

The `from` of a parameter is not `actor`, or has no value.

```yaml
objectTypes:
  Member: { primaryKey: memberId, properties: { memberId: string } }
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      requestedBy: { type: objectRef, objectType: Member, from: user }
      room: { type: objectRef, objectType: Room, required: true }
    rules:
      - { op: modifyObject, objectType: Room, object: room }
```

Fix: Write `from: actor` when the server fills the parameter with the person who acts. Remove `from` when the caller gives the value.

### `actor-type`

A parameter with `from: actor` is not an `objectRef`, or is a list.

```yaml
objectTypes:
  Member: { primaryKey: memberId, properties: { memberId: string } }
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      requestedBy: { type: string, from: actor }
      room: { type: objectRef, objectType: Room, required: true }
    rules:
      - { op: modifyObject, objectType: Room, object: room }
```

Fix: Point to the object type of the person: `{ type: objectRef, objectType: Member, from: actor }`.

### `actor-optional`

A parameter has both `from: actor` and `required: false`. The parameter is always required: when nobody is signed in, the server refuses the call.

```yaml
objectTypes:
  Member: { primaryKey: memberId, properties: { memberId: string } }
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      requestedBy: { type: objectRef, objectType: Member, required: false, from: actor }
      room: { type: objectRef, objectType: Room, required: true }
    rules:
      - { op: modifyObject, objectType: Room, object: room }
```

Fix: Remove `required`.

### `actor-duplicate`

Two parameters of one action have `from: actor`. Only one person acts.

```yaml
objectTypes:
  Member: { primaryKey: memberId, properties: { memberId: string } }
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      requestedBy: { type: objectRef, objectType: Member, from: actor }
      approver: { type: objectRef, objectType: Member, from: actor }
      room: { type: objectRef, objectType: Room, required: true }
    rules:
      - { op: modifyObject, objectType: Room, object: room }
```

Fix: Keep one. If another person approves, make the approval an action of its own.

### `actor-without-person`

An action with `from: actor` has a `trigger`, or `system` in its `callers`. When the system runs it, nobody acts.

```yaml
objectTypes:
  Member: { primaryKey: memberId, properties: { memberId: string } }
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      requestedBy: { type: objectRef, objectType: Member, from: actor }
      room: { type: objectRef, objectType: Room, required: true }
    callers: [user, system]
    rules:
      - { op: modifyObject, objectType: Room, object: room }
```

Fix: Split the action in two, one for people and one for the system, or remove `from`.

### `validation-id-invalid`

The `id` of a validation has no value, has a character that names cannot have, or is used twice in the action.

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    validations:
      - { id: cap-1, description: Only an open room., expr: open }
    rules:
      - { op: modifyObject, objectType: Room, object: room }
```

Fix: Use letters, digits and `_`, starting with a letter, such as `capacity`. Give each validation of the action its own.

### `renamed-from-invalid`

`renamedFrom` is the name that an element had before, so that `oont impact` can follow it. Here it is not a valid name, is the name the element has now, names something that is still there, or is written on two elements.

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      capacity: integer
      seats: { type: integer, renamedFrom: capacity }
```

Fix: Write the earlier name on the one element that replaced it, and delete the element with the earlier name. If both should stay, delete `renamedFrom`.

## Rules

### `rule-alias-invalid`

`as` names the object that a `createObject` rule creates, so that later rules can use it. Here it is on another `op`, is not a valid name, repeats the name of a parameter or of another `as`, or is used before the object is created.

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      status: string
  Booking:
    primaryKey: bookingId
    properties:
      bookingId: string
      startsAt: { type: timestamp, required: true }
linkTypes:
  bookingRoom:
    from: { objectType: Booking, name: room, cardinality: one }
    to: { objectType: Room, name: bookings, cardinality: many }
actionTypes:
  reserveRoom:
    parameters:
      bookingId: { type: string }
      startsAt: { type: timestamp }
      room: { type: objectRef, objectType: Room }
    rules:
      - { op: createLink, linkType: bookingRoom, from: newBooking, to: room }
      - { op: createObject, objectType: Booking, as: newBooking, set: { bookingId: $bookingId, startsAt: $startsAt } }
```

Fix: Write `as` on the `createObject` rule, use a name of its own, and put the rules that use it after it.

### `generated-property-set`

A rule sets a property that has `generated: true`, which says that the system makes the value.

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      status: string
  Booking:
    primaryKey: bookingId
    properties:
      bookingId: { type: string, generated: true }
      startsAt: { type: timestamp, required: true }
actionTypes:
  reserveRoom:
    parameters:
      bookingId: { type: string }
      startsAt: { type: timestamp }
      room: { type: objectRef, objectType: Room }
    rules:
      - { op: createObject, objectType: Booking, set: { bookingId: $bookingId, startsAt: $startsAt } }
```

Fix: Remove the property from `set`, or remove `generated: true`.

### `rule-reference-type`

`object`, `from` or `to` names an object of another type than the rule or the link needs.

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      status: string
  Booking:
    primaryKey: bookingId
    properties:
      bookingId: string
      startsAt: { type: timestamp, required: true }
linkTypes:
  bookingRoom:
    from: { objectType: Booking, name: room, cardinality: one }
    to: { objectType: Room, name: bookings, cardinality: many }
actionTypes:
  reserveRoom:
    parameters:
      bookingId: { type: string }
      startsAt: { type: timestamp }
      room: { type: objectRef, objectType: Room }
    rules:
      - { op: createObject, objectType: Booking, set: { bookingId: $bookingId, startsAt: $startsAt } }
      - { op: createLink, linkType: bookingRoom, from: room, to: room }
```

Fix: Name a parameter of the right type. For an object that this action creates, add `as: newBooking` to its `createObject` rule and use `newBooking`.

### `rule-object-missing`

A `modifyObject` or `deleteObject` rule does not say which object it changes.

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      status: string
  Booking:
    primaryKey: bookingId
    properties:
      bookingId: string
      startsAt: { type: timestamp, required: true }
actionTypes:
  reserveRoom:
    parameters:
      bookingId: { type: string }
      startsAt: { type: timestamp }
      room: { type: objectRef, objectType: Room }
    rules:
      - { op: modifyObject, objectType: Room, set: { status: suspended } }
```

Fix: Add `object:` with a parameter. To change several objects at once, use a parameter of type `objectRef[]`.

### `rule-end-missing`

A link rule does not say which objects it links.

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      status: string
  Booking:
    primaryKey: bookingId
    properties:
      bookingId: string
      startsAt: { type: timestamp, required: true }
linkTypes:
  bookingRoom:
    from: { objectType: Booking, name: room, cardinality: one }
    to: { objectType: Room, name: bookings, cardinality: many }
actionTypes:
  reserveRoom:
    parameters:
      bookingId: { type: string }
      startsAt: { type: timestamp }
      room: { type: objectRef, objectType: Room }
    rules:
      - { op: createObject, objectType: Booking, set: { bookingId: $bookingId, startsAt: $startsAt } }
      - { op: createLink, linkType: bookingRoom, from: bookingId }
```

Fix: Write both `from` and `to`.

### `create-key-unset`

A rule creates an object without its primary key.

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      status: string
  Booking:
    primaryKey: bookingId
    properties:
      bookingId: string
      startsAt: { type: timestamp, required: true }
actionTypes:
  reserveRoom:
    parameters:
      bookingId: { type: string }
      startsAt: { type: timestamp }
      room: { type: objectRef, objectType: Room }
    rules:
      - { op: createObject, objectType: Booking, set: { startsAt: $startsAt } }
```

Fix: Set the primary key. When the system makes the value, add `generated: true` to the property instead.

### `create-required-unset`

A rule creates an object without a value for a property that has `required: true`.

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      status: string
  Booking:
    primaryKey: bookingId
    properties:
      bookingId: string
      startsAt: { type: timestamp, required: true }
actionTypes:
  reserveRoom:
    parameters:
      bookingId: { type: string }
      startsAt: { type: timestamp }
      room: { type: objectRef, objectType: Room }
    rules:
      - { op: createObject, objectType: Booking, set: { bookingId: $bookingId } }
```

Fix: Set the property, add `generated: true` when the system makes the value, or remove `required: true`.

### `foreign-key-type`

The property that stores the link has another type than the primary key of the linked type.

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      floor: integer
      status: string
  Booking:
    primaryKey: bookingId
    properties:
      bookingId: string
      roomNumber: integer
      startsAt: { type: timestamp, required: true }
linkTypes:
  bookingRoom:
    from: { objectType: Booking, name: room, cardinality: one }
    to: { objectType: Room, name: bookings, cardinality: many }
    foreignKey: Booking.roomNumber
```

Fix: Give both properties the same type.

### `set-value-type`

A fixed value in `set` does not fit the type of the property.

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      status: string
  Booking:
    primaryKey: bookingId
    properties:
      bookingId: string
      startsAt: { type: timestamp, required: true }
actionTypes:
  reserveRoom:
    parameters:
      bookingId: { type: string }
      startsAt: { type: timestamp }
      room: { type: objectRef, objectType: Room }
    rules:
      - { op: createObject, objectType: Booking, set: { bookingId: $bookingId, startsAt: 2026-12-29T10:00:00 } }
```

Fix: Write a value of the type. A `timestamp` needs its offset, such as `2026-12-29T10:00:00+09:00`; a `date` is `2026-12-29`.

### `set-enum-value`

A fixed value in `set` is not in the `enum` of the property.

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      status: { type: string, enum: [active, suspended] }
  Booking:
    primaryKey: bookingId
    properties:
      bookingId: string
      startsAt: { type: timestamp, required: true }
actionTypes:
  reserveRoom:
    parameters:
      bookingId: { type: string }
      startsAt: { type: timestamp }
      room: { type: objectRef, objectType: Room }
    rules:
      - { op: modifyObject, objectType: Room, object: room, set: { status: closed } }
objects:
  Room:
    - { roomId: R-1, status: active }
    - { roomId: R-2, status: suspended }
```

Fix: Use one of the values in the message, or add the value to the `enum`.

### `set-parameter-type`

A parameter in `set` has another type than the property, or its `enum` has a value that the property does not take. A parameter of type `objectRef` counts as the primary key of the object.

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      status: string
  Booking:
    primaryKey: bookingId
    properties:
      bookingId: string
      startsAt: { type: timestamp, required: true }
actionTypes:
  reserveRoom:
    parameters:
      bookingId: { type: string }
      startsAt: { type: timestamp }
      room: { type: objectRef, objectType: Room }
    rules:
      - { op: createObject, objectType: Booking, set: { bookingId: $bookingId, startsAt: $room } }
```

Fix: Use another parameter, or give both the same type.

### `set-parameter-open`

The property has an `enum`, but the parameter can be any string. This may be what you want: the implementation then has to reject other values.

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      status: { type: string, enum: [active, suspended] }
  Booking:
    primaryKey: bookingId
    properties:
      bookingId: string
      startsAt: { type: timestamp, required: true }
actionTypes:
  reserveRoom:
    parameters:
      bookingId: { type: string }
      startsAt: { type: timestamp }
      status: { type: string }
      room: { type: objectRef, objectType: Room }
    rules:
      - { op: modifyObject, objectType: Room, object: room, set: { status: $status } }
```

Fix: Give the parameter the `enum` with the values a caller may choose.

## Examples

### `example-expect-invalid`

`expect` is neither `accepted` nor `{ rejectedBy: [id, ...] }` with at least one `id`.

```yaml
exprLanguage: cel
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    validations:
      - { id: open, description: Open., expr: "room.roomId != ''" }
    examples:
      - { name: Closed room, input: { room: R-1 }, expect: rejected }
    rules:
      - { op: modifyObject, objectType: Room, object: room }
objects:
  Room: [{ roomId: R-1 }]
```

Fix: Write `accepted`, or the `id` of every validation that is not met.

### `example-rejected-by-unknown`

`rejectedBy` names a validation that the action does not have.

```yaml
exprLanguage: cel
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    validations:
      - { id: open, description: Open., expr: "room.roomId != ''" }
    examples:
      - { name: Closed room, input: { room: R-1 }, expect: { rejectedBy: [opened] } }
    rules:
      - { op: modifyObject, objectType: Room, object: room }
objects:
  Room: [{ roomId: R-1 }]
```

Fix: Use the `id` of a validation of the action. Add an `id` to the validation if it has none.

### `example-value-invalid`

A value does not fit the type or the `enum` of the parameter or the property. `now` must be a time with its offset.

```yaml
exprLanguage: cel
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    examples:
      - { name: Open room, now: 2026-12-29, input: { room: R-1 }, expect: accepted }
    rules:
      - { op: modifyObject, objectType: Room, object: room }
objects:
  Room: [{ roomId: R-1 }]
```

Fix: Write a value of the type, such as `2026-12-29T10:00:00+09:00`.

### `example-input-missing`

A required parameter has no value, neither in the example nor in `exampleDefaults`.

```yaml
exprLanguage: cel
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    examples:
      - { name: Open room, expect: accepted }
    rules:
      - { op: modifyObject, objectType: Room, object: room }
objects:
  Room: [{ roomId: R-1 }]
```

Fix: Add the value to `input`, or to `exampleDefaults` when all examples share it.

### `example-actor-invalid`

The person who acts is missing, is written in `input`, or is given for an action that has no parameter with `from: actor`.

```yaml
exprLanguage: cel
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    examples:
      - { name: Open room, actor: U-1, input: { room: R-1 }, expect: accepted }
    rules:
      - { op: modifyObject, objectType: Room, object: room }
objects:
  Room: [{ roomId: R-1 }]
```

Fix: Write `actor` exactly when a parameter has `from: actor`.

### `example-now-missing`

An expression uses `now`, but the example does not say when the action runs. The tools never use the current time, because the result would change from day to day.

```yaml
exprLanguage: cel
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    validations:
      - { id: open, description: Open., expr: "room.roomId != '' && now > timestamp('2026-01-01T00:00:00Z')" }
    examples:
      - { name: Open room, input: { room: R-1 }, expect: accepted }
      - { name: Before 2026, now: "2025-12-31T00:00:00Z", input: { room: R-1 }, expect: { rejectedBy: [open] } }
    rules:
      - { op: modifyObject, objectType: Room, object: room }
objects:
  Room: [{ roomId: R-1 }]
```

Fix: Add `now` to the example or to `exampleDefaults`.

### `example-object-missing`

The example uses an object that is neither in `objects:` nor in `given`.

```yaml
exprLanguage: cel
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    examples:
      - { name: Open room, input: { room: R-2 }, expect: accepted }
    rules:
      - { op: modifyObject, objectType: Room, object: room }
objects:
  Room: [{ roomId: R-1 }]
```

Fix: Fix the key, or add the object to `given`.

### `example-mismatch`

The expressions do not give the result that the example expects. The message has the expression and the values it used.

```yaml
exprLanguage: cel
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    validations:
      - { id: open, description: Room R-1 is open., expr: "room.roomId != 'R-1'" }
    examples:
      - { name: Room R-1, input: { room: R-1 }, expect: accepted }
      - { name: Room R-2, input: { room: R-2 }, expect: { rejectedBy: [open] } }
    rules:
      - { op: modifyObject, objectType: Room, object: room }
objects:
  Room: [{ roomId: R-1 }, { roomId: R-2 }]
```

Fix: Find out which is wrong, the expression or the example, and correct that one.

### `example-expr-error`

An expression failed with the data of the example, usually because a value is not there.

```yaml
exprLanguage: cel
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      name: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    validations:
      - { id: named, description: The room has a name., expr: "room.name != ''" }
    examples:
      - { name: No name, input: { room: R-1 }, expect: { rejectedBy: [named] } }
      - { name: With a name, input: { room: R-1 }, given: { Room: [{ roomId: R-1, name: Blue }] }, expect: accepted }
    rules:
      - { op: modifyObject, objectType: Room, object: room }
objects:
  Room: [{ roomId: R-1 }]
```

Fix: Check first that the value is there: `has(room.name) && room.name != ''`.

### `example-not-evaluated`

Some conditions were not compared with the examples: the file has no `exprLanguage: cel`, a validation has no `expr` or uses `matches` or is nested too deeply, the file has 5,000 objects or more, or its examples take too many steps. The message says which. Reported once per action.

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    validations:
      - { id: open, description: Open., expr: "room.roomId != ''" }
    examples:
      - { name: Open room, input: { room: R-1 }, expect: accepted }
      - { name: Closed room, input: { room: R-2 }, expect: { rejectedBy: [open] } }
    rules:
      - { op: modifyObject, objectType: Room, object: room }
objects:
  Room: [{ roomId: R-1 }, { roomId: R-2 }]
```

Fix: Add what the message names, or cover the condition with the tests of your implementation.

### `validation-example-missing`

The action has examples, but some validations have no example that is rejected by them, or none that passes them. Reported once per action, and only for actions with examples.

```yaml
exprLanguage: cel
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    validations:
      - { id: open, description: Open., expr: "room.roomId != ''" }
    examples:
      - { name: Open room, input: { room: R-1 }, expect: accepted }
    rules:
      - { op: modifyObject, objectType: Room, object: room }
objects:
  Room: [{ roomId: R-1 }]
```

Fix: Add an example just inside the limit and one just outside it.

## Example objects

### `object-key-missing`

An example has no value for the primary key.

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
objects:
  Room:
    - {}
```

Fix: Give the example its primary key.

### `object-key-duplicate`

Two examples of one type have the same primary key.

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
objects:
  Room:
    - { roomId: R-1 }
    - { roomId: R-1 }
```

Fix: Change one of the keys, or remove one of the examples.

### `object-field-unknown`

An example has a field that is neither a property of its type nor a link.

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
objects:
  Room:
    - { roomId: R-1, flour: 3 }
```

Fix: Fix the spelling, or add the property to the type.

### `object-value-type`

A value in an example does not fit the type of the property. Text in quotes, such as `"4"`, is not a number. A list goes only into a list property.

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      capacity: integer
objects:
  Room:
    - { roomId: R-1, capacity: "4" }
```

Fix: Write a value of the type.

### `object-enum-value`

A value in an example is not in the `enum` of the property.

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      status: { type: string, enum: [active, suspended] }
objects:
  Room:
    - { roomId: R-1, status: closed }
```

Fix: Use one of the values in the message, or add the value to the `enum`.

### `object-required-missing`

An example has no value for a property that has `required: true`.

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      capacity: { type: integer, required: true }
objects:
  Room:
    - { roomId: R-1 }
```

Fix: Add the value, or remove `required: true` when objects may go without it.

### `object-link-missing`

An example is linked to an object that has no example, although its type has others.

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      status: string
  Booking:
    primaryKey: bookingId
    properties:
      bookingId: string
      startsAt: timestamp
linkTypes:
  bookingRoom:
    from: { objectType: Booking, name: room, cardinality: one }
    to: { objectType: Room, name: bookings, cardinality: many }
objects:
  Room:
    - { roomId: R-1 }
  Booking:
    - { bookingId: B-1, room: R-9 }
```

Fix: Fix the key, or add the example it names.

### `object-link-cardinality`

An example has two or more objects at a link end with `cardinality: one`. Links written on the other side count too.

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      status: string
  Booking:
    primaryKey: bookingId
    properties:
      bookingId: string
      startsAt: timestamp
linkTypes:
  bookingRoom:
    from: { objectType: Booking, name: room, cardinality: one }
    to: { objectType: Room, name: bookings, cardinality: many }
objects:
  Room:
    - { roomId: R-1 }
    - { roomId: R-2 }
  Booking:
    - { bookingId: B-1, room: [R-1, R-2] }
```

Fix: Keep one, or change the end to `cardinality: many`.

### `objects-truncated`

There are more than 5,000 example objects. The rest are not read.

Fix: Keep a few examples per type. `objects:` is for examples, not for data.

## Requirements

### `requirement-undefined`

A reference uses an ID that is not in the `requirements:` registry.

```yaml
requirements:
  REQ-001: Members can book a room
objectTypes:
  Room:
    requirements: [REQ-001, REQ-010]
    primaryKey: roomId
    properties:
      roomId: string
```

Fix: Fix the ID, or add the requirement to the registry.

### `requirement-registry-missing`

Elements refer to requirements, but the file has no registry. Reported once.

```yaml
objectTypes:
  Room:
    requirements: [REQ-001]
    primaryKey: roomId
    properties:
      roomId: string
```

Fix: Add a top-level `requirements:` with an ID and a title for each requirement.

### `requirement-unreferenced`

No element refers to this requirement.

```yaml
requirements:
  REQ-001: Members can book a room
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
```

Fix: Add the ID to the element that realizes the requirement. If none does yet, the ontology is missing something.

### `requirement-duplicate-reference`

One list has the same ID twice.

```yaml
requirements:
  REQ-001: Members can book a room
objectTypes:
  Room:
    requirements: [REQ-001, REQ-001]
    primaryKey: roomId
    properties:
      roomId: string
```

Fix: Remove the repeated ID.

### `requirement-id-invalid`

An ID has a character that IDs cannot have, or is longer than 64 characters.

```yaml
requirements:
  REQ 1: Members can book a room
```

Fix: Use letters, digits, `_`, `-` and `.`, starting with a letter, such as `REQ-001`.

### `requirement-title-missing`

A registry entry has no `title`.

```yaml
requirements:
  REQ-001: { source: requirements.md }
objectTypes:
  Room:
    requirements: [REQ-001]
    primaryKey: roomId
    properties:
      roomId: string
```

Fix: Add a short `title`.

## Expressions

### `expr-language-unknown`

`exprLanguage` has another value than `cel`, or none.

```yaml
exprLanguage: javascript
```

Fix: Write `exprLanguage: cel`, or remove the line. Without it, the tools do not read the expressions.

### `expr-syntax`

The file says `exprLanguage: cel`, but the expression is not valid CEL.

```yaml
exprLanguage: cel
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    validations:
      - description: Room R-1 stays open.
        expr: room.roomId = 'R-1'
    rules:
      - { op: modifyObject, objectType: Room, object: room }
```

Fix: Fix the expression at the position shown. If it is a note, move it to `description` and remove `expr`, which is not required.

### `expr-unknown-name`

The expression uses a name that is not a parameter of the action, or not a property or a link of the object before the dot. A name that `as` gives is not available either: the condition is checked before the rules run.

```yaml
exprLanguage: cel
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    validations:
      - description: Only this room.
        expr: room.roomID == 'R-1'
    rules:
      - { op: modifyObject, objectType: Room, object: room }
```

Fix: Fix the name. If there is a similar one, the message gives it.

### `expr-unknown-function`

There is no such function, or it does not take these arguments.

```yaml
exprLanguage: cel
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    validations:
      - description: Only this room.
        expr: count(room.roomId) > 3
    rules:
      - { op: modifyObject, objectType: Room, object: room }
```

Fix: Use a function of CEL, or `date`, `dateIn`, `daysBetween` or `abs`. See [Expressions](object-ontology-format.md#expressions).

### `expr-type`

The expression compares or combines values of types that do not go together. An `integer` is `int`, a `decimal` is `double`, and `double == int` means that a decimal is compared with a whole number.

```yaml
exprLanguage: cel
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    validations:
      - description: Only this room.
        expr: room == 'R-1'
    rules:
      - { op: modifyObject, objectType: Room, object: room }
```

Fix: Compare values of one type: `room.roomId == 'R-1'`, `price == 1.0`.

### `expr-not-boolean`

The result of the expression is not true or false.

```yaml
exprLanguage: cel
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    validations:
      - description: Only this room.
        expr: room.roomId
    rules:
      - { op: modifyObject, objectType: Room, object: room }
```

Fix: Write a condition, such as a comparison.

### `expr-enum-value`

The expression compares a property or a parameter with a text that its `enum` does not have, so the result never changes.

```yaml
exprLanguage: cel
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      status: { type: string, enum: [active, suspended] }
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    validations:
      - description: The room is open.
        expr: room.status == 'open'
    rules:
      - { op: modifyObject, objectType: Room, object: room }
```

Fix: Use one of the values in the message, or add the value to the `enum`.

### `expr-literal-invalid`

The text given to `timestamp()`, `duration()` or `date()` cannot be read. Durations have no days: 30 days are `720h`.

```yaml
exprLanguage: cel
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    validations:
      - description: Only this room.
        expr: now < timestamp('2026-12-29')
    rules:
      - { op: modifyObject, objectType: Room, object: room }
```

Fix: Write `timestamp('2026-12-29T10:00:00+09:00')`, `duration('1h30m')` or `date('2026-12-29')`.

### `expr-constant`

The expression uses no parameter and not `now`, so its result is always the same.

```yaml
exprLanguage: cel
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    validations:
      - description: Only this room.
        expr: 1 == 1
    rules:
      - { op: modifyObject, objectType: Room, object: room }
```

Fix: Write the condition, or remove `expr`.

### `expr-reserved-name`

A parameter, a property or a link end has a name that expressions cannot use. For a parameter these are the reserved words of CEL, such as `package` or `in`, and `now`; for a property or a link end, only `in`, `true`, `false` and `null`. A parameter named `params` can be used, but it hides the `params` that tells which inputs were passed. Reported only in files with `exprLanguage: cel`.

```yaml
exprLanguage: cel
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      package: { type: string }
      room: { type: objectRef, objectType: Room, required: true }
    rules:
      - { op: modifyObject, objectType: Room, object: room }
```

Fix: Rename it. If no expression needs it, you can leave it.

## Not used

### `enum-value-unreachable`

No action sets the property to these values, and no example has them. An action may be missing, or a value may be left over. Checked only for properties that some action sets, and not when an action takes any string.

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
      status: { type: string, enum: [active, suspended] }
  Booking:
    primaryKey: bookingId
    properties:
      bookingId: string
      startsAt: { type: timestamp, required: true }
actionTypes:
  reserveRoom:
    parameters:
      bookingId: { type: string }
      startsAt: { type: timestamp }
      room: { type: objectRef, objectType: Room }
    rules:
      - { op: modifyObject, objectType: Room, object: room, set: { status: suspended } }
```

Fix: Add the action that sets the value, or an example that has it when objects start with it. If nothing uses the value, remove it.

### `action-no-rules`

The action has no `rules`, so the ontology does not say what it changes.

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    description: Suspend a room.
```

Fix: Write what the action changes in `rules`. Leave it as it is when the action changes nothing in the ontology.

### `validation-no-expr`

Some validations of the action have a description but no `expr`. Reported once per action.

```yaml
objectTypes:
  Room:
    primaryKey: roomId
    properties:
      roomId: string
actionTypes:
  suspendRoom:
    parameters:
      room: { type: objectRef, objectType: Room, required: true }
    validations:
      - Only an administrator may do this.
    rules:
      - { op: modifyObject, objectType: Room, object: room }
```

Fix: Add an `expr` when the condition can be written as one. It is not required.

### `requirement-source-missing`

The file in `source` does not exist. The path is relative to the ontology file, and the part after `#` is left out. URLs and absolute paths are not checked, nor are ontologies that are not saved yet.

```yaml
requirements:
  REQ-001: { title: Members can book a room, source: requirement.md }
objectTypes:
  Room:
    requirements: [REQ-001]
    primaryKey: roomId
    properties:
      roomId: string
```

Fix: Fix the path, or remove `source`.

## Info

### `namespace-ambiguous`

There is no `namespace`, and `name` has characters other than ASCII. The namespace is made from the ASCII letters and digits of `name`, so another ontology may get the same one.

```yaml
name: 会議室予約
```

Fix: Write `namespace`.

### `namespace-shared`

Two or more of the files that `oont validate` checked have the same namespace, so elements with the same name get the same IRI. Only the CLI reports it.

Fix: Give each ontology its own `namespace`.
