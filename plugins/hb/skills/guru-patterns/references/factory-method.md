# Factory Method

> **Source**: a paraphrase of <https://refactoring.guru/design-patterns/factory-method>. This file copies no text. The source page has the full explanation and code in 10 languages.

- **Category**: Creational
- **Other name**: Virtual Constructor

## Intent

A superclass declares a method that creates objects. Each subclass decides which class of object the method creates.

## Problem

The code creates objects of one concrete class in many places. Thus the code depends on that class.

A new variant of the class then needs changes in each of those places. The code gets conditionals that select the behavior for each variant. Each later variant will probably repeat this work.

## Solution

Replace each direct constructor call with a call to one method, the factory method. The factory method contains the constructor call. The pattern gives the name "products" to the objects that the factory method returns.

A subclass overrides the factory method to return a different class of product. This is possible only when one base class or one interface is common to all products. The factory method of the base class declares that common type as its return type.

The client uses each product through the common type. The client does not know which subclass made the product.

## Structure

```mermaid
classDiagram
    class Product {
        <<interface>>
        +doStuff()
    }
    class ConcreteProductA
    class ConcreteProductB
    class Creator {
        +someOperation()
        +createProduct() Product*
    }
    class ConcreteCreatorA {
        +createProduct() Product
    }
    class ConcreteCreatorB {
        +createProduct() Product
    }
    Product <|.. ConcreteProductA
    Product <|.. ConcreteProductB
    Creator <|-- ConcreteCreatorA
    Creator <|-- ConcreteCreatorB
    Creator ..> Product
    note for Creator "someOperation():\nProduct p = createProduct()\np.doStuff()"
    note for ConcreteCreatorA "createProduct():\nreturn new ConcreteProductA()"
```

Roles:

1. **Product** declares the interface that all objects from the creator and its subclasses have.
2. **Concrete Products** implement the product interface, each in a different way.
3. **Creator** declares the factory method. The return type of the factory method is the product interface.
   - The factory method can be abstract. Then each subclass must implement it.
   - As an alternative, the factory method of the base class can return a default product.
   - The main task of the creator is not to create products. Usually, the creator has core logic that uses products. The factory method keeps that logic independent of the concrete product classes.
4. **Concrete Creators** override the factory method to return a different type of product.
   - The factory method does not always have to make a new object. It can return an existing object from a cache, an object pool, or a different source.

## Sketch

```text
interface Parser
    method parse(text): Records

class CsvParser implements Parser
    method parse(text): Records
        // Read comma-separated values.

class JsonParser implements Parser
    method parse(text): Records
        // Read JSON.

abstract class Importer
    // The factory method.
    abstract method createParser(): Parser

    // Core logic. It knows only the Parser interface.
    method run(text)
        parser = createParser()
        store(parser.parse(text))

class CsvImporter extends Importer
    method createParser(): Parser
        return new CsvParser()

class JsonImporter extends Importer
    method createParser(): Parser
        return new JsonParser()
```

## Use it when

- You cannot know in advance which types of objects your code must use, or their dependencies.
  - The pattern keeps the code that constructs a product apart from the code that uses the product. Thus you can extend the construction code independently.
  - To add a product type, you add one creator subclass and override the factory method.
- You want the users of your library or framework to extend its internal components.
  - The framework constructs each component in one factory method. A user overrides that method in a subclass to supply a different component.
- You want to use existing objects again and not build them each time, to save system resources.
  - This need is frequent with large objects that use many resources. Examples are a database connection, a file system, and a network resource.
  - Object reuse needs this code:
    1. A store that records all the objects that the program created.
    2. A search of the store for a free object when a client asks for an object.
    3. The return of that object to the client.
    4. When no object is free, the creation of a new object and its addition to the store.
  - All this code must be in one place, so that the program has no duplicate code.
  - A constructor must always return a new object. A factory method can return a new object or an existing object.

## How to implement

1. Give one common interface to all products. The interface declares the methods that are applicable to every product.
2. Add a factory method with no body to the creator class. Its return type is the common product interface.
3. Find each reference to a product constructor in the code of the creator. Replace each reference with a call to the factory method. Move the code that creates the product into the factory method.
   - You possibly need a temporary parameter on the factory method that selects the product type.
   - At this stage the factory method can contain a large `switch` statement that selects the product class. The next steps remove it.
4. For each product type that the factory method lists, create one creator subclass. Each subclass overrides the factory method. Move the applicable construction code from the base method into each override.
5. If the number of product types is too large for one subclass each, use the control parameter of the base class in the subclasses.
   - Example: a subclass `TextImporter` can make a `CsvParser` or a `TsvParser`. The client gives an argument to the factory method of `TextImporter` to select the product.
6. If the base factory method is now empty, make it abstract. If code stays in it, that code is the default behavior of the method.

## Benefits

- The creator has no tight coupling to the concrete products.
- Single Responsibility Principle: the code that creates products is in one place. Thus support of the code is easier.
- Open/Closed Principle: you can add a product type and not break the existing client code.

## Costs

- The code can become more complicated, because the pattern adds many subclasses.
- The cost is lowest when the creator classes are already a hierarchy.

## Relations

- Many designs start with [Factory Method](factory-method.md), which is less complicated and which subclasses can customize. They later change toward [Abstract Factory](abstract-factory.md), [Prototype](prototype.md), or [Builder](builder.md). These patterns are more flexible and more complicated.
- [Abstract Factory](abstract-factory.md) classes are frequently a set of factory methods. [Prototype](prototype.md) can also compose the methods of these classes.
- With [Iterator](iterator.md), [Factory Method](factory-method.md) lets each collection subclass return its own type of iterator. That iterator is compatible with the collection.
- [Prototype](prototype.md) does not use inheritance, so it does not have the drawbacks of inheritance. But the object that [Prototype](prototype.md) clones needs a complicated initialization. [Factory Method](factory-method.md) uses inheritance and needs no initialization step.
- [Template Method](template-method.md) is the general form of [Factory Method](factory-method.md). A factory method can also be one step in a large [Template Method](template-method.md).
