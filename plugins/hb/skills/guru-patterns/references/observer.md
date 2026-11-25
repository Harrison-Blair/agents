# Observer

> **Source**: a paraphrase of <https://refactoring.guru/design-patterns/observer>. This file copies no text. The source page has the full explanation and code in 10 languages.

- **Category**: Behavioral
- **Other name**: Event-Subscriber, Listener

## Intent

Define a subscription mechanism. It tells many objects about the events that occur to an object that they watch.

## Problem

One object must know when a different object changes or becomes ready. There are two direct approaches, and both waste resources:

- The interested object checks the other object again and again. Most of these checks occur before the event and have no result.
- The other object tells all possible objects about each event. Then many objects get messages that they do not want.

## Solution

The object with the interesting state is frequently named the subject. Because it also tells other objects about its changes, the pattern names it the **publisher**. The objects that follow its changes are **subscribers**.

Give the publisher class a subscription mechanism, so that each object can subscribe to its events or cancel the subscription. The mechanism has two parts:

1. An array field with a list of references to subscriber objects.
2. Some public methods that add subscribers to that list and remove them from it.

When an important event occurs, the publisher goes through its subscribers. It calls a specific notification method on each one.

- An application can have many different subscriber classes for one publisher class. The publisher must not depend on all of them. Other people can use the publisher class, so you possibly do not know some subscriber classes in advance.
- Thus all subscribers must implement one interface. The publisher communicates with them only through that interface. The interface declares the notification method, with parameters that give context data about the event.
- If the application has different types of publishers, all publishers can also implement one interface. It declares only a few subscription methods. Then subscribers can watch any publisher and not depend on its concrete class.

## Structure

```mermaid
classDiagram
    class Publisher {
        -subscribers: Subscriber[]
        -mainState
        +subscribe(s: Subscriber)
        +unsubscribe(s: Subscriber)
        +notifySubscribers()
        +mainBusinessLogic()
    }
    class Subscriber {
        <<interface>>
        +update(context)
    }
    class ConcreteSubscribers {
        +update(context)
    }
    class Client
    Publisher o-- Subscriber
    Subscriber <|.. ConcreteSubscribers
    Client --> Publisher
    Client ..> ConcreteSubscribers
    note for Publisher "notifySubscribers():\nforeach (s in subscribers)\n  s.update(this)\n\nmainBusinessLogic():\nmainState = newState\nnotifySubscribers()"
    note for Client "s = new ConcreteSubscriber()\npublisher.subscribe(s)"
```

Roles:

1. **Publisher** sends events that other objects want. A change of its state or a behavior that it does causes an event. Its subscription mechanism lets subscribers join and leave the list.
2. When a new event occurs, the publisher goes through the subscription list. It calls the notification method of the subscriber interface on each subscriber object.
3. **Subscriber** declares the notification interface. Usually it has one `update` method. The method can have some parameters that give event details to the subscriber.
4. **Concrete Subscribers** do some actions when the publisher sends notifications. All of these classes implement one interface, so the publisher does not depend on concrete classes.
5. Usually subscribers need context data to handle the update correctly. Thus the publisher frequently gives this data to the notification method. It can also give itself, so that the subscriber gets any necessary data directly.
6. **Client** creates the publisher objects and the subscriber objects separately. Then it registers the subscribers for the updates of the publisher.

## Sketch

```text
interface BuildListener
    method onBuildFinished(build: BuildServer)

class BuildServer                      // Publisher
    field listeners: list of BuildListener
    field lastResult
    method subscribe(l: BuildListener)
        listeners.add(l)
    method unsubscribe(l: BuildListener)
        listeners.remove(l)
    method notifyListeners()
        for each l in listeners
            l.onBuildFinished(this)
    method runBuild()
        lastResult = compileAndTest()
        notifyListeners()

class ChatNotifier implements BuildListener
    method onBuildFinished(build)
        if build.lastResult.failed
            postMessage("Build failed")

class StatusBoard implements BuildListener
    method onBuildFinished(build)
        showColor(build.lastResult)

// Client
server = new BuildServer()
server.subscribe(new ChatNotifier())
server.subscribe(new StatusBoard())
server.runBuild()
```

## Use it when

- A change to the state of one object can make changes to other objects necessary. You do not know that set of objects in advance, or it changes dynamically.
  - This problem frequently occurs with classes of the graphical user interface. Example: you create custom button classes. Clients must attach their own code to your buttons, and that code must run when a user presses a button.
  - Any object that implements the subscriber interface can subscribe to the events of a publisher. Add the subscription mechanism to your buttons. Then clients attach their code through their own subscriber classes.
- Some objects must watch other objects only temporarily or only in specific conditions.
  - Subscribers can join or leave the dynamic list when necessary.

## How to implement

1. Divide your business logic into two parts. The core function, which does not depend on other code, becomes the publisher. The remaining code becomes subscriber classes.
2. Declare the subscriber interface, with at least one `update` method.
3. Declare the publisher interface. Add two methods: one adds a subscriber object to the list, and one removes it. Publishers must use subscribers only through the subscriber interface.
4. Choose the location of the subscription list and the subscription methods.
   - Usually this code is the same for all publisher types. Thus the usual place is an abstract class that implements the publisher interface. Concrete publishers inherit the subscription behavior from it.
   - For an existing class hierarchy, think about composition. A separate object contains the subscription logic, and all publishers use that object.
5. Create the concrete publisher classes. Each time something important occurs in a publisher, it must tell all its subscribers.
6. Implement the notification methods in the concrete subscriber classes. Most subscribers need some context data about the event. The notification method can get this data as an argument.
   - Alternatively, the subscriber gets the necessary data directly from the publisher after the notification. Then the publisher must give itself through the update method.
   - A less flexible option: link a publisher to the subscriber permanently through the constructor.
7. The client creates all necessary subscribers and registers them with the applicable publishers.

## Benefits

- Open/Closed Principle: you can add new subscriber classes and not change the publisher code. With a publisher interface, the opposite is also true.
- You can make relations between objects at run time.

## Costs

- The order in which subscribers get notifications is random.

## Relations

- [Chain of Responsibility](chain-of-responsibility.md), [Command](command.md), [Mediator](mediator.md), and [Observer](observer.md) are different ways to connect the senders and the receivers of requests:
  - [Chain of Responsibility](chain-of-responsibility.md) sends a request in sequence along a dynamic chain of possible receivers. The request stops when one receiver handles it.
  - [Command](command.md) makes connections in one direction between senders and receivers.
  - [Mediator](mediator.md) removes the direct connections between senders and receivers. They must communicate through a mediator object.
  - [Observer](observer.md) lets receivers subscribe to requests and cancel the subscription dynamically.
- The difference between [Mediator](mediator.md) and [Observer](observer.md) is frequently not clear. Usually you can implement either one. Sometimes you can apply both at the same time.
  - The main goal of a mediator is to remove the dependencies between a set of components. Each component depends only on one mediator object.
  - The goal of an observer is to make dynamic connections in one direction between objects. Some objects are subordinate to other objects.
  - A popular mediator implementation uses [Observer](observer.md). The mediator is the publisher. The components subscribe to its events and cancel the subscriptions. This mediator can look very similar to an observer.
  - But a mediator has other implementations. For example, you can link all components permanently to one mediator object. This implementation does not look like an observer, but it is still a mediator.
  - If all components are publishers with dynamic connections to each other, no central mediator exists. There is only a distributed set of observers.
