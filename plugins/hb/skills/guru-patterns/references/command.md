# Command

> **Source**: a paraphrase of <https://refactoring.guru/design-patterns/command>. This file copies no text. The source page has the full explanation and code in 10 languages.

- **Category**: Behavioral
- **Other name**: Action, Transaction

## Intent

Make a request into a separate object that contains all the data of the request. Then you can give requests as method arguments, delay or queue their execution, and undo operations.

## Problem

Many sender objects start different operations. One approach is a sender subclass for each operation. This approach has these problems:

- The number of subclasses becomes very large.
- A change to the base sender class can break each subclass. The sender code depends on the business logic, which changes frequently.
- Some operations must start from several different senders. Then you must copy the operation code, or make one sender depend on a different sender, which is worse.

## Solution

A good design frequently divides an application into an interface layer and a business logic layer. The interface layer sends important work to the business logic layer. It calls a business method with some arguments. This call is a request.

With the pattern, interface objects do not send requests directly. Move the details of each request into a separate command class: the target object, the method name, and the arguments. The command class has one method that starts the request.

- The interface object only starts the command. It does not know the receiver or how the receiver processes the request.
- All commands implement one interface, usually with one execution method and no parameters. Thus a sender can use any command and not depend on concrete classes.
- To change the behavior of a sender at run time, give it a different command.
- The execution method has no parameters. Thus the command must get the request data in advance, or get the data itself.

Then the base sender class needs only one field with a reference to a command. An event on the sender runs that command. All types of senders work the same way. Senders for one operation share one command, so you do not duplicate code. The commands become a middle layer that decreases coupling between the interface and the business logic.

## Structure

```mermaid
classDiagram
    class Invoker {
        -command
        +setCommand(command)
        +executeCommand()
    }
    class Command {
        <<interface>>
        +execute()
    }
    class ConcreteCommand1 {
        -receiver
        -params
        +Command1(receiver, params)
        +execute()
    }
    class ConcreteCommand2 {
        +execute()
    }
    class Receiver {
        +operation(a,b,c)
    }
    class Client
    Invoker --> Command
    Command <|.. ConcreteCommand1
    Command <|.. ConcreteCommand2
    ConcreteCommand1 --> Receiver
    Client --> Invoker
    Client --> Receiver
    Client ..> ConcreteCommand1
    note for Client "copy = new CopyCommand(editor)\nbutton.setCommand(copy)"
    note for ConcreteCommand1 "execute():\nreceiver.operation(params)"
```

Roles:

1. **Invoker**, also known as the sender, starts requests. It keeps a reference to a command object and runs that command, not the receiver.
   - The sender does not create the command. Usually it gets the command from the client through its constructor.
2. **Command** is an interface. It usually declares only one execution method.
3. **Concrete Commands** implement different types of requests. A concrete command usually sends the call to a business logic object and does not do the work itself. To simplify the code, you can merge these classes.
   - The parameters for the method of the receiver can be fields of the concrete command. To make a command immutable, set these fields only through the constructor.
4. **Receiver** contains business logic. Almost any object can be a receiver. Usually the receiver does the work, and the command only sends the request.
5. **Client** creates and configures the concrete commands. It gives all request parameters, including the receiver, to the command constructor. Then it links the command to one or more senders.

## Sketch

```text
class Garage                      // Receiver
    method openDoor()
    method closeDoor()

interface Command
    method execute()
    method undo()

class OpenDoorCommand implements Command
    field garage: Garage
    constructor(garage)
        this.garage = garage
    method execute()
        garage.openDoor()
    method undo()
        garage.closeDoor()

class RemoteKey                   // Invoker
    field command: Command
    field history: Stack
    method setCommand(command)
        this.command = command
    method press()
        command.execute()
        history.push(command)
    method undoLast()
        if not history.isEmpty()
            history.pop().undo()

// Client
garage = new Garage()
key = new RemoteKey()
key.setCommand(new OpenDoorCommand(garage))
key.press()
```

## Use it when

- You want to give operations to objects as parameters.
  - A command is a method call as an object. You can give commands as arguments, keep them in other objects, and replace them at run time.
  - Example: users of a context menu component configure items that start operations on a click.
- You want to queue operations, schedule them, or run them remotely.
  - You can serialize a command into a string, write it to a file or a database, and restore it later. Thus you can delay, schedule, queue, or log commands, or send them over a network.
- You want operations that you can undo.
  - The pattern is possibly the most popular way to implement undo and redo.
  - The history is a stack of the executed commands, each with a backup of the application state.
  - Drawback: some state can be private, which can make a backup difficult. [Memento](memento.md) can decrease this problem.
  - Drawback: the backups can use much memory. Alternatively, the command does the inverse operation. But that operation can be difficult or impossible to implement.

## How to implement

1. Declare the command interface with one execution method.
2. Move each request into a concrete command class. Each class has fields for the request arguments and the receiver. The constructor sets all these values.
3. Find the classes that will be senders. Add fields for commands to them.
   - Senders communicate with their commands only through the command interface.
   - Senders usually get commands from the client code and do not create them.
4. Change the senders to run the command, not call the receiver.
5. The client creates the objects in this order:
   1. The receivers.
   2. The commands. Link them to receivers if necessary.
   3. The senders. Link them to the applicable commands.

## Benefits

- Single Responsibility Principle: the classes that start operations are separate from the classes that do the operations.
- Open/Closed Principle: you can add commands and not break the existing client code.
- You can implement undo and redo.
- You can delay the execution of operations.
- You can combine simple commands into one complex command.

## Costs

- The code can become more complicated, because the pattern adds a new layer between senders and receivers.

## Relations

- [Chain of Responsibility](chain-of-responsibility.md), [Command](command.md), [Mediator](mediator.md), and [Observer](observer.md) are different ways to connect the senders and the receivers of requests:
  - [Chain of Responsibility](chain-of-responsibility.md) sends a request in sequence along a dynamic chain of possible receivers. The request stops when one receiver handles it.
  - [Command](command.md) makes connections in one direction between senders and receivers.
  - [Mediator](mediator.md) removes the direct connections between senders and receivers. They must communicate through a mediator object.
  - [Observer](observer.md) lets receivers subscribe to requests and cancel the subscription dynamically.
- The handlers of [Chain of Responsibility](chain-of-responsibility.md) can be [Command](command.md) objects. Then many different operations apply to one context object, which is the request.
  - Alternatively, the request itself is a [Command](command.md) object. Then one operation applies to each context in a chain of contexts.
- [Command](command.md) and [Memento](memento.md) can implement undo together. Commands change a target object. Mementos keep its state immediately before each command runs.
- [Command](command.md) and [Strategy](strategy.md) can look similar, because both can give an action to an object as a parameter. But their intents are very different:
  - A command makes any operation into an object, with the parameters as fields. Then you can delay or queue it, keep a history, or send it to remote services.
  - A strategy usually describes different ways to do one task. You can replace these algorithms in one context class.
- [Prototype](prototype.md) can help to keep copies of [Command](command.md) objects in a history.
- [Visitor](visitor.md) is like a more powerful [Command](command.md). Its objects can do operations on objects of different classes.
