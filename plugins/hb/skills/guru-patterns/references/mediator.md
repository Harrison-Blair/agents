# Mediator

> **Source**: a paraphrase of <https://refactoring.guru/design-patterns/mediator>. This file copies no text. The source page has the full explanation and code in 10 languages.

- **Category**: Behavioral
- **Other name**: Intermediary, Controller

## Intent

Decrease disordered dependencies between objects. The objects do not communicate directly. They work together only through a mediator object.

## Problem

A group of components works together. Some components interact with other components.

- Example: a change in one component shows a hidden component.
- Example: one component must check the values of all other components before it saves the data.

As the application grows, these relations can become disordered. A change to one element can have an effect on other elements.

If this logic is in the code of each component, other groups cannot easily use the component classes. One component class depends on a different component. You must use all the classes of the group together, or none.

## Solution

Stop direct communication between the components that must become independent. They call a mediator object, which sends each call to the applicable components. Each component then depends on one mediator class, not on many components.

- The class of the group itself can be the mediator. It probably already knows all its components, so it needs no new dependencies.
- The largest change is in the components. The component that saves the data only tells the mediator about its event. The mediator does the checks itself or gives them to the other components. The saving component depends only on the mediator class.
- To decrease the dependency more, extract one interface for all mediator types. It declares the notification method for component events. Then the saving component works with any mediator that implements it.

The mediator contains the complex network of relations. A class with fewer dependencies is easier to change, extend, and use again.

## Structure

```mermaid
classDiagram
    class Mediator {
        <<interface>>
        +notify(sender)
    }
    class ConcreteMediator {
        -componentA
        -componentB
        -componentC
        -componentD
        +notify(sender)
        +reactOnA()
        +reactOnB()
        +reactOnC()
        +reactOnD()
    }
    class ComponentA {
        -m: Mediator
        +operationA()
    }
    class ComponentB {
        -m: Mediator
        +operationB()
    }
    class ComponentC {
        -m: Mediator
        +operationC()
    }
    class ComponentD {
        -m: Mediator
        +operationD()
    }
    Mediator <|.. ConcreteMediator
    ComponentA --> Mediator
    ComponentB --> Mediator
    ComponentC --> Mediator
    ComponentD --> Mediator
    ConcreteMediator *-- ComponentA
    ConcreteMediator *-- ComponentB
    ConcreteMediator *-- ComponentC
    ConcreteMediator *-- ComponentD
    note for ComponentD "operationD():\nm.notify(this)"
    note for ConcreteMediator "notify(sender):\nif (sender == componentA)\n  reactOnA()"
```

Roles:

1. **Components** are classes with business logic. Each one keeps a reference of the mediator interface type.
   - A component does not know the concrete mediator class. Thus you can link it to a different mediator and use it in other programs.
2. **Mediator** is an interface. It declares the methods that communicate with components. Usually it has only one notification method.
   - Components can give any context as arguments of this method, also their own objects. But the receiving component must not become dependent on the class of the sender.
3. **Concrete Mediators** contain the relations between components. They frequently keep references to all their components and sometimes control their lifecycle.
4. Components must not know about other components. When something important occurs in or to a component, the component only tells the mediator.
   - The mediator easily identifies the sender. This can be sufficient to decide which component to start in response.
   - For a component, the process is a black box. The sender does not know the handler. The receiver does not know the sender.

## Sketch

```text
interface Hub
    method notify(sender, event)

class Window
    field hub: Hub
    field isOpen
    method open()
        isOpen = true
        hub.notify(this, "opened")

class Thermostat
    field hub: Hub
    field current
    method measure(value)
        current = value
        hub.notify(this, "measured")

class Heater
    field hub: Hub
    method start()
    method stop()

class HomeHub implements Hub
    field window: Window
    field thermostat: Thermostat
    field heater: Heater
    method notify(sender, event)
        if event == "opened"
            heater.stop()
        else if event == "measured" and not window.isOpen
            if thermostat.current < 20
                heater.start()

// Each device knows only the Hub interface.
// The devices do not know about each other.
```

## Use it when

- Some classes are difficult to change because they have tight coupling to many other classes.
  - The pattern moves all relations between classes into a separate class. Then a change to one component has no effect on the others.
- You cannot use a component in a different program, because it depends too much on other components.
  - With the pattern, components do not know each other. They communicate only through a mediator. To use a component in a different application, give it a new mediator class.
- You create many component subclasses only to use some basic behavior in different contexts.
  - The mediator contains all relations between components. Thus a new mediator class can define new ways for the components to work together. You do not change the components.

## How to implement

1. Find a group of tightly coupled classes that more independence will help, for example for easier maintenance or reuse.
2. Declare the mediator interface with the communication protocol between mediators and components. Usually one notification method is sufficient.
   - The interface is important when components must work in different contexts. A component that uses the general interface can link to any mediator implementation.
3. Implement the concrete mediator class. Think about keeping references to all components in the mediator. Then any method of the mediator can call any component.
4. You can also make the mediator create and destroy the component objects. Then the mediator can look like an [Abstract Factory](abstract-factory.md) or a [Facade](facade.md).
5. Each component keeps a reference to the mediator object. Usually the constructor of the component gets the mediator as an argument and makes this link.
6. Change the components to call the notification method of the mediator, not other components. Move the code that calls other components into the mediator. The mediator runs it for each notification from that component.

## Benefits

- Single Responsibility Principle: the communication between components is in one place. Thus it is easier to understand and maintain.
- Open/Closed Principle: you can add new mediators and not change the components.
- The coupling between the components of a program decreases.
- You can use individual components again more easily.

## Costs

- Over time, a mediator can become a [God Object](https://refactoring.guru/antipatterns/god-object).

## Relations

- [Chain of Responsibility](chain-of-responsibility.md), [Command](command.md), [Mediator](mediator.md), and [Observer](observer.md) are different ways to connect the senders and the receivers of requests:
  - [Chain of Responsibility](chain-of-responsibility.md) sends a request in sequence along a dynamic chain of possible receivers. The request stops when one receiver handles it.
  - [Command](command.md) makes connections in one direction between senders and receivers.
  - [Mediator](mediator.md) removes the direct connections between senders and receivers. They must communicate through a mediator object.
  - [Observer](observer.md) lets receivers subscribe to requests and cancel the subscription dynamically.
- [Facade](facade.md) and [Mediator](mediator.md) have similar tasks. Both try to organize the work of many tightly coupled classes.
  - A facade gives a simpler interface to a subsystem of objects. It adds no new function. The subsystem does not know about the facade. The objects in the subsystem can communicate directly.
  - A mediator puts the communication between components in one place. The components know only the mediator object. They do not communicate directly.
- The difference between [Mediator](mediator.md) and [Observer](observer.md) is frequently not clear. Usually you can implement either one. Sometimes you can apply both at the same time.
  - The main goal of a mediator is to remove the dependencies between a set of components. Each component depends only on one mediator object.
  - The goal of an observer is to make dynamic connections in one direction between objects. Some objects are subordinate to other objects.
  - A popular mediator implementation uses [Observer](observer.md). The mediator is the publisher. The components subscribe to its events and cancel the subscriptions. This mediator can look very similar to an observer.
  - But a mediator has other implementations. For example, you can link all components permanently to one mediator object. This implementation does not look like an observer, but it is still a mediator.
  - If all components are publishers with dynamic connections to each other, no central mediator exists. There is only a distributed set of observers.
