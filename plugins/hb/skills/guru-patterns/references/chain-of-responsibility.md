# Chain of Responsibility

> **Source**: a paraphrase of <https://refactoring.guru/design-patterns/chain-of-responsibility>. This file copies no text. The source page has the full explanation and code in 10 languages.

- **Category**: Behavioral
- **Other name**: CoR, Chain of Command

## Intent

A request moves along a chain of handlers. Each handler that gets the request decides one of two things. It processes the request, or it sends the request to the next handler.

## Problem

A request must pass a sequence of checks before the system processes it. Upload examples: a size limit, a type check, and a virus scan. If one check fails, the next checks have no purpose.

Each new check makes the check code larger and less clear. A change to one check sometimes has an effect on other checks. Other components need only a subset of the checks. Thus you must copy parts of the code to use them again. The system becomes difficult to understand and costly to maintain.

## Solution

Move each check into its own class, a handler, with one method that does the check. The request is the argument of that method.

Link the handlers into a chain. Each handler has a field with a reference to the next handler. A handler processes the request and then sends it to the next handler. Thus each handler can process the request in turn. A handler can also decide to keep the request. Then the processing stops.

In a second approach, nearer to the standard pattern, a handler first decides if it can process the request. If it can, it does not send the request farther. Thus one handler or no handler processes the request. Graphical user interfaces frequently use this approach for events.

- Example: a request for a setting goes from a nested section to its parent, and then to the root section. The first section with the setting gives its value.
- You can always make a chain from a branch of an object tree.

All handler classes must implement one interface. A concrete handler knows only that the next handler has the handling method. Thus you can assemble chains at run time and not depend on concrete handler classes.

## Structure

```mermaid
classDiagram
    class Handler {
        <<interface>>
        +setNext(h: Handler)
        +handle(request)
    }
    class BaseHandler {
        <<abstract>>
        -next: Handler
        +setNext(h: Handler)
        +handle(request)
    }
    class ConcreteHandlers {
        +handle(request)
    }
    class Client
    Handler <|.. BaseHandler
    BaseHandler o-- Handler
    BaseHandler <|-- ConcreteHandlers
    Client --> Handler
    note for BaseHandler "handle(request):\nif (next != null)\n  next.handle(request)"
    note for ConcreteHandlers "handle(request):\nif (canHandle(request)) {\n  // ...\n} else {\n  parent::handle(request)\n}"
    note for Client "h1 = new HandlerA()\nh2 = new HandlerB()\nh3 = new HandlerC()\nh1.setNext(h2)\nh2.setNext(h3)\n// ...\nh1.handle(request)"
```

Roles:

1. **Handler** declares the interface that all concrete handlers have. Usually it has only one method that handles requests. Sometimes it also has a method that sets the next handler.
2. **Base Handler** is an optional class. It contains the boilerplate code that all handler classes share.
   - Usually, this class has a field with a reference to the next handler. The client assembles a chain through the constructor or the setter of each previous handler.
   - The class can also have a default handling behavior. It checks that a next handler exists and then sends the request to it.
3. **Concrete Handlers** contain the code that processes requests. For each request, a handler decides if it processes the request and if it sends it along the chain.
   - Usually a handler is self-contained and immutable. It gets all its data one time, through the constructor.
4. **Client** assembles a chain one time or dynamically, as the application logic requires. The client can send a request to any handler in the chain.

## Sketch

```text
interface Approver
    method setNext(next: Approver)
    method approve(expense)

abstract class BaseApprover implements Approver
    field next: Approver
    method setNext(next: Approver)
        this.next = next
    method approve(expense)
        if next != null
            next.approve(expense)

class TeamLead extends BaseApprover
    method approve(expense)
        if expense.amount <= 500
            record("approved by team lead")
        else
            super.approve(expense)

class Director extends BaseApprover
    method approve(expense)
        if expense.amount <= 10000
            record("approved by director")
        else
            super.approve(expense)

// Client
lead = new TeamLead()
lead.setNext(new Director())
lead.approve(new Expense(2400))
// The director approves. An amount above 10000 stays unhandled.
```

## Use it when

- Your program must process different types of requests in different ways, but you do not know the types and their sequence in advance.
  - Each handler in the chain gets a request in turn and can process it.
- You must run some handlers in a specified order.
  - You set the order of the links. All requests go through the chain in that order.
- The set of handlers and their order can change at run time.
  - With a setter for the reference field, you can add, remove, or reorder handlers dynamically.

## How to implement

1. Declare the handler interface. Write the signature of the method that handles requests.
   - Decide how the client gives the request data to the method. A request object as the argument gives the most flexibility.
2. To remove duplicate boilerplate code from the concrete handlers, you can make an abstract base handler class. It implements the handler interface.
   - This class has a field with a reference to the next handler.
   - Think about making the class immutable. To change chains at run time, add a setter for the reference field.
   - A default handling method can send the request to the next object, if one exists. Concrete handlers call the parent method to use it.
3. Create the concrete handler subclasses one at a time. Implement their handling methods. Each handler that gets a request must make two decisions:
   - Does it process the request?
   - Does it send the request along the chain?
4. The client assembles chains itself or gets completed chains from other objects. In the second case, factory classes assemble chains from the configuration or the environment settings.
5. The client can start the request at any handler. The request moves along the chain until one of these occurs:
   - A handler does not send it farther.
   - It gets to the end of the chain.
6. The chain is dynamic. Thus the client must be ready for these cases:
   - The chain can have only one link.
   - Some requests can stop before the end of the chain.
   - Other requests can get to the end and stay unhandled.

## Benefits

- You can control the order in which handlers process requests.
- Single Responsibility Principle: the classes that start operations are separate from the classes that do the operations.
- Open/Closed Principle: you can add handlers and not break the existing client code.

## Costs

- Some requests can stay unhandled.

## Relations

- [Chain of Responsibility](chain-of-responsibility.md), [Command](command.md), [Mediator](mediator.md), and [Observer](observer.md) are different ways to connect the senders and the receivers of requests:
  - [Chain of Responsibility](chain-of-responsibility.md) sends a request in sequence along a dynamic chain of possible receivers. The request stops when one receiver handles it.
  - [Command](command.md) makes connections in one direction between senders and receivers.
  - [Mediator](mediator.md) removes the direct connections between senders and receivers. They must communicate through a mediator object.
  - [Observer](observer.md) lets receivers subscribe to requests and cancel the subscription dynamically.
- [Chain of Responsibility](chain-of-responsibility.md) is frequently used together with [Composite](composite.md). A leaf component that gets a request can send it through the chain of all its parent components to the root of the object tree.
- The handlers of [Chain of Responsibility](chain-of-responsibility.md) can be [Command](command.md) objects. Then many different operations apply to one context object, which is the request.
  - Alternatively, the request itself is a [Command](command.md) object. Then one operation applies to each context in a chain of contexts.
- [Chain of Responsibility](chain-of-responsibility.md) and [Decorator](decorator.md) have very similar class structures. Both use recursive composition to send the execution through a series of objects. But they have important differences:
  - Its handlers do any operations independently of each other. A handler can stop the request at any point.
  - A decorator adds behavior that stays compatible with the base interface. A decorator must not stop the request.
