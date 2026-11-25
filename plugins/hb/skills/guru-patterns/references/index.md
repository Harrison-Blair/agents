# Pattern index

> **Source**: a paraphrase of <https://refactoring.guru/design-patterns/catalog> and the page of each pattern. This file copies no text.

Find the row whose problem agrees with your design problem. Then read the entry.

## Creational patterns

These patterns give ways to create objects that make code more flexible and easier to use again.

| Pattern | Problem that it solves |
| --- | --- |
| [Factory Method](factory-method.md) | The code creates objects of one concrete class in many places, and new variants of that class must be easy to add. |
| [Abstract Factory](abstract-factory.md) | The code must create families of related objects. Products of different families must not mix, and new families must be easy to add. |
| [Builder](builder.md) | An object needs many construction steps or has many optional parts. The constructor has too many parameters, or there are too many subclasses. |
| [Prototype](prototype.md) | The code must copy an object, but must not depend on the concrete class of the object or on its private fields. |
| [Singleton](singleton.md) | A class must have only one instance, for example for a shared resource. All code needs one access point to that instance. |

## Structural patterns

These patterns show ways to build larger structures from objects and classes. The structures stay flexible and efficient.

| Pattern | Problem that it solves |
| --- | --- |
| [Adapter](adapter.md) | The client must use a class whose interface is incompatible with the interface that the client expects. |
| [Bridge](bridge.md) | A class changes in two independent dimensions. A subclass for each combination makes the number of subclasses grow very fast. |
| [Composite](composite.md) | The data is a tree of simple items and containers. The client must use one item and a group of items in the same way. |
| [Decorator](decorator.md) | Objects need added behaviors at runtime, in different combinations. A subclass for each combination is not practical. |
| [Facade](facade.md) | The client needs only a small part of a complex subsystem, but it must initialize and coordinate many classes of the subsystem. |
| [Flyweight](flyweight.md) | A very large number of similar objects uses too much memory, because each object keeps a copy of the same data. |
| [Proxy](proxy.md) | The code must control access to an object. Examples are initialization on first use, an access check, a cache, a log, and a remote service. |

## Behavioral patterns

These patterns are about algorithms and about how objects divide responsibilities between them.

| Pattern | Problem that it solves |
| --- | --- |
| [Chain of Responsibility](chain-of-responsibility.md) | Different handlers can process a request. The sender does not know in advance which handler does it, or the handlers must run in sequence. |
| [Command](command.md) | Several senders must start the same operation, but must not contain or duplicate its code. Or the code must put operations in a queue, schedule them, record them, or undo them. |
| [Iterator](iterator.md) | The client must go through the elements of a collection, but must not depend on the internal structure of the collection. |
| [Mediator](mediator.md) | Many objects refer directly to each other. A change to one object makes changes to the others necessary, and no object is easy to use again. |
| [Memento](memento.md) | The code must save the state of an object and restore it later, but must not show the private fields of the object. |
| [Observer](observer.md) | Some objects must know when the state of a different object changes. The set of interested objects changes at runtime. |
| [State](state.md) | The behavior of an object depends on its state. Large conditionals in many methods select the behavior for each state. |
| [Strategy](strategy.md) | A class does one task with different algorithms. The client must select or replace the algorithm at runtime. |
| [Template Method](template-method.md) | Several classes contain almost the same algorithm with small differences. The common steps repeat in each class. |
| [Visitor](visitor.md) | A new operation must work on all classes of an object structure, but you do not want to change those classes. |
