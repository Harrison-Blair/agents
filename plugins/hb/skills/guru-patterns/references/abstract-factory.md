# Abstract Factory

> **Source**: a paraphrase of <https://refactoring.guru/design-patterns/abstract-factory>. This file copies no text. The source page has the full explanation and code in 10 languages.

- **Category**: Creational

## Intent

The pattern creates sets of related objects. The client does not name the concrete classes of these objects.

## Problem

The code has classes for a set of related products. The source calls this set a family. The family exists in more than one variant. Each variant has its own version of each product.

The code must create each product so that it matches the other products of the same variant. A product of one variant must not go together with a product of a different variant.

Also, you do not want to change the existing code each time you add a product or a variant to the program.

## Solution

First, declare one interface for each distinct product of the family. Make each variant of a product implement the interface of that product. Thus all variants of one product are in one class hierarchy.

Next, declare the abstract factory. This is an interface with one creation method for each product of the family. Each creation method returns the abstract product type, which is the interface of that product.

For each variant of the family, make one factory class that implements the abstract factory. Each factory class returns products of one kind only. Each factory creates only the products of its variant.

The client uses factories and products only through their abstract interfaces. Thus you can change the factory that the client gets. This also changes the product variant that the client gets. The client code does not break.

The client does not know the class of its factory. The client also does not know the variant of each product. It uses all variants of one product in the same way, through the product interface. All products from one factory object are of the same variant, so they always match.

The client knows only the abstract interfaces. Thus a different part of the program must create the concrete factory object. Usually, the application does this when it starts. Before that, the application selects the factory type from the configuration or from the environment settings.

## Structure

```mermaid
classDiagram
    class AbstractProductA {
        <<abstract>>
    }
    class AbstractProductB {
        <<abstract>>
    }
    class ConcreteProductA1
    class ConcreteProductA2
    class ConcreteProductB1
    class ConcreteProductB2
    class AbstractFactory {
        <<interface>>
        +createProductA() ProductA
        +createProductB() ProductB
    }
    class ConcreteFactory1 {
        +createProductA() ProductA
        +createProductB() ProductB
    }
    class ConcreteFactory2 {
        +createProductA() ProductA
        +createProductB() ProductB
    }
    class Client {
        -factory: AbstractFactory
        +Client(f: AbstractFactory)
        +someOperation()
    }
    AbstractProductA <|-- ConcreteProductA1
    AbstractProductA <|-- ConcreteProductA2
    AbstractProductB <|-- ConcreteProductB1
    AbstractProductB <|-- ConcreteProductB2
    AbstractFactory <|.. ConcreteFactory1
    AbstractFactory <|.. ConcreteFactory2
    ConcreteFactory1 ..> ConcreteProductA1
    ConcreteFactory1 ..> ConcreteProductB1
    ConcreteFactory2 ..> ConcreteProductA2
    ConcreteFactory2 ..> ConcreteProductB2
    Client --> AbstractFactory
    note for Client "ProductA pa = factory.createProductA()"
    note for ConcreteFactory2 "return new ConcreteProductA2()"
```

Roles:

1. **Abstract Products** declare the interfaces for a set of distinct products. These products have a relation, and together they make a product family.
2. **Concrete Products** implement the abstract products. They are in groups, one group for each variant. Each abstract product must have an implementation in each variant.
3. **Abstract Factory** is an interface. It declares one creation method for each abstract product.
4. **Concrete Factories** implement the creation methods that the abstract factory declares. Each concrete factory agrees with one variant and creates only the products of that variant.
5. **Client** works with any concrete factory and any product variant. The condition is that it uses their objects only through the abstract interfaces.
   - A concrete factory creates concrete products. But the signature of each creation method returns the applicable abstract product. Thus the client does not get a dependency on the variant of the product.

## Sketch

```text
interface Storage
    method save(key, bytes)

interface MessageQueue
    method publish(message)

class DiskStorage implements Storage      // Local variant.
class LocalQueue implements MessageQueue  // Local variant.

class BucketStorage implements Storage    // Hosted variant.
class HostedQueue implements MessageQueue // Hosted variant.

interface InfraFactory
    method createStorage(): Storage
    method createQueue(): MessageQueue

class LocalInfraFactory implements InfraFactory
    method createStorage(): Storage
        return new DiskStorage()
    method createQueue(): MessageQueue
        return new LocalQueue()

class HostedInfraFactory implements InfraFactory
    method createStorage(): Storage
        return new BucketStorage()
    method createQueue(): MessageQueue
        return new HostedQueue()

class UploadService
    constructor(factory: InfraFactory)
        this.storage = factory.createStorage()
        this.queue = factory.createQueue()
    method upload(key, bytes)
        storage.save(key, bytes)
        queue.publish("stored " + key)

// At start, select the factory from the configuration.
factory = config.hosted ? new HostedInfraFactory() : new LocalInfraFactory()
service = new UploadService(factory)
```

## Use it when

- Your code must work with different families of related products. But you do not want a dependency of the code on the concrete product classes.
  - The classes can be unknown in advance. Or you want the code to be easy to extend later.
  - The abstract factory gives one interface that creates an object of each class of the family. When your code creates objects only through this interface, it cannot create a product of the wrong variant.
- A class has a set of [Factory Methods](factory-method.md), and these methods make its primary responsibility unclear.
  - In a good design, each class has one responsibility. A class can work with many product types. Then it can be useful to move its factory methods into a separate factory class or into a full abstract factory.

## How to implement

1. Make a matrix of the distinct product types and the variants of these products.
2. Declare one abstract product interface for each product type. Make each concrete product class implement the applicable interface.
3. Declare the abstract factory interface. Give it one creation method for each abstract product.
4. Implement one concrete factory class for each product variant.
5. Add code to the application that creates the factory.
   - This code makes an instance of one concrete factory class. The application configuration or the current environment selects the class.
   - Give this factory object to each class that constructs products.
6. Find each direct call to a product constructor in the code. Replace each call with a call to the applicable creation method of the factory object.

## Benefits

- The products from one factory are compatible with each other.
- The concrete products and the client code have no tight coupling.
- Single Responsibility Principle: the code that creates products is in one place. Thus support of the code is easier.
- Open/Closed Principle: you can add a product variant and not break the existing client code.

## Costs

- The code can become more complicated than necessary, because the pattern adds many interfaces and classes.

## Relations

- Many designs start with [Factory Method](factory-method.md), which is less complicated and which subclasses can customize. They later change toward [Abstract Factory](abstract-factory.md), [Prototype](prototype.md), or [Builder](builder.md). These patterns are more flexible and more complicated.
- [Builder](builder.md) constructs a complicated object in steps. [Abstract Factory](abstract-factory.md) creates sets of related objects. [Abstract Factory](abstract-factory.md) returns the product at once. [Builder](builder.md) lets you do more construction steps before you get the product.
- [Abstract Factory](abstract-factory.md) classes are frequently a set of [Factory Methods](factory-method.md). [Prototype](prototype.md) can also compose the methods of these classes.
- [Abstract Factory](abstract-factory.md) can replace [Facade](facade.md) when you want to hide from the client only how the program creates the subsystem objects.
- You can use [Abstract Factory](abstract-factory.md) together with [Bridge](bridge.md). This is useful when some abstractions of [Bridge](bridge.md) work only with specific implementations. Then [Abstract Factory](abstract-factory.md) can contain these relations and hide their complexity from the client code.
- You can implement each of [Abstract Factory](abstract-factory.md), [Builder](builder.md), and [Prototype](prototype.md) as a [Singleton](singleton.md).
