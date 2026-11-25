# Bridge

> **Source**: a paraphrase of <https://refactoring.guru/design-patterns/bridge>. This file copies no text. The source page has the full explanation and code in 10 languages.

- **Category**: Structural

## Intent

The pattern divides a large class into two separate hierarchies. A set of closely related classes can also be the start point. One hierarchy is the abstraction. The other is the implementation. You can develop each one independently.

## Problem

A class hierarchy extends in two independent dimensions. Example: reports that must also have different output formats. Each combination of a report and a format needs one subclass.

Thus the hierarchy grows exponentially. A new shape needs one subclass for each style, and a new style needs one subclass for each shape.

## Solution

Extension in two independent dimensions is a very frequent problem with class inheritance. The pattern replaces inheritance with object composition. Put one dimension in a new class hierarchy of its own. The original class does not keep all the state and behavior itself. It gets a reference field to an object of the new hierarchy and sends the work of that dimension to that object. This reference is the bridge between the two hierarchies. After this change, you can add to one hierarchy and not change the other.

### Abstraction and Implementation

The "Gang of Four" book defines the pattern with the terms *abstraction* and *implementation*.

- The *abstraction*, or *interface*, is the layer of high-level control for an entity. It does no real work itself. It sends the work to the implementation layer, or *platform*.
- These terms do not mean the interfaces or the abstract classes of your programming language.

In a real application, the abstraction can be a graphical user interface (GUI). The implementation can be the operating system API that the GUI calls.

Such an application can extend in two independent directions:

- More than one GUI, for example one for regular users and one for administrators.
- More than one API, for example to run the application on Windows, Linux, and macOS.

In the worst case, the code has hundreds of conditionals that connect the types of GUI to the different APIs.

You can put the code of each combination of interface and platform in a separate class. But each new GUI or API then needs more classes, so the hierarchy grows exponentially.

With the pattern, the GUI layer is the abstraction hierarchy. The APIs of the operating systems are the implementation hierarchy.

The abstraction object controls how the application looks. The linked implementation object does the real work. Implementations that follow a common interface are interchangeable. Thus one GUI can work on Windows and on Linux. You can change the GUI classes and not touch the API classes. A new operating system needs only one new subclass in the implementation hierarchy.

## Structure

```mermaid
classDiagram
    class Client
    class Abstraction {
        -i: Implementation
        +feature1()
        +feature2()
    }
    class RefinedAbstraction {
        +featureN()
    }
    class Implementation {
        <<interface>>
        +method1()
        +method2()
        +method3()
    }
    class ConcreteImplementations
    Client --> Abstraction
    Abstraction o-- Implementation
    Abstraction <|-- RefinedAbstraction
    Implementation <|.. ConcreteImplementations
    note for Client "abstraction.feature1()"
    note for Abstraction "feature1(): i.method1()\nfeature2(): i.method2()\ni.method3()"
    note for RefinedAbstraction "featureN(): i.methodN()\ni.methodM()\nThis subclass is optional."
```

Roles:

1. **Abstraction** gives the high-level control logic. It uses the implementation object for the real low-level work.
2. **Implementation** declares the interface that all concrete implementations have in common.
   - An abstraction can communicate with an implementation object only through the methods that this interface declares.
   - The two can have the same list of methods. More usually, the abstraction declares complicated behaviors that use many primitive operations of the implementation.
3. **Concrete Implementations** contain the code for one platform.
4. **Refined Abstractions** give variants of the control logic. Like their parent, they use the general implementation interface to work with different implementations.
5. **Client** usually works only with the abstraction. But the client must link the abstraction object to one of the implementation objects.

## Sketch

```text
// Implementation hierarchy.
interface MessageChannel
    method send(recipient, text)

class EmailChannel implements MessageChannel
    method send(recipient, text)
        smtp.deliver(recipient.email, text)

class SmsChannel implements MessageChannel
    method send(recipient, text)
        gateway.post(recipient.phone, shorten(text, 160))

// Abstraction hierarchy.
class Notification
    field channel: MessageChannel
    constructor(channel: MessageChannel)
        this.channel = channel
    method notify(recipient, text)
        channel.send(recipient, text)

class UrgentNotification extends Notification
    method notify(recipient, text)
        channel.send(recipient, "URGENT: " + text)
        channel.send(recipient.manager, "URGENT: " + text)

// The client connects one abstraction to one implementation.
alert = new UrgentNotification(new SmsChannel())
alert.notify(onCallEngineer, "Disk full on db-2")
```

## Use it when

- A monolithic class has more than one variant of a function, and you want to divide it into an orderly structure. Example: the class can work with different database servers.
  - A larger class is more difficult to understand and slower to change.
  - A change to one variant can need changes in all of the class. This frequently causes errors or missed side effects.
  - The pattern divides the class into more than one hierarchy. You can change each hierarchy independently. Maintenance is easier, and the risk to existing code decreases.
- You must extend a class in more than one orthogonal (independent) dimension.
  - Give each dimension its own class hierarchy. The original class sends the related work to objects of those hierarchies.
- You must be able to change the implementation at runtime.
  - This is optional. To replace the implementation object in the abstraction, you set a new value in a field.
  - This possibility is the main reason why many people confuse this pattern with [Strategy](strategy.md). A pattern is more than one way to arrange your classes. It can also tell the intent and the problem that it solves.

## How to implement

1. Find the orthogonal dimensions in your classes. Examples: abstraction and platform, domain and infrastructure, front end and back end, interface and implementation.
2. Find the operations that the client needs. Define them in the base abstraction class.
3. Find the operations that all platforms have. The general implementation interface declares the ones that the abstraction needs.
4. Create one concrete implementation class for each platform of your domain. Make sure that each class follows the implementation interface.
5. Add a reference field of the implementation type to the abstraction class. The object in that field does most of the work for the abstraction.
6. If there are more variants of the high-level logic, extend the base abstraction class. Create one refined abstraction for each variant.
7. The client code gives an implementation object to the constructor of the abstraction. This connects the two objects. After that, the client can ignore the implementation and use only the abstraction.

## Benefits

- You can create classes and applications that are independent of the platform.
- The client code uses high-level abstractions and does not see the details of the platform.
- Open/Closed Principle: you can add abstractions and implementations independently of each other.
- Single Responsibility Principle: the abstraction contains the high-level logic. The implementation contains the details of the platform.

## Costs

- If you apply the pattern to a class with high cohesion, the code can become more complicated.

## Relations

- Usually, you design [Bridge](bridge.md) at the start. Then you can develop the parts of an application independently. You usually use [Adapter](adapter.md) with an existing application. It makes classes work together that are otherwise not compatible.
- [Bridge](bridge.md), [State](state.md), and [Strategy](strategy.md) have very similar structures. To some degree, [Adapter](adapter.md) also has this structure. All of them use composition: they send work to other objects. But each pattern solves a different problem. A pattern is more than one way to arrange your code. It can also tell other developers which problem it solves.
- You can use [Abstract Factory](abstract-factory.md) together with [Bridge](bridge.md). This is useful when some abstractions of [Bridge](bridge.md) work only with specific implementations. Then [Abstract Factory](abstract-factory.md) can contain these relations and hide their complexity from the client code.
- You can use [Builder](builder.md) together with [Bridge](bridge.md). The director has the role of the abstraction. The different builders have the role of the implementations.
