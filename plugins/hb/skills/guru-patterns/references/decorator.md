# Decorator

> **Source**: a paraphrase of <https://refactoring.guru/design-patterns/decorator>. This file copies no text. The source page has the full explanation and code in 10 languages.

- **Category**: Structural
- **Other name**: Wrapper

## Intent

The pattern adds new behaviors to an object. It puts the object inside special wrapper objects, and these wrappers contain the behaviors.

## Problem

A class does one task in one way. Each new variant of the task goes into a new subclass. The client makes an instance of the applicable subclass.

Then a client needs more than one variant together. Special subclasses that combine variants make the number of subclasses very large. The library code and the client code both grow much larger.

## Solution

The usual first idea is to extend the class. But inheritance has serious limits:

- Inheritance is static. At runtime, you cannot give an existing object a different behavior. You can only replace it with an instance of a different subclass.
- A subclass can have only one parent class. Most languages do not let a class inherit behaviors from more than one class.

Aggregation or composition can replace inheritance:

- Aggregation: A contains B objects, and they can exist without A.
- Composition: A consists of B objects and controls their life. They cannot exist without A.

With these alternatives, an object sends some work to a linked object. With inheritance, the object does the work itself, with behavior from its superclass.

Thus a replacement of the linked object changes the behavior at runtime. Links to many objects give the behavior of many classes. Many patterns use this principle.

The other name, "Wrapper", shows the main idea. A *wrapper* links to a *target* object. It has the same methods as the target and sends each request to it. It can change the result with work before or after the request.

The wrapper and the wrapped object have one interface. A wrapper becomes a decorator when its reference field accepts any object with that interface. Then an object can be inside many wrappers and get their combined behavior.

For the Problem example, keep the basic variant in the base class. Each other variant becomes a decorator. The client puts a basic object inside the decorators that it needs, and gets a stack. The client uses the last decorator of the stack and cannot see a difference from a plain object. The client can also add custom decorators for other behaviors, if they have the same interface.

## Structure

```mermaid
classDiagram
    class Client
    class Component {
        <<interface>>
        +execute()
    }
    class ConcreteComponent {
        +execute()
    }
    class BaseDecorator {
        -wrappee: Component
        +BaseDecorator(c: Component)
        +execute()
    }
    class ConcreteDecorators {
        +execute()
        +extra()
    }
    Client --> Component
    Component <|.. ConcreteComponent
    Component <|.. BaseDecorator
    BaseDecorator o-- Component
    BaseDecorator <|-- ConcreteDecorators
    note for Client "a = new ConcComponent()\nb = new ConcDecorator1(a)\nc = new ConcDecorator2(b)\nc.execute()\n// Decorator -> Decorator -> Component"
    note for BaseDecorator "BaseDecorator(c): wrappee = c\nexecute(): wrappee.execute()"
    note for ConcreteDecorators "execute():\nsuper::execute()\nextra()"
```

Roles:

1. **Component** declares the common interface for the wrappers and for the wrapped objects.
2. **Concrete Component** is the class of the wrapped objects. It defines the basic behavior. Decorators can change this behavior.
3. **Base Decorator** has a field that refers to a wrapped object.
   - The field has the component interface as its type. Then it can contain concrete components and decorators.
   - The base decorator sends each operation to the wrapped object.
4. **Concrete Decorators** add extra behaviors to components dynamically. Each one overrides methods of the base decorator. It adds its behavior first, or it calls the parent method first.
5. **Client** can wrap components in many layers of decorators, if it uses all objects through the component interface.

## Sketch

```text
interface HttpClient
    method send(request): Response

class BasicClient implements HttpClient
    method send(request): Response
        return network.transmit(request)

class ClientDecorator implements HttpClient
    field inner: HttpClient
    constructor(inner: HttpClient)
        this.inner = inner
    method send(request): Response
        return inner.send(request)

class RetryDecorator extends ClientDecorator
    method send(request): Response
        response = super.send(request)
        return response.ok ? response : super.send(request)

class CacheDecorator extends ClientDecorator
    method send(request): Response
        if not cache.has(request.url)
            cache.put(request.url, super.send(request))
        return cache.get(request.url)

class TimingDecorator extends ClientDecorator
    method send(request): Response
        start = clock.now()
        response = super.send(request)
        record("time " + (clock.now() - start))
        return response

// The client selects the layers at runtime.
client = new BasicClient()
client = new RetryDecorator(client)
if settings.cache
    client = new CacheDecorator(client)
client = new TimingDecorator(client)
client.send(request)   // Timing -> Cache -> Retry -> Basic
```

## Use it when

- You must add behaviors to objects at runtime and not break the code that uses them.
  - Put your business logic in layers, with one decorator for each layer. At runtime, combine the layers in different ways.
  - All these objects have one interface, so the client code uses them in the same way.
- Inheritance cannot extend the behavior of an object easily, or at all.
  - Many languages have the keyword `final`. It stops all subclasses of a class.
  - Then a wrapper of your own is the only way to use the existing behavior again.

## How to implement

1. Make sure that your business domain can be a primary component with more than one optional layer around it.
2. Find the methods that the primary component and the optional layers share. Put them in a new component interface.
3. Write a concrete component class with the base behavior.
4. Write a base decorator class.
   - Its field refers to a wrapped object. The field type is the component interface, so it can link to concrete components and to decorators.
   - The base decorator must send each call to the wrapped object.
5. Make sure that each class implements the component interface.
6. Extend the base decorator to make concrete decorators. A concrete decorator must add its behavior first, or call the parent method first. The parent method always sends the work to the wrapped object.
7. The client code is responsible for the creation of the decorators and for their combination.

## Benefits

- You can extend the behavior of an object and not make a new subclass.
- You can add responsibilities to an object, or remove them, at runtime.
- You can combine many behaviors when you wrap an object in many decorators.
- Single Responsibility Principle: a monolithic class with many variants of a behavior can become many smaller classes.

## Costs

- It is difficult to remove one specific wrapper from the stack.
- It is difficult to make a decorator whose behavior does not depend on its position in the stack.
- The code that configures the layers at the start can be difficult to read.

## Relations

- [Adapter](adapter.md) gives a fully different interface to an existing object. With [Decorator](decorator.md), the interface stays the same or becomes larger. Also, [Decorator](decorator.md) supports recursive composition. [Adapter](adapter.md) does not.
- With [Adapter](adapter.md), you access an existing object through a different interface. With [Proxy](proxy.md), the interface stays the same. With [Decorator](decorator.md), you access the object through an improved interface.
- [Chain of Responsibility](chain-of-responsibility.md) and [Decorator](decorator.md) have very similar class structures. Both send the execution through a series of objects with recursive composition. The differences:
  - Chain handlers can do any operations, independently of each other. A handler can stop the request at any point.
  - Decorators extend the behavior and keep it consistent with the base interface. A decorator must not stop the request.
- [Composite](composite.md) and [Decorator](decorator.md) have similar structure diagrams. Both use recursive composition to arrange any number of objects.
  - A decorator is similar to a composite with only one child component.
  - A decorator adds responsibilities to the wrapped object. A composite only adds together the results of its children.
  - The two patterns can work together. A decorator can extend the behavior of one object in a composite tree.
- Designs that use [Composite](composite.md) and [Decorator](decorator.md) very much can frequently get an advantage from [Prototype](prototype.md). It clones complicated structures, so you do not construct them again.
- [Decorator](decorator.md) changes the outer surface of an object. [Strategy](strategy.md) changes its internal parts.
- [Decorator](decorator.md) and [Proxy](proxy.md) have similar structures. Their intents are very different.
  - Both use composition: one object sends some work to a different object.
  - Usually, a proxy controls the life cycle of its service object. The client always controls the composition of decorators.
