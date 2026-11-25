# Strategy

> **Source**: a paraphrase of <https://refactoring.guru/design-patterns/strategy>. This file copies no text. The source page has the full explanation and code in 10 languages.

- **Category**: Behavioral

## Intent

Define a family of algorithms. Put each algorithm into a separate class. Objects of these classes can replace each other.

## Problem

One class does one task with many different algorithms. Each new algorithm makes the class much larger, until it becomes too difficult to maintain.

- Each change to one algorithm, even a small fix, has an effect on the full class. Thus errors in code that worked before become more probable.
- Teamwork becomes slow. Each new feature needs changes to the same large class. Developers spend much time on merge conflicts.

## Solution

Find a class that does one specific task in many different ways. Move each of these algorithms into a separate class, a **strategy**.

- The original class, the **context**, has a field with a reference to one strategy. The context gives the work to the linked strategy object and does not do it itself.
- The context does not select the algorithm. The client gives the necessary strategy to the context.
- The context knows little about strategies. It uses all strategies through one general interface. That interface has only one method, which runs the algorithm of the selected strategy.
- Thus the context does not depend on concrete strategies. You can add or change algorithms and not change the context or the other strategies.

With the same arguments, each strategy can return a different result. The context does not care which algorithm made the result, because its main task is to use that result. The context has a method that replaces the active strategy. Its clients, for example interface buttons, call that method to select a different behavior.

## Structure

```mermaid
classDiagram
    class Context {
        -strategy
        +setStrategy(strategy)
        +doSomething()
    }
    class Strategy {
        <<interface>>
        +execute(data)
    }
    class ConcreteStrategies {
        +execute(data)
    }
    class Client
    Context o-- Strategy
    Strategy <|.. ConcreteStrategies
    Client --> Context
    Client ..> ConcreteStrategies
    note for Context "doSomething():\nstrategy.execute()"
    note for Client "str = new SomeStrategy()\ncontext.setStrategy(str)\ncontext.doSomething()\n// ...\nother = new OtherStrategy()\ncontext.setStrategy(other)\ncontext.doSomething()"
```

Roles:

1. **Context** keeps a reference to one concrete strategy. It communicates with this object only through the strategy interface.
2. **Strategy** is the interface of all concrete strategies. It declares the method that the context calls to run a strategy.
3. **Concrete Strategies** implement different variants of an algorithm that the context uses.
4. Each time the context must run the algorithm, it calls the execution method of the linked strategy object. The context does not know the type of the strategy or how the algorithm works.
5. **Client** creates a specific strategy object and gives it to the context. The context has a setter. Clients use it to replace the strategy of the context at run time.

## Sketch

```text
interface Compression
    method compress(bytes): bytes

class FastCompression implements Compression
    method compress(bytes): bytes
        // Low ratio, low CPU cost.

class SmallCompression implements Compression
    method compress(bytes): bytes
        // High ratio, high CPU cost.

class BackupJob                           // Context
    field compression: Compression
    method setCompression(c: Compression)
        compression = c
    method run(files)
        for each f in files
            upload(compression.compress(read(f)))

// Client
job = new BackupJob()
if network.isSlow()
    job.setCompression(new SmallCompression())
else
    job.setCompression(new FastCompression())
job.run(todayFiles)
```

## Use it when

- An object must use different variants of an algorithm and change from one variant to a different one at run time.
  - You link the object to different helper objects. Each helper object does a specific subtask in a different way. Thus the behavior of the object changes indirectly at run time.
- You have many similar classes that differ only in how they do one behavior.
  - Move the behavior that changes into a separate class hierarchy. Then combine the original classes into one class. This decreases duplicated code.
- You want the business logic of a class to stay separate from the details of algorithms. These algorithms are possibly less important to that logic.
  - The pattern keeps the code, the internal data, and the dependencies of each algorithm apart from the other code. Clients get a simple interface to run the algorithms and replace them at run time.
- Your class has a very large conditional statement that selects one of many variants of an algorithm.
  - Move each variant into a separate class. All these classes implement one interface. The original object gives the execution to one of these objects and does not implement all variants itself.

## How to implement

1. In the context class, find an algorithm that changes frequently. It can also be a large conditional that selects and runs a variant of one algorithm at run time.
2. Declare the strategy interface that all variants of the algorithm share.
3. Move each algorithm into its own class, one at a time. Each class implements the strategy interface.
4. Give the context class a field with a reference to a strategy object, and a setter that replaces that value.
   - The context uses the strategy object only through the strategy interface.
   - The context can define an interface that lets the strategy get the data of the context.
5. The clients of the context link it to the strategy that matches how the context must do its main task.

## Benefits

- You can replace the algorithms of an object at run time.
- The code that uses an algorithm does not see its implementation details.
- Composition can replace inheritance.
- Open/Closed Principle: you can add strategies and not change the context.

## Costs

- For a few algorithms that seldom change, the new classes and interfaces make the program more complicated for no real reason.
- Clients must know the differences between the strategies to select the correct one.
- Many modern languages support function types. You can implement the variants of an algorithm as a set of anonymous functions. You use these functions the same way as strategy objects, but without more classes and interfaces.

## Relations

- [Bridge](bridge.md), [State](state.md), [Strategy](strategy.md), and to some degree [Adapter](adapter.md) have very similar structures. All use composition, which gives work to other objects. But they solve different problems. A pattern can also tell other developers which problem the code solves.
- [Command](command.md) and [Strategy](strategy.md) can look similar, because both can give an action to an object as a parameter. But their intents are very different:
  - A command makes any operation into an object, with the parameters as fields. Then you can delay or queue it, keep a history, or send it to remote services.
  - A strategy usually describes different ways to do one task. You can replace these algorithms in one context class.
- [Decorator](decorator.md) changes the outer layer of an object. [Strategy](strategy.md) changes its internal parts.
- [Template Method](template-method.md) uses inheritance. Subclasses extend parts of an algorithm to change them. [Strategy](strategy.md) uses composition. You give the object different strategies for a behavior to change that behavior.
  - [Template Method](template-method.md) works at the class level, so it is static.
  - [Strategy](strategy.md) works at the object level, so you can change behaviors at run time.
- You can think of [State](state.md) as an extension of [Strategy](strategy.md). Both use composition: helper objects do some of the work and thus change the behavior of the context.
  - [Strategy](strategy.md) makes these objects fully independent. They do not know about each other.
  - [State](state.md) permits dependencies between concrete states. A state can change the state of the context at any time.
