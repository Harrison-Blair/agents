# Template Method

> **Source**: a paraphrase of <https://refactoring.guru/design-patterns/template-method>. This file copies no text. The source page has the full explanation and code in 10 languages.

- **Category**: Behavioral

## Intent

A superclass defines the skeleton of an algorithm. Subclasses override specific steps of the algorithm. They do not change its structure.

## Problem

Some classes do the same task for different types of input. Their code for each input type is fully different. But their code for the other steps is almost the same. You want to remove this duplicated code and keep the structure of the algorithm.

The client code that uses these classes has a second problem. It has many conditionals that select an action from the class of the object. With one shared interface or base class, polymorphism can replace these conditionals.

## Solution

Divide the algorithm into a series of steps. Make each step a method. Put a sequence of calls to these methods into one method, the **template method**.

- A step can be abstract, or it can have a default body.
- To use the algorithm, the client supplies its own subclass. The subclass implements all abstract steps. If necessary, it also overrides some optional steps. It does not override the template method.

Example application of the pattern to the classes of the problem:

1. Create one base class for these classes. Its template method calls the processing steps in sequence.
2. First, you can make all steps abstract. Then each subclass must implement them. If the subclasses already have these implementations, you possibly must only change the method signatures to match the superclass.
3. Keep the steps that are different for each input type in the subclasses.
4. Move the steps that are very similar up into the base class. All subclasses then share that code.

There are these types of steps:

- **Abstract steps**: each subclass must implement them.
- **Optional steps**: they have a default implementation. A subclass can override them if necessary.
- **Hooks**: optional steps with an empty body. The template method works also if no subclass overrides a hook. Usually hooks are before and after important steps of the algorithm. They give subclasses more points to extend the algorithm.

## Structure

```mermaid
classDiagram
    class AbstractClass {
        <<abstract>>
        +templateMethod()
        +step1()
        +step2()
        +step3()*
        +step4()*
    }
    class ConcreteClass1 {
        +step3()
        +step4()
    }
    class ConcreteClass2 {
        +step1()
        +step2()
        +step3()
        +step4()
    }
    AbstractClass <|-- ConcreteClass1
    AbstractClass <|-- ConcreteClass2
    note for AbstractClass "templateMethod():\nstep1()\nif (step2()) {\n  step3()\n}\nelse {\n  step4()\n}"
```

Roles:

1. **Abstract Class** declares the methods that are the steps of an algorithm. It also declares the template method, which calls these steps in a specific order. Each step is abstract or has a default body.
2. **Concrete Classes** can override each step, but not the template method.

## Sketch

```text
abstract class Release
    // The template method. Subclasses must not override it.
    final method publish()
        checkout()
        build()
        beforeUpload()                // Hook.
        upload()
        announce()

    method checkout()
        runCommand("git checkout main")
    abstract method build()
    abstract method upload()
    method beforeUpload()
        // Empty. A subclass can add a step here.
    method announce()
        postToChannel("New release is available")

class MobileRelease extends Release
    method build()
        runCommand("build mobile package")
    method beforeUpload()
        signPackage()
    method upload()
        sendToAppStore()

class WebRelease extends Release
    method build()
        runCommand("bundle web assets")
    method upload()
        copyToServer()
```

## Use it when

- Clients must extend only specific steps of an algorithm, not the full algorithm or its structure.
  - The pattern makes one large algorithm into a series of separate steps. Subclasses can easily extend these steps. The superclass keeps the structure unchanged.
- Some classes contain almost the same algorithms, with small differences. Then a change to the algorithm can make changes to all of these classes necessary.
  - When you make the algorithm into a template method, you can move the steps with similar implementations up into a superclass. This removes duplicated code. The code that is different in each subclass stays in the subclasses.

## How to implement

1. Examine the algorithm. Find out if you can divide it into steps. Decide which steps are the same for all subclasses and which steps are always different.
2. Create the abstract base class. In it, declare the template method and one abstract method for each step.
   - In the template method, call the steps in the correct sequence. This gives the structure of the algorithm.
   - Think about making the template method `final`. Then subclasses cannot override it.
3. All steps can be abstract. But a default implementation can be useful for some steps. Subclasses do not have to implement those methods.
4. Think about hooks between the important steps of the algorithm.
5. Add one concrete subclass for each variant of the algorithm. Each subclass *must* implement all abstract steps. It *can* also override some optional steps.

## Benefits

- Clients can override only some parts of a large algorithm. Thus changes to other parts of the algorithm have less effect on them.
- You can move the duplicated code into a superclass.

## Costs

- The skeleton of the algorithm can limit some clients.
- A subclass that suppresses a default step implementation can break the Liskov Substitution Principle.
- More steps usually make a template method more difficult to maintain.

## Relations

- [Factory Method](factory-method.md) is a special form of [Template Method](template-method.md). A factory method can also be one step in a large [Template Method](template-method.md).
- [Template Method](template-method.md) uses inheritance. Subclasses extend parts of an algorithm to change them. [Strategy](strategy.md) uses composition. You give the object different strategies for a behavior to change that behavior.
  - [Template Method](template-method.md) works at the class level, so it is static.
  - [Strategy](strategy.md) works at the object level, so you can change behaviors at run time.
