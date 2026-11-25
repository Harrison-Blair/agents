# Builder

> **Source**: a paraphrase of <https://refactoring.guru/design-patterns/builder>. This file copies no text. The source page has the full explanation and code in 10 languages.

- **Category**: Creational

## Intent

The pattern constructs a complicated object in steps. With the same construction code, you can make different types and representations of an object.

## Problem

Some objects need a long initialization in steps. This initialization sets many fields and nested objects. Usually, the code for it is in a very large constructor with many parameters. Or, worse, it is in many places in the client code.

One approach is a subclass for each configuration of the object. The number of subclasses becomes large. Each new parameter makes the hierarchy larger again. This can make the program too complicated.

A different approach is one large constructor in the base class, with a parameter for each option. This approach needs no subclasses, but it causes a different problem. Most calls use only some of the parameters. Thus the constructor calls are difficult to read. See the smell [Long Parameter List](../../guru-refactor/references/smells.md#long-parameter-list).

## Solution

Move the code that constructs the object out of its class. Put it into separate objects, the *builders*.

The pattern divides the construction into a set of steps. To create an object, you call some of these steps on a builder object. You do not have to call all the steps. Call only the steps that the configuration of the object needs. While the builder constructs the product, no other object can access the product.

Some representations of the product can need a different implementation of a step. Then make more than one builder class. Each builder class implements the same set of steps in a different way. Use these builders in the same construction process to make different types of objects. The construction process is an ordered set of calls to the steps. This works only when the client code that calls the steps uses all builders through one common interface.

### Director

You can also move the series of calls to the builder steps into a separate class, the *director*. The director sets the order of the steps. The builder supplies the implementation of each step.

A director class is optional. The client code can call the steps in a specific order itself. But the director is a good location for construction routines that the program uses in many places.

The director also hides all the details of the construction from the client code. The client connects a builder to a director, starts the construction through the director, and gets the result from the builder.

## Structure

```mermaid
classDiagram
    class Builder {
        <<interface>>
        +reset()
        +buildStepA()
        +buildStepB()
        +buildStepZ()
    }
    class ConcreteBuilder1 {
        -result: Product1
        +reset()
        +buildStepA()
        +buildStepB()
        +buildStepZ()
        +getResult() Product1
    }
    class ConcreteBuilder2 {
        -result: Product2
        +reset()
        +buildStepA()
        +buildStepB()
        +buildStepZ()
        +getResult() Product2
    }
    class Product1
    class Product2
    class Director {
        -builder: Builder
        +Director(builder)
        +changeBuilder(builder)
        +make(type)
    }
    class Client
    Builder <|.. ConcreteBuilder1
    Builder <|.. ConcreteBuilder2
    ConcreteBuilder1 --> Product1
    ConcreteBuilder2 --> Product2
    Director --> Builder
    Client --> Director
    Client ..> ConcreteBuilder1
    note for Client "b = new ConcreteBuilder1()\nd = new Director(b)\nd.make()\nProduct1 p = b.getResult()"
    note for Director "make(type):\nbuilder.reset()\nif (type == 'simple')\n  builder.buildStepA()\nelse\n  builder.buildStepB()\n  builder.buildStepZ()"
    note for ConcreteBuilder2 "reset(): result = new Product2()\nbuildStepB(): result.setFeatureB()\ngetResult(): return this.result"
```

Roles:

1. **Builder** is an interface. It declares the construction steps that all types of builders have.
2. **Concrete Builders** give different implementations of the construction steps. A concrete builder can make products that do not follow the common interface.
3. **Products** are the objects that the builders make. Products from different builders do not have to be in the same class hierarchy or have the same interface.
4. **Director** sets the order of the calls to the construction steps. Thus you can make specific configurations of products and use them again.
5. **Client** must connect one builder object to the director.
   - The usual method is one time, as an argument of the director constructor. The director then uses that builder for all later construction.
   - Alternatively, the client supplies the builder each time that it calls the production method of the director. Then each production run can use a different builder.

## Sketch

```text
interface ReportBuilder
    method reset()
    method addTitle(text)
    method addTable(rows)
    method addFooter(text)

class HtmlReportBuilder implements ReportBuilder
    field page: HtmlPage
    method reset()
        page = new HtmlPage()
    method addTitle(text)
        page.append("<h1>" + text + "</h1>")
    method addTable(rows)
        page.append(toHtmlTable(rows))
    method addFooter(text)
        page.append("<footer>" + text + "</footer>")
    method getResult(): HtmlPage
        return page

class PlainTextReportBuilder implements ReportBuilder
    // Same steps. The result is a TextDocument.

class ReportDirector
    field builder: ReportBuilder
    constructor(builder: ReportBuilder)
        this.builder = builder
    method makeSummary(title, rows)
        builder.reset()
        builder.addTitle(title)
        builder.addTable(rows)
    method makeFull(title, rows, note)
        makeSummary(title, rows)
        builder.addFooter(note)

htmlBuilder = new HtmlReportBuilder()
new ReportDirector(htmlBuilder).makeFull("Sales", rows, "Draft")
page = htmlBuilder.getResult()
```

## Use it when

- You want to remove a "telescoping constructor".
  - Example: a constructor with ten optional parameters. Such a call is not convenient. Thus you overload the constructor with shorter versions that have fewer parameters. These versions call the main constructor and give default values for the missing parameters.
  - Only a language with method overloading permits this, for example C# or Java.
  - With the pattern, you build objects in steps and use only the steps that you need. The constructors do not have to accept many parameters.
- Your code must create different representations of a product.
  - The pattern applies when the representations need similar steps that are different only in the details.
  - The builder interface declares all possible steps. Each concrete builder implements the steps for one representation. The director controls the order of the construction.
- You must construct [Composite](composite.md) trees or other complicated objects.
  - You can delay some steps and the final product stays correct. You can also call steps recursively, which helps when you build a tree of objects.
  - A builder does not show the incomplete product while it does the steps. Thus the client code cannot get an incomplete result.

## How to implement

1. Make sure that you can define the common construction steps for each product representation. If you cannot, you cannot continue with the pattern.
2. Put the declarations of these steps in the builder interface.
3. Create one concrete builder class for each product representation. Implement its construction steps.
   - Also implement a method that returns the result of the construction.
   - The builder interface cannot declare this method, because different builders can make products with no common interface. Thus the return type is unknown.
   - If all products are in one hierarchy, you can safely add this method to the base interface.
4. Think about a director class. It can contain different ways to construct a product with one builder object.
5. The client code creates the builder object and the director object.
   - Before the construction starts, the client must connect a builder to the director, as in role 5 of the structure.
6. The director can return the result itself only when all products have one common interface. In the other case, the client gets the result from the builder.

## Benefits

- You can construct objects in steps, delay steps, or do steps recursively.
- You can use the same construction code again for different representations of products.
- Single Responsibility Principle: the complicated construction code is separate from the business logic of the product.

## Costs

- The code becomes more complicated in total, because the pattern needs many new classes.

## Relations

- Many designs start with [Factory Method](factory-method.md), which is less complicated and which subclasses can customize. They later change toward [Abstract Factory](abstract-factory.md), [Prototype](prototype.md), or [Builder](builder.md). These patterns are more flexible and more complicated.
- [Builder](builder.md) constructs a complicated object in steps. [Abstract Factory](abstract-factory.md) creates sets of related objects. [Abstract Factory](abstract-factory.md) returns the product at once. [Builder](builder.md) lets you do more construction steps before you get the product.
- You can use [Builder](builder.md) to create complicated [Composite](composite.md) trees, because its construction steps can be recursive.
- You can use [Builder](builder.md) together with [Bridge](bridge.md). The director has the role of the abstraction. The different builders have the role of the implementations.
- You can implement each of [Abstract Factory](abstract-factory.md), [Builder](builder.md), and [Prototype](prototype.md) as a [Singleton](singleton.md).
