# Facade

> **Source**: a paraphrase of <https://refactoring.guru/design-patterns/facade>. This file copies no text. The source page has the full explanation and code in 10 languages.

- **Category**: Structural

## Intent

The pattern gives a simple interface to a library, to a framework, or to a different complicated set of classes.

## Problem

Your code must work with many objects of a large and complicated library or framework. Usually, your code must initialize all these objects, keep a record of their dependencies, and call their methods in the correct sequence.

Thus the business logic of your classes gets a tight coupling to the implementation details of third-party classes. This logic becomes difficult to understand and to maintain.

## Solution

A facade is a class with a simple interface to a complicated subsystem that has many parts. A facade can give fewer functions than direct work with the subsystem. But it includes only the functions that the clients really need.

A facade is useful when your application must use a large library with many functions, and it needs only a very small part of them.

Example: an application must get the text of scanned documents. A professional library for page recognition can do this. But the application needs only one class with one method, `extractText(path, language)`. You write that class and connect it to the library. That class is a facade.

## Structure

```mermaid
classDiagram
    class Client
    class Facade {
        -linksToSubsystemObjects
        -optionalAdditionalFacade
        +subsystemOperation()
    }
    class AdditionalFacade {
        +anotherOperation()
    }
    class SubsystemClass
    Client --> Facade
    Facade --> AdditionalFacade
    Facade ..> SubsystemClass
    AdditionalFacade ..> SubsystemClass
    note for SubsystemClass "Many subsystem classes. Together they are the complex subsystem."
```

Roles:

1. **Facade** gives easy access to one specific part of the functions of the subsystem. It knows where to send each client request and how to operate all the parts.
2. **Additional Facade** is optional. Create it when unrelated functions would make one facade into one more complicated structure. Clients and other facades can use additional facades.
3. **Complex Subsystem** has many different objects.
   - To make them do useful work, you must know the implementation details of the subsystem. Examples: initialize the objects in the correct sequence, and give them data in the correct format.
   - The subsystem classes do not know that the facade exists. They operate in the system and call each other directly.
4. **Client** uses the facade. It does not call the subsystem objects directly.

## Sketch

```text
// Subsystem classes. Each has a complicated interface.
class PdfParser
    method open(path): Document
class PageRenderer
    method setResolution(dpi)
    method render(page): Bitmap
class TextRecognizer
    method loadLanguageModel(language)
    method recognize(bitmap): string

// The facade gives one simple method.
class DocumentScanner
    field parser = new PdfParser()
    field renderer = new PageRenderer()
    field recognizer = new TextRecognizer()

    method extractText(path, language): string
        recognizer.loadLanguageModel(language)
        renderer.setResolution(300)
        document = parser.open(path)
        result = ""
        for each page in document.pages
            result = result + recognizer.recognize(renderer.render(page))
        return result

// The client uses only the facade.
text = new DocumentScanner().extractText("invoice.pdf", "en")
```

## Use it when

- You need a limited but simple interface to a complicated subsystem.
  - Subsystems frequently become more complicated over time. Design patterns usually also add more classes.
  - A subsystem can become more flexible and easier to use in different contexts. But it then needs more configuration and more repeated setup code from each client.
  - A facade gives a short path to the subsystem functions that most clients use. These functions are sufficient for most client requirements.
- You want to arrange a subsystem in layers.
  - Create one facade for each level of the subsystem. Each facade is the entry point to its level.
  - If subsystems communicate only through facades, there is less coupling between them.
  - Example: a media framework has a video layer and an audio layer. Give each layer a facade. Then the classes of the two layers communicate only through those facades. This approach is very similar to the [Mediator](mediator.md) pattern.

## How to implement

1. Find out if you can give a simpler interface than the existing subsystem gives.
   - The approach is correct if, with this interface, the client code no longer depends on many subsystem classes.
2. Declare this interface in a new facade class and implement it there.
   - The facade sends each call from the client code to the applicable subsystem objects.
   - The facade initializes the subsystem and controls its life cycle after that. This is not necessary if the client code already does it.
3. For the full benefit, make sure that all client code communicates with the subsystem only through the facade.
   - Then changes in the subsystem code do not affect the client code.
   - Example: when the subsystem moves to a new version, you change only the code of the facade.
4. If the facade becomes too large, think about a new, refined facade class for part of its behavior. See the smell [Large Class](../../guru-refactor/references/smells.md#large-class).

## Benefits

- The facade isolates your code from the complexity of the subsystem.

## Costs

- A facade can become a "god object" that has coupling to all classes of the application.

## Relations

- [Facade](facade.md) defines a new interface for existing objects. [Adapter](adapter.md) tries to make the existing interface usable. Usually, [Adapter](adapter.md) wraps only one object. [Facade](facade.md) works with a full subsystem of objects.
- [Abstract Factory](abstract-factory.md) can replace [Facade](facade.md) when you want to hide from the client only how the program creates the subsystem objects.
- [Flyweight](flyweight.md) shows how to make many small objects. [Facade](facade.md) shows how to make one object that represents a full subsystem.
- [Facade](facade.md) and [Mediator](mediator.md) have similar tasks. Both try to organize the cooperation of many classes with tight coupling.
  - A facade gives a simpler interface to a group of subsystem objects. It adds no new functions. The subsystem does not know the facade. Objects in the subsystem can communicate directly.
  - A mediator is the central point of communication between the components of a system. The components know only the mediator object. They do not communicate directly.
- Frequently, you can change a [Facade](facade.md) class into a [Singleton](singleton.md). In most cases one facade object is sufficient.
- [Facade](facade.md) is similar to [Proxy](proxy.md). Both are a buffer in front of a complicated entity, and both initialize it themselves. But a proxy and its service object share one interface, so the two are interchangeable. A facade and the subsystem do not.
