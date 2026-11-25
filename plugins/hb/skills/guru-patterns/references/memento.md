# Memento

> **Source**: a paraphrase of <https://refactoring.guru/design-patterns/memento>. This file copies no text. The source page has the full explanation and code in 10 languages.

- **Category**: Behavioral
- **Other name**: Snapshot

## Intent

Save the state of an object and restore it later. Do not show the details of the object implementation.

## Problem

An application must undo operations. A direct approach: record the state of all objects before each operation. To undo, restore the objects from the latest snapshot.

- A snapshot copies all fields of an object. But most objects keep their important data in private fields.
- Public state causes a different problem. Each later change to the fields of a class also needs a change to the classes that copy its state.
- The history keeps many snapshot containers, probably of one class with almost no methods and many fields that copy the source state.
- Other objects must read and write the snapshot, so its fields must probably be public. Then all state of the source object becomes visible, also its private state. Other classes depend on each small change to the snapshot class.

Thus you must show all internal details and make the classes fragile, or hide the state and make snapshots impossible.

## Solution

The cause of these problems is broken encapsulation. Some objects take the private data of other objects to do an action. The owner of the data must do the action itself.

- The owner of the state, the **originator**, makes its own snapshots, because it can read all of its state.
- The pattern keeps the copy of the state in a special object, the **memento**. Only the object that made the memento can read its contents.
- Other objects use a limited memento interface. It can give metadata, such as the creation time or the operation name, but not the saved state.
- Other objects, usually named **caretakers**, keep mementos. A caretaker uses only the limited interface and cannot change the saved state. The originator reads all memento fields and can restore its state at any time.
- Example: a history class is the caretaker. It adds a memento to a stack before each operation. The user interface can show the stack as a list of past operations.
- To undo, the history gives the latest memento to the originator. The originator restores its state from it.

## Structure

Classic implementation, for languages with nested classes:

```mermaid
classDiagram
    class Originator {
        -state
        +save() Memento
        +restore(m: Memento)
    }
    class Memento {
        -state
        -Memento(state)
        -getState()
    }
    class Caretaker {
        -originator
        -history: Memento[]
        +doSomething()
        +undo()
    }
    Originator ..> Memento
    Caretaker o-- Memento
    note for Caretaker "doSomething():\nm = originator.save()\nhistory.push(m)\n// originator.change()\n\nundo():\nm = history.pop()\noriginator.restore(m)"
```

Roles:

1. **Originator** makes snapshots of its own state and restores its state from them.
2. **Memento** is a value object that is a snapshot of the originator state. Usually it is immutable and gets its data one time, through the constructor.
3. **Caretaker** knows when and why to save the originator state, and when to restore it.
   - A caretaker can keep a stack of mementos. To go back, it gives the top memento to the restore method of the originator.
4. The originator contains the memento class as a nested class. Thus the originator can use the private members of the memento. The caretaker can keep mementos in a stack but cannot change their state.

Implementation with an intermediate interface, for languages without nested classes:

```mermaid
classDiagram
    class Memento {
        <<interface>>
    }
    class ConcreteMemento {
        -state
        +ConcreteMemento(state)
        +getState()
    }
    class Originator {
        -state
        +save() Memento
        +restore(m: Memento)
    }
    class Client {
        -originator
        -history: Memento[]
        +undo()
    }
    Memento <|.. ConcreteMemento
    Originator ..> ConcreteMemento
    Client o-- Memento
    note for Originator "restore(m):\ncm = (ConcreteMemento) m\nstate = cm.getState()"
```

Roles:

1. By agreement, caretakers use a memento only through an intermediate interface. This interface declares only the metadata methods of the memento.
2. Originators use the memento object directly, with the fields and methods of the memento class. The drawback: all members of the memento must be public.

Implementation with stricter encapsulation, when other classes must have no possible access to the state of the originator:

```mermaid
classDiagram
    class Originator {
        <<interface>>
        +save() Memento
    }
    class ConcreteOriginator {
        -state
        +save() Memento
        +setState(state)
    }
    class Memento {
        <<interface>>
        +restore()
    }
    class ConcreteMemento {
        -originator
        -state
        +ConcreteMemento(originator, state)
        +restore()
    }
    class Caretaker {
        -history: Memento[]
        +undo()
    }
    Originator <|.. ConcreteOriginator
    Originator ..> Memento
    Memento <|.. ConcreteMemento
    ConcreteOriginator --> ConcreteMemento
    ConcreteMemento --> ConcreteOriginator
    Caretaker o-- Memento
    note for ConcreteMemento "restore():\noriginator.setState(state)"
```

Roles:

1. There can be many types of originators and mementos. Each originator uses its applicable memento class. No originator and no memento shows its state.
2. Caretakers cannot change the state in mementos. The memento class has the restore method, so the caretaker does not depend on the originator.
3. Each memento keeps a link to the originator that made it. The originator gives itself and its state values to the memento constructor. If the originator has the applicable setters, the memento can restore its state.

## Sketch

```text
class Player                          // Originator
    private field health, position, inventory
    method save(): Checkpoint
        return new Checkpoint(health, position, inventory.copy())
    method restore(cp: Checkpoint)
        health = cp.health
        position = cp.position
        inventory = cp.inventory

    // Nested. Only Player can read the fields.
    class Checkpoint                  // Memento
        private field health, position, inventory, createdAt
        method label(): string
            return "Saved at " + createdAt

class Game                            // Caretaker
    field player: Player
    field checkpoints: Stack of Player.Checkpoint
    method enterLevel()
        checkpoints.push(player.save())
    method playerDied()
        if not checkpoints.isEmpty()
            player.restore(checkpoints.pop())
```

## Use it when

- You want snapshots of the state of an object, to restore a previous state.
  - The pattern makes full copies of the state, also the private fields, and keeps them apart from the object. Undo is the best-known use. Transactions also need it, for example to roll back an operation after an error.
- Direct access to the fields, getters, or setters of the object breaks its encapsulation.
  - The object makes its own snapshot. No other object can read the snapshot. Thus the state data stays safe.

## How to implement

1. Decide which class is the originator. Find out if the program has one central originator or many small ones.
2. Create the memento class. Declare fields that copy the fields of the originator.
3. Make the memento class immutable: data only through the constructor, and no setters.
4. If your language supports nested classes, put the memento in the originator. If not, extract an empty interface from the memento class. All other objects refer to the memento through this interface.
   - The interface can have metadata operations, but nothing that shows the originator state.
5. Add a method that makes mementos to the originator. It gives its state to the memento through constructor arguments.
   - The return type is the extracted interface, if one exists. Internally, the method uses the memento class directly.
6. Add a restore method to the originator. Its argument is a memento.
   - The parameter type is the extracted interface, if one exists. Then the originator casts the argument to the memento class to get full access.
7. The caretaker can be a command object, a history, or something different. It decides when to get a memento, how to keep it, and when to give it back to the originator.
8. You can move the link between caretakers and originators into the memento class. Then each memento must link to the originator that created it. The restore method also moves to the memento class.
   - This is useful only if the originator contains the memento class, or if the originator has sufficient setters to replace its state.

## Benefits

- You can make snapshots of the state of an object and not break its encapsulation.
- The caretaker keeps the history, so the originator code becomes simpler.

## Costs

- If clients make mementos too frequently, the application can use much memory.
- Caretakers must follow the lifecycle of the originator to remove old mementos.
- Most dynamic languages, such as PHP, Python, and JavaScript, cannot make sure that the state in the memento stays unchanged.

## Relations

- [Command](command.md) and [Memento](memento.md) can implement undo together. Commands change a target object. Mementos keep its state immediately before each command runs.
- With [Iterator](iterator.md), [Memento](memento.md) can record the current iteration state and restore it if necessary.
- Sometimes [Prototype](prototype.md) is a simpler alternative to [Memento](memento.md). The object to keep must be simple. It must have no external resource links, or links that are easy to make again.
