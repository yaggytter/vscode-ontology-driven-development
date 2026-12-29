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
| [`object-key-missing`](#object-key-missing) | error |
| [`object-key-duplicate`](#object-key-duplicate) | error |
| [`object-field-unknown`](#object-field-unknown) | warning |
| [`objects-truncated`](#objects-truncated) | warning |
| [`requirement-undefined`](#requirement-undefined) | error |
| [`requirement-registry-missing`](#requirement-registry-missing) | warning |
| [`requirement-unreferenced`](#requirement-unreferenced) | warning |
| [`requirement-duplicate-reference`](#requirement-duplicate-reference) | warning |
| [`requirement-id-invalid`](#requirement-id-invalid) | error |
| [`requirement-title-missing`](#requirement-title-missing) | error |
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

The field takes only certain values, and this is not one of them.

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

Fix: Use one of the values in the message.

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

Two elements that share one name space have the same name: an object type and an interface, or a property and a link side.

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

`primaryKey`, `titleProperty`, `foreignKey` or `set` names a property that the type does not have.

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
    reversedBy: [resumeRoom]
  resumeRoom: {}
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
```

Fix: Remove one of them, or split the action in two: one that asks, and one that a person approves.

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
